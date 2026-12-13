use std::env;
use std::io::{self, BufRead, Write};
use std::path::{Path, PathBuf};

use serde::Serialize;
use serde_json::{Value, json};

use crate::launcher;
use crate::workspace::{
    IdeInfo, ResolveError, WorkspaceData, WorkspaceGroup, WorkspaceProject, load_workspace,
};

const DEFAULT_PROTOCOL_VERSION: &str = "2024-11-05";
const SUPPORTED_PROTOCOL_VERSIONS: &[&str] = &["2025-03-26", "2024-11-05"];

const JSONRPC_PARSE_ERROR: i64 = -32700;
const JSONRPC_INVALID_REQUEST: i64 = -32600;
const JSONRPC_METHOD_NOT_FOUND: i64 = -32601;
const JSONRPC_INVALID_PARAMS: i64 = -32602;

/// Abstraction over OS process launching so MCP tool handlers can be unit-tested
/// without spawning real editors or file managers.
pub trait LaunchBackend {
    fn launch_in_ide(&self, project_path: &str, ide: &IdeInfo) -> Result<String, String>;
    fn open_in_file_manager(&self, project_path: &str) -> Result<String, String>;
}

/// Production backend backed by OpenIn's validated Rust launcher.
#[derive(Debug, Default, Clone, Copy)]
pub struct RealLaunchBackend;

impl LaunchBackend for RealLaunchBackend {
    fn launch_in_ide(&self, project_path: &str, ide: &IdeInfo) -> Result<String, String> {
        if ide.is_custom {
            launcher::launch_in_ide(
                project_path,
                &ide.id,
                Some(&ide.command),
                Some(&ide.name),
                ide.macos_app_name.as_deref(),
            )
        } else {
            launcher::launch_in_ide(project_path, &ide.id, None, None, None)
        }
    }

    fn open_in_file_manager(&self, project_path: &str) -> Result<String, String> {
        launcher::open_in_file_manager(project_path)
    }
}

/// Parsed CLI options for deciding whether OpenIn should run in headless MCP mode.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct McpCliArgs {
    pub enabled: bool,
    pub workspace_override: Option<PathBuf>,
}

/// Inspect process arguments to detect `--mcp` and optional `--workspace <path>`.
pub fn parse_cli_args<I, S>(args: I) -> Result<McpCliArgs, String>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    let mut enabled = false;
    let mut workspace_override: Option<PathBuf> = None;
    let mut iter = args.into_iter();

    while let Some(arg) = iter.next() {
        let s = arg.as_ref();
        if s == "--mcp" {
            enabled = true;
        } else if s == "--workspace" {
            let value = iter
                .next()
                .ok_or_else(|| "Missing path after --workspace flag.".to_string())?;
            let trimmed = value.as_ref().trim();
            if trimmed.is_empty() {
                return Err("Workspace path cannot be empty.".to_string());
            }
            workspace_override = Some(PathBuf::from(trimmed));
        } else if let Some(rest) = s.strip_prefix("--workspace=") {
            let trimmed = rest.trim();
            if trimmed.is_empty() {
                return Err("Workspace path cannot be empty.".to_string());
            }
            workspace_override = Some(PathBuf::from(trimmed));
        }
    }

    Ok(McpCliArgs {
        enabled,
        workspace_override,
    })
}

/// Local Model Context Protocol (MCP) JSON-RPC 2.0 server over stdio.
pub struct McpServer<B: LaunchBackend = RealLaunchBackend> {
    workspace_override: Option<PathBuf>,
    backend: B,
}

impl McpServer<RealLaunchBackend> {
    pub fn new(workspace_override: Option<PathBuf>) -> Self {
        Self {
            workspace_override,
            backend: RealLaunchBackend,
        }
    }
}

impl<B: LaunchBackend> McpServer<B> {
    pub fn with_backend(workspace_override: Option<PathBuf>, backend: B) -> Self {
        Self {
            workspace_override,
            backend,
        }
    }

    /// Run the newline-delimited JSON-RPC 2.0 loop over `reader` and `writer` until EOF.
    /// Never writes non-protocol output to `writer`.
    pub fn run_stdio<R: BufRead, W: Write>(
        &self,
        mut reader: R,
        mut writer: W,
    ) -> io::Result<()> {
        let mut line = String::new();
        loop {
            line.clear();
            let bytes_read = reader.read_line(&mut line)?;
            if bytes_read == 0 {
                break;
            }

            let trimmed = line.trim();
            if trimmed.is_empty() {
                continue;
            }

            if let Some(response) = self.handle_message(trimmed) {
                writeln!(writer, "{response}")?;
                writer.flush()?;
            }
        }
        Ok(())
    }

    /// Process a single JSON-RPC 2.0 message line and return an optional serialized response.
    /// Notifications (messages without `id`) return `None`.
    pub fn handle_message(&self, raw: &str) -> Option<String> {
        let parsed: Value = match serde_json::from_str(raw) {
            Ok(v) => v,
            Err(err) => {
                return Some(
                    jsonrpc_error(
                        Value::Null,
                        JSONRPC_PARSE_ERROR,
                        &format!("Parse error: {err}"),
                    )
                    .to_string(),
                );
            }
        };

        let Some(obj) = parsed.as_object() else {
            return Some(
                jsonrpc_error(
                    Value::Null,
                    JSONRPC_INVALID_REQUEST,
                    "Invalid JSON-RPC request: expected JSON object.",
                )
                .to_string(),
            );
        };

        let id = obj.get("id").cloned();
        let Some(method) = obj.get("method").and_then(Value::as_str) else {
            return id.map(|req_id| {
                jsonrpc_error(
                    req_id,
                    JSONRPC_INVALID_REQUEST,
                    "Invalid JSON-RPC request: missing 'method' string.",
                )
                .to_string()
            });
        };

        // Notifications have no `id` and must not receive a JSON-RPC response.
        let req_id = id?;

        let params = obj.get("params").cloned().unwrap_or(Value::Null);
        let response = match method {
            "initialize" => jsonrpc_result(req_id, build_initialize_result(&params)),
            "ping" => jsonrpc_result(req_id, json!({})),
            "tools/list" => jsonrpc_result(req_id, json!({ "tools": tool_definitions() })),
            "tools/call" => self.handle_tools_call(req_id, &params),
            other => jsonrpc_error(
                req_id,
                JSONRPC_METHOD_NOT_FOUND,
                &format!("Method not found: '{other}'"),
            ),
        };

        Some(response.to_string())
    }

    fn handle_tools_call(&self, req_id: Value, params: &Value) -> Value {
        let Some(obj) = params.as_object() else {
            return jsonrpc_error(
                req_id,
                JSONRPC_INVALID_PARAMS,
                "Invalid params for tools/call: expected object with 'name'.",
            );
        };

        let Some(tool_name) = obj.get("name").and_then(Value::as_str) else {
            return jsonrpc_error(
                req_id,
                JSONRPC_INVALID_PARAMS,
                "Invalid params for tools/call: missing tool 'name'.",
            );
        };

        let args = obj
            .get("arguments")
            .and_then(Value::as_object)
            .cloned()
            .unwrap_or_default();

        let result = match tool_name {
            "list_projects" => self.tool_list_projects(&args),
            "list_groups" => self.tool_list_groups(&args),
            "list_ides" => self.tool_list_ides(),
            "open_project" => self.tool_open_project(&args),
            "open_group" => self.tool_open_group(&args),
            "open_in_file_manager" => self.tool_open_in_file_manager(&args),
            unknown => {
                return jsonrpc_error(
                    req_id,
                    JSONRPC_INVALID_PARAMS,
                    &format!("Unknown tool: '{unknown}'"),
                );
            }
        };

        jsonrpc_result(req_id, result)
    }

    fn load_fresh_workspace(&self) -> Result<WorkspaceData, String> {
        load_workspace(self.workspace_override.as_deref())
    }

    fn tool_list_projects(&self, args: &serde_json::Map<String, Value>) -> Value {
        let ws = match self.load_fresh_workspace() {
            Ok(ws) => ws,
            Err(err) => return tool_error(&err),
        };

        let query = optional_string_arg(args, "query");
        let projects = ws.filter_projects(query.as_deref());

        let items: Vec<Value> = projects
            .into_iter()
            .map(|p| {
                let effective_ide = ws
                    .resolve_effective_ide_for_project(p, None)
                    .map(|ide| json!({ "id": ide.id, "name": ide.name }))
                    .unwrap_or(Value::Null);

                json!({
                    "id": p.id,
                    "name": p.name,
                    "path": p.path,
                    "pinned": p.pinned,
                    "defaultIdeOverride": p.default_ide,
                    "effectiveIde": effective_ide
                })
            })
            .collect();

        let payload = json!({
            "count": items.len(),
            "defaultIde": ws.default_ide,
            "projects": items
        });

        tool_ok(&serde_json::to_string_pretty(&payload).unwrap_or_else(|_| payload.to_string()))
    }

    fn tool_list_groups(&self, args: &serde_json::Map<String, Value>) -> Value {
        let ws = match self.load_fresh_workspace() {
            Ok(ws) => ws,
            Err(err) => return tool_error(&err),
        };

        let query = optional_string_arg(args, "query");
        let groups = ws.filter_groups(query.as_deref());

        let items: Vec<Value> = groups
            .into_iter()
            .map(|g| {
                let members: Vec<Value> = ws
                    .group_projects(g)
                    .into_iter()
                    .map(|p| {
                        json!({
                            "id": p.id,
                            "name": p.name,
                            "path": p.path
                        })
                    })
                    .collect();

                json!({
                    "id": g.id,
                    "name": g.name,
                    "defaultIdeOverride": g.default_ide,
                    "memberCount": members.len(),
                    "projects": members
                })
            })
            .collect();

        let payload = json!({
            "count": items.len(),
            "groups": items
        });

        tool_ok(&serde_json::to_string_pretty(&payload).unwrap_or_else(|_| payload.to_string()))
    }

    fn tool_list_ides(&self) -> Value {
        let ws = match self.load_fresh_workspace() {
            Ok(ws) => ws,
            Err(err) => return tool_error(&err),
        };

        let ides: Vec<Value> = ws
            .all_ides()
            .into_iter()
            .map(|ide| {
                json!({
                    "id": ide.id,
                    "name": ide.name,
                    "command": ide.command,
                    "isCustom": ide.is_custom
                })
            })
            .collect();

        let payload = json!({
            "defaultIde": ws.default_ide,
            "count": ides.len(),
            "ides": ides
        });

        tool_ok(&serde_json::to_string_pretty(&payload).unwrap_or_else(|_| payload.to_string()))
    }

    fn tool_open_project(&self, args: &serde_json::Map<String, Value>) -> Value {
        let Some(project_query) = required_string_arg(args, "project") else {
            return tool_error("Missing required argument 'project'.");
        };
        let ide_query = optional_string_arg(args, "ide");

        let ws = match self.load_fresh_workspace() {
            Ok(ws) => ws,
            Err(err) => return tool_error(&err),
        };

        let project = match ws.resolve_project(&project_query) {
            Ok(p) => p,
            Err(err) => return tool_error(&format_project_resolve_error(&err)),
        };

        let ide = match ws.resolve_effective_ide_for_project(project, ide_query.as_deref()) {
            Ok(ide) => ide,
            Err(err) => return tool_error(&format_ide_resolve_error(&ws, &err)),
        };

        match self.backend.launch_in_ide(&project.path, &ide) {
            Ok(_) => tool_ok(&format!(
                "Opened \"{}\" ({}) in {}.",
                project.name, project.path, ide.name
            )),
            Err(err) => tool_error(&format!(
                "Failed to open \"{}\" ({}) in {}: {err}",
                project.name, project.path, ide.name
            )),
        }
    }

    fn tool_open_group(&self, args: &serde_json::Map<String, Value>) -> Value {
        let Some(group_query) = required_string_arg(args, "group") else {
            return tool_error("Missing required argument 'group'.");
        };
        let ide_query = optional_string_arg(args, "ide");

        let ws = match self.load_fresh_workspace() {
            Ok(ws) => ws,
            Err(err) => return tool_error(&err),
        };

        let group = match ws.resolve_group(&group_query) {
            Ok(g) => g,
            Err(err) => return tool_error(&format_group_resolve_error(&err)),
        };

        let members = ws.group_projects(group);
        if members.is_empty() {
            return tool_error(&format!(
                "Workspace Group \"{}\" has no member projects to open.",
                group.name
            ));
        }

        // Validate an explicit IDE query up front before launching any folder.
        if let Some(ref requested_ide) = ide_query
            && let Err(err) = ws.resolve_ide_query(requested_ide)
        {
            return tool_error(&format_ide_resolve_error(&ws, &err));
        }

        let mut launched = Vec::new();
        let mut failed = Vec::new();

        for project in members {
            let ide = match ws.resolve_effective_ide_for_group_member(
                group,
                project,
                ide_query.as_deref(),
            ) {
                Ok(ide) => ide,
                Err(err) => {
                    failed.push(format!(
                        "- {} ({}): {}",
                        project.name,
                        project.path,
                        format_ide_resolve_error(&ws, &err)
                    ));
                    continue;
                }
            };

            match self.backend.launch_in_ide(&project.path, &ide) {
                Ok(_) => launched.push(format!(
                    "- {} ({}) in {}",
                    project.name, project.path, ide.name
                )),
                Err(err) => failed.push(format!(
                    "- {} ({}) in {}: {err}",
                    project.name, project.path, ide.name
                )),
            }
        }

        if failed.is_empty() {
            tool_ok(&format!(
                "Opened Workspace Group \"{}\" ({} project{}):\n{}",
                group.name,
                launched.len(),
                if launched.len() == 1 { "" } else { "s" },
                launched.join("\n")
            ))
        } else {
            let mut summary = format!(
                "Workspace Group \"{}\" finished with {} launched and {} failed.",
                group.name,
                launched.len(),
                failed.len()
            );
            if !launched.is_empty() {
                summary.push_str("\nLaunched:\n");
                summary.push_str(&launched.join("\n"));
            }
            summary.push_str("\nFailed:\n");
            summary.push_str(&failed.join("\n"));
            tool_error(&summary)
        }
    }

    fn tool_open_in_file_manager(&self, args: &serde_json::Map<String, Value>) -> Value {
        let Some(project_query) = required_string_arg(args, "project") else {
            return tool_error("Missing required argument 'project'.");
        };

        let ws = match self.load_fresh_workspace() {
            Ok(ws) => ws,
            Err(err) => return tool_error(&err),
        };

        let project = match ws.resolve_project(&project_query) {
            Ok(p) => p,
            Err(err) => return tool_error(&format_project_resolve_error(&err)),
        };

        match self.backend.open_in_file_manager(&project.path) {
            Ok(msg) => tool_ok(&format!(
                "{msg}: \"{}\" ({}).",
                project.name, project.path
            )),
            Err(err) => tool_error(&format!(
                "Failed to open \"{}\" ({}) in file manager: {err}",
                project.name, project.path
            )),
        }
    }
}

/// Client-ready MCP server launch configuration exposed to the OpenIn desktop UI.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpServerConfig {
    pub server_name: String,
    pub command: String,
    pub args: Vec<String>,
    pub platform: String,
}

/// Build an `McpServerConfig` from a resolved executable path and OS platform identifier.
pub fn build_mcp_server_config(executable_path: &Path, platform: &str) -> McpServerConfig {
    let raw = executable_path.to_string_lossy();
    // Strip Windows extended-length UNC prefix (`\\?\`) if present so JSON configs stay clean.
    let command = raw.strip_prefix(r"\\?\").unwrap_or(&raw).to_string();

    McpServerConfig {
        server_name: "openin".to_string(),
        command,
        args: vec!["--mcp".to_string()],
        platform: platform.to_string(),
    }
}

/// Detect the currently running OpenIn executable path and build its MCP server config.
pub fn current_mcp_server_config() -> Result<McpServerConfig, String> {
    let exe = env::current_exe()
        .map_err(|err| format!("Failed to detect OpenIn executable path: {err}"))?;
    let platform = if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else {
        "linux"
    };
    Ok(build_mcp_server_config(&exe, platform))
}

/// Entry point for running OpenIn's headless stdio MCP server.
pub fn run_mcp_stdio(workspace_override: Option<PathBuf>) -> io::Result<()> {
    let server = McpServer::new(workspace_override);
    let stdin = io::stdin();
    let stdout = io::stdout();
    server.run_stdio(stdin.lock(), stdout.lock())
}

fn build_initialize_result(params: &Value) -> Value {
    let negotiated_version = params
        .get("protocolVersion")
        .and_then(Value::as_str)
        .filter(|v| SUPPORTED_PROTOCOL_VERSIONS.contains(v))
        .unwrap_or(DEFAULT_PROTOCOL_VERSION);

    json!({
        "protocolVersion": negotiated_version,
        "capabilities": {
            "tools": {
                "listChanged": false
            }
        },
        "serverInfo": {
            "name": "openin",
            "version": env!("CARGO_PKG_VERSION")
        },
        "instructions": "OpenIn manages the user's saved developer project folders, Workspace Groups, and preferred code editors. Always use these tools to inspect saved projects/groups/IDEs and launch them in the requested editor or native OS file manager."
    })
}

fn tool_definitions() -> Value {
    json!([
        {
            "name": "list_projects",
            "description": "List saved project folders in OpenIn along with their paths, pinned status, and resolved default IDE. Optionally filter by a search query.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Optional case-insensitive filter matched against project name, ID, or path."
                    }
                },
                "additionalProperties": false
            },
            "annotations": {
                "readOnlyHint": true,
                "openWorldHint": false
            }
        },
        {
            "name": "list_groups",
            "description": "List saved Workspace Groups (launch macros) in OpenIn along with their member project folders and optional group-level IDE override.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Optional case-insensitive filter matched against group name or ID."
                    }
                },
                "additionalProperties": false
            },
            "annotations": {
                "readOnlyHint": true,
                "openWorldHint": false
            }
        },
        {
            "name": "list_ides",
            "description": "List all built-in and user-configured Custom IDEs in OpenIn along with the current Global Default IDE.",
            "inputSchema": {
                "type": "object",
                "properties": {},
                "additionalProperties": false
            },
            "annotations": {
                "readOnlyHint": true,
                "openWorldHint": false
            }
        },
        {
            "name": "open_project",
            "description": "Find a saved project folder in OpenIn by name, ID, or path and launch it in its configured IDE or a specific requested IDE (built-in, alias, or saved Custom IDE).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "project": {
                        "type": "string",
                        "description": "Project name, ID, or path registered in OpenIn (e.g. 'Frontend', 'Payments API')."
                    },
                    "ide": {
                        "type": "string",
                        "description": "Optional IDE name, ID, CLI command, or alias to override the project's default editor (e.g. 'VS Code', 'Cursor', 'IntelliJ', 'WebStorm', or a saved Custom IDE name)."
                    }
                },
                "required": ["project"],
                "additionalProperties": false
            },
            "annotations": {
                "readOnlyHint": false,
                "openWorldHint": false
            }
        },
        {
            "name": "open_group",
            "description": "Launch all project folders belonging to a saved OpenIn Workspace Group simultaneously, using each folder's configured IDE, the group's IDE override, or an explicitly requested IDE.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "group": {
                        "type": "string",
                        "description": "Workspace Group name or ID registered in OpenIn (e.g. 'Fullstack App')."
                    },
                    "ide": {
                        "type": "string",
                        "description": "Optional IDE name, ID, or alias to launch all member folders in."
                    }
                },
                "required": ["group"],
                "additionalProperties": false
            },
            "annotations": {
                "readOnlyHint": false,
                "openWorldHint": false
            }
        },
        {
            "name": "open_in_file_manager",
            "description": "Open a saved OpenIn project folder in the native OS file manager (Windows File Explorer, macOS Finder, or Linux File Manager).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "project": {
                        "type": "string",
                        "description": "Project name, ID, or path registered in OpenIn."
                    }
                },
                "required": ["project"],
                "additionalProperties": false
            },
            "annotations": {
                "readOnlyHint": false,
                "openWorldHint": false
            }
        }
    ])
}

fn required_string_arg(args: &serde_json::Map<String, Value>, key: &str) -> Option<String> {
    args.get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
}

fn optional_string_arg(args: &serde_json::Map<String, Value>, key: &str) -> Option<String> {
    args.get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(ToString::to_string)
}

fn jsonrpc_result(id: Value, result: Value) -> Value {
    json!({
        "jsonrpc": "2.0",
        "id": id,
        "result": result
    })
}

fn jsonrpc_error(id: Value, code: i64, message: &str) -> Value {
    json!({
        "jsonrpc": "2.0",
        "id": id,
        "error": {
            "code": code,
            "message": message
        }
    })
}

fn tool_ok(text: &str) -> Value {
    json!({
        "content": [
            {
                "type": "text",
                "text": text
            }
        ]
    })
}

fn tool_error(text: &str) -> Value {
    json!({
        "content": [
            {
                "type": "text",
                "text": text
            }
        ],
        "isError": true
    })
}

fn format_project_resolve_error(err: &ResolveError<WorkspaceProject>) -> String {
    match err {
        ResolveError::EmptyQuery => "Project query cannot be empty.".to_string(),
        ResolveError::NotFound(query) => format!(
            "No saved OpenIn project matched \"{query}\". Call list_projects to see available projects."
        ),
        ResolveError::Ambiguous { query, candidates } => {
            let list = candidates
                .iter()
                .map(|p| format!("- {} (id: {}, path: {})", p.name, p.id, p.path))
                .collect::<Vec<_>>()
                .join("\n");
            format!(
                "Multiple OpenIn projects matched \"{query}\". Please specify which one:\n{list}"
            )
        }
    }
}

fn format_group_resolve_error(err: &ResolveError<WorkspaceGroup>) -> String {
    match err {
        ResolveError::EmptyQuery => "Workspace Group query cannot be empty.".to_string(),
        ResolveError::NotFound(query) => format!(
            "No saved OpenIn Workspace Group matched \"{query}\". Call list_groups to see available groups."
        ),
        ResolveError::Ambiguous { query, candidates } => {
            let list = candidates
                .iter()
                .map(|g| format!("- {} (id: {})", g.name, g.id))
                .collect::<Vec<_>>()
                .join("\n");
            format!(
                "Multiple OpenIn Workspace Groups matched \"{query}\". Please specify which one:\n{list}"
            )
        }
    }
}

fn format_ide_resolve_error(ws: &WorkspaceData, err: &ResolveError<IdeInfo>) -> String {
    match err {
        ResolveError::EmptyQuery => "IDE query cannot be empty.".to_string(),
        ResolveError::NotFound(query) => {
            let available = ws
                .all_ides()
                .into_iter()
                .map(|ide| format!("{} ({})", ide.name, ide.id))
                .collect::<Vec<_>>()
                .join(", ");
            format!(
                "No configured OpenIn IDE matched \"{query}\". Available IDEs: {available}."
            )
        }
        ResolveError::Ambiguous { query, candidates } => {
            let list = candidates
                .iter()
                .map(|ide| format!("- {} (id: {}, command: {})", ide.name, ide.id, ide.command))
                .collect::<Vec<_>>()
                .join("\n");
            format!(
                "Multiple OpenIn IDEs matched \"{query}\". Please specify which one:\n{list}"
            )
        }
    }
}

#[cfg(test)]
mod tests {
    use std::cell::RefCell;
    use std::fs;
    use std::io::Cursor;
    use std::path::{Path, PathBuf};

    use serde_json::{Value, json};

    use super::{LaunchBackend, McpServer, build_mcp_server_config, parse_cli_args};
    use crate::workspace::IdeInfo;

    #[derive(Default)]
    struct MockLaunchBackend {
        ide_launches: RefCell<Vec<(String, String)>>,
        file_manager_opens: RefCell<Vec<String>>,
        fail_on_path: Option<String>,
    }

    impl LaunchBackend for MockLaunchBackend {
        fn launch_in_ide(&self, project_path: &str, ide: &IdeInfo) -> Result<String, String> {
            if self.fail_on_path.as_deref() == Some(project_path) {
                return Err("Simulated launcher failure".to_string());
            }
            self.ide_launches
                .borrow_mut()
                .push((project_path.to_string(), ide.id.clone()));
            Ok(format!("Opened in {}", ide.name))
        }

        fn open_in_file_manager(&self, project_path: &str) -> Result<String, String> {
            self.file_manager_opens
                .borrow_mut()
                .push(project_path.to_string());
            Ok("Opened in File Manager".to_string())
        }
    }

    fn write_temp_workspace(test_name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("openin_mcp_{test_name}"));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("should create temp dir");
        let file = dir.join("workspace.json");
        fs::write(
            &file,
            r#"{
                "defaultIde": "vscode",
                "customIdes": [
                    {
                        "id": "custom-windsurf",
                        "name": "Windsurf",
                        "command": "windsurf"
                    }
                ],
                "projects": [
                    {
                        "id": "proj-1",
                        "name": "Folder 1",
                        "path": "C:\\Projects\\My App\\Frontend",
                        "pinned": true
                    },
                    {
                        "id": "proj-2",
                        "name": "Folder 2",
                        "path": "C:\\Projects\\My App\\Backend",
                        "defaultIde": "custom-windsurf"
                    }
                ],
                "groups": [
                    {
                        "id": "grp-1",
                        "name": "Fullstack",
                        "projectIds": ["proj-1", "proj-2"]
                    }
                ]
            }"#,
        )
        .expect("should write temp workspace");
        file
    }

    fn cleanup_temp_workspace(file: &Path) {
        if let Some(parent) = file.parent() {
            let _ = fs::remove_dir_all(parent);
        }
    }

    #[test]
    fn parses_mcp_and_workspace_cli_flags() {
        let none = parse_cli_args(["OpenIn"]).unwrap();
        assert!(!none.enabled);
        assert_eq!(none.workspace_override, None);

        let mcp_only = parse_cli_args(["--mcp"]).unwrap();
        assert!(mcp_only.enabled);
        assert_eq!(mcp_only.workspace_override, None);

        let with_ws =
            parse_cli_args(["--mcp", "--workspace", "C:\\Projects\\workspace.json"]).unwrap();
        assert!(with_ws.enabled);
        assert_eq!(
            with_ws.workspace_override,
            Some(PathBuf::from("C:\\Projects\\workspace.json"))
        );

        let with_eq = parse_cli_args(["--mcp", "--workspace=/tmp/workspace.json"]).unwrap();
        assert!(with_eq.enabled);
        assert_eq!(
            with_eq.workspace_override,
            Some(PathBuf::from("/tmp/workspace.json"))
        );

        assert!(parse_cli_args(["--mcp", "--workspace"]).is_err());
    }

    #[test]
    fn handles_initialize_notifications_ping_and_tools_list() {
        let server = McpServer::with_backend(None, MockLaunchBackend::default());

        let init_resp: Value = serde_json::from_str(
            &server
                .handle_message(
                    &json!({
                        "jsonrpc": "2.0",
                        "id": 1,
                        "method": "initialize",
                        "params": { "protocolVersion": "2025-03-26" }
                    })
                    .to_string(),
                )
                .expect("initialize must respond"),
        )
        .unwrap();

        assert_eq!(init_resp["id"], 1);
        assert_eq!(init_resp["result"]["protocolVersion"], "2025-03-26");
        assert_eq!(init_resp["result"]["serverInfo"]["name"], "openin");

        // Notification must not produce a response
        assert!(
            server
                .handle_message(
                    &json!({
                        "jsonrpc": "2.0",
                        "method": "notifications/initialized"
                    })
                    .to_string()
                )
                .is_none()
        );

        let ping_resp: Value = serde_json::from_str(
            &server
                .handle_message(
                    &json!({
                        "jsonrpc": "2.0",
                        "id": "ping-1",
                        "method": "ping"
                    })
                    .to_string(),
                )
                .unwrap(),
        )
        .unwrap();
        assert_eq!(ping_resp["id"], "ping-1");
        assert_eq!(ping_resp["result"], json!({}));

        let tools_resp: Value = serde_json::from_str(
            &server
                .handle_message(
                    &json!({
                        "jsonrpc": "2.0",
                        "id": 2,
                        "method": "tools/list"
                    })
                    .to_string(),
                )
                .unwrap(),
        )
        .unwrap();

        let tools = tools_resp["result"]["tools"].as_array().unwrap();
        let names: Vec<&str> = tools.iter().map(|t| t["name"].as_str().unwrap()).collect();
        assert_eq!(
            names,
            vec![
                "list_projects",
                "list_groups",
                "list_ides",
                "open_project",
                "open_group",
                "open_in_file_manager"
            ]
        );
    }

    #[test]
    fn executes_list_and_launch_tools_against_workspace() {
        let ws_file = write_temp_workspace("tools_exec");
        let server = McpServer::with_backend(Some(ws_file.clone()), MockLaunchBackend::default());

        // 1. list_projects
        let list_resp: Value = serde_json::from_str(
            &server
                .handle_message(
                    &json!({
                        "jsonrpc": "2.0",
                        "id": 10,
                        "method": "tools/call",
                        "params": { "name": "list_projects", "arguments": {} }
                    })
                    .to_string(),
                )
                .unwrap(),
        )
        .unwrap();
        let list_text = list_resp["result"]["content"][0]["text"].as_str().unwrap();
        assert!(list_text.contains("Folder 1"));
        assert!(list_text.contains("Folder 2"));

        // 2. open_project with default IDE
        let open_default: Value = serde_json::from_str(
            &server
                .handle_message(
                    &json!({
                        "jsonrpc": "2.0",
                        "id": 11,
                        "method": "tools/call",
                        "params": {
                            "name": "open_project",
                            "arguments": { "project": "Folder 1" }
                        }
                    })
                    .to_string(),
                )
                .unwrap(),
        )
        .unwrap();
        assert!(open_default["result"].get("isError").is_none());
        assert!(
            open_default["result"]["content"][0]["text"]
                .as_str()
                .unwrap()
                .contains("VS Code")
        );

        // 3. open_project with explicit IDE override ("IntelliJ")
        let open_override: Value = serde_json::from_str(
            &server
                .handle_message(
                    &json!({
                        "jsonrpc": "2.0",
                        "id": 12,
                        "method": "tools/call",
                        "params": {
                            "name": "open_project",
                            "arguments": { "project": "Folder 1", "ide": "IntelliJ" }
                        }
                    })
                    .to_string(),
                )
                .unwrap(),
        )
        .unwrap();
        assert!(open_override["result"].get("isError").is_none());
        assert!(
            open_override["result"]["content"][0]["text"]
                .as_str()
                .unwrap()
                .contains("IntelliJ IDEA")
        );

        // 4. open_group launches both projects using their respective resolved IDEs
        let open_group: Value = serde_json::from_str(
            &server
                .handle_message(
                    &json!({
                        "jsonrpc": "2.0",
                        "id": 13,
                        "method": "tools/call",
                        "params": {
                            "name": "open_group",
                            "arguments": { "group": "Fullstack" }
                        }
                    })
                    .to_string(),
                )
                .unwrap(),
        )
        .unwrap();
        assert!(open_group["result"].get("isError").is_none());

        // 5. open_in_file_manager
        let open_fm: Value = serde_json::from_str(
            &server
                .handle_message(
                    &json!({
                        "jsonrpc": "2.0",
                        "id": 14,
                        "method": "tools/call",
                        "params": {
                            "name": "open_in_file_manager",
                            "arguments": { "project": "Folder 2" }
                        }
                    })
                    .to_string(),
                )
                .unwrap(),
        )
        .unwrap();
        assert!(open_fm["result"].get("isError").is_none());

        let launches = server.backend.ide_launches.borrow();
        assert_eq!(
            *launches,
            vec![
                ("C:\\Projects\\My App\\Frontend".to_string(), "vscode".to_string()),
                ("C:\\Projects\\My App\\Frontend".to_string(), "intellij".to_string()),
                ("C:\\Projects\\My App\\Frontend".to_string(), "vscode".to_string()),
                (
                    "C:\\Projects\\My App\\Backend".to_string(),
                    "custom-windsurf".to_string()
                ),
            ]
        );
        assert_eq!(
            *server.backend.file_manager_opens.borrow(),
            vec!["C:\\Projects\\My App\\Backend".to_string()]
        );

        cleanup_temp_workspace(&ws_file);
    }

    #[test]
    fn surfaces_ambiguity_and_protocol_errors_cleanly() {
        let ws_file = write_temp_workspace("errors");
        let server = McpServer::with_backend(Some(ws_file.clone()), MockLaunchBackend::default());

        // Ambiguous project ("Folder" matches Folder 1 and Folder 2)
        let ambig_proj: Value = serde_json::from_str(
            &server
                .handle_message(
                    &json!({
                        "jsonrpc": "2.0",
                        "id": 20,
                        "method": "tools/call",
                        "params": {
                            "name": "open_project",
                            "arguments": { "project": "Folder" }
                        }
                    })
                    .to_string(),
                )
                .unwrap(),
        )
        .unwrap();
        assert_eq!(ambig_proj["result"]["isError"], true);
        let msg = ambig_proj["result"]["content"][0]["text"].as_str().unwrap();
        assert!(msg.contains("Folder 1"));
        assert!(msg.contains("Folder 2"));

        // Ambiguous vendor IDE ("JetBrains" matches WebStorm and IntelliJ IDEA)
        let ambig_ide: Value = serde_json::from_str(
            &server
                .handle_message(
                    &json!({
                        "jsonrpc": "2.0",
                        "id": 21,
                        "method": "tools/call",
                        "params": {
                            "name": "open_project",
                            "arguments": { "project": "Folder 1", "ide": "JetBrains" }
                        }
                    })
                    .to_string(),
                )
                .unwrap(),
        )
        .unwrap();
        assert_eq!(ambig_ide["result"]["isError"], true);
        let ide_msg = ambig_ide["result"]["content"][0]["text"].as_str().unwrap();
        assert!(ide_msg.contains("WebStorm"));
        assert!(ide_msg.contains("IntelliJ IDEA"));

        // Invalid JSON -> JSON-RPC Parse Error (-32700)
        let parse_err: Value =
            serde_json::from_str(&server.handle_message("{ broken json").unwrap()).unwrap();
        assert_eq!(parse_err["error"]["code"], -32700);

        // Unknown method -> JSON-RPC Method Not Found (-32601)
        let method_err: Value = serde_json::from_str(
            &server
                .handle_message(
                    &json!({ "jsonrpc": "2.0", "id": 22, "method": "unknown/method" }).to_string(),
                )
                .unwrap(),
        )
        .unwrap();
        assert_eq!(method_err["error"]["code"], -32601);

        cleanup_temp_workspace(&ws_file);
    }

    #[test]
    fn runs_newline_delimited_stdio_session_cleanly() {
        let ws_file = write_temp_workspace("stdio_session");
        let server = McpServer::with_backend(Some(ws_file.clone()), MockLaunchBackend::default());

        let input = format!(
            "{}\n{}\n{}\n",
            json!({ "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {} }),
            json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }),
            json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": { "name": "list_ides", "arguments": {} } }),
        );

        let mut output = Vec::new();
        server
            .run_stdio(Cursor::new(input.as_bytes()), &mut output)
            .expect("stdio loop should finish cleanly on EOF");

        let out_str = String::from_utf8(output).unwrap();
        let lines: Vec<&str> = out_str.lines().collect();
        // Exactly 2 responses (initialize + list_ides); notification produced 0 lines
        assert_eq!(lines.len(), 2);

        let second: Value = serde_json::from_str(lines[1]).unwrap();
        assert_eq!(second["id"], 2);
        assert!(
            second["result"]["content"][0]["text"]
                .as_str()
                .unwrap()
                .contains("Windsurf")
        );

        cleanup_temp_workspace(&ws_file);
    }

    #[test]
    fn builds_clean_mcp_server_config_and_strips_windows_unc_prefix() {
        let win_cfg = build_mcp_server_config(
            Path::new(r"\\?\C:\Program Files\OpenIn\OpenIn.exe"),
            "windows",
        );
        assert_eq!(win_cfg.server_name, "openin");
        assert_eq!(win_cfg.command, r"C:\Program Files\OpenIn\OpenIn.exe");
        assert_eq!(win_cfg.args, vec!["--mcp"]);
        assert_eq!(win_cfg.platform, "windows");

        let mac_cfg = build_mcp_server_config(
            Path::new("/Applications/OpenIn.app/Contents/MacOS/OpenIn"),
            "macos",
        );
        assert_eq!(
            mac_cfg.command,
            "/Applications/OpenIn.app/Contents/MacOS/OpenIn"
        );
        assert_eq!(mac_cfg.platform, "macos");
    }
}
