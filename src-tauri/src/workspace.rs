use std::collections::HashSet;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::launcher::{builtin_ide_specs, resolve_ide_spec, validate_custom_command};

/// Tauri application identifier from `tauri.conf.json`.
pub const APP_IDENTIFIER: &str = "com.av404.openin";

/// Store filename used by `tauri-plugin-store` for OpenIn's persisted workspace.
pub const WORKSPACE_FILE_NAME: &str = "workspace.json";

/// Global fallback IDE identifier when no default or override is set.
pub const DEFAULT_GLOBAL_IDE: &str = "vscode";

/// A saved project folder entry in `workspace.json`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceProject {
    pub id: String,
    pub name: String,
    pub path: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default_ide: Option<String>,
    #[serde(default)]
    pub pinned: bool,
}

/// A user-defined custom IDE entry in `workspace.json`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceCustomIde {
    pub id: String,
    pub name: String,
    pub command: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub macos_app_name: Option<String>,
}

/// A saved Workspace Group ("Open All" launch macro) in `workspace.json`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceGroup {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub project_ids: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default_ide: Option<String>,
}

/// Unified descriptor for either a built-in IDE or a saved Custom IDE.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IdeInfo {
    pub id: String,
    pub name: String,
    pub command: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub macos_app_name: Option<String>,
    pub is_custom: bool,
}

/// Sanitized view of OpenIn's persisted `workspace.json`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WorkspaceData {
    pub projects: Vec<WorkspaceProject>,
    pub default_ide: String,
    pub custom_ides: Vec<WorkspaceCustomIde>,
    pub groups: Vec<WorkspaceGroup>,
}

impl Default for WorkspaceData {
    fn default() -> Self {
        Self {
            projects: Vec::new(),
            default_ide: DEFAULT_GLOBAL_IDE.to_string(),
            custom_ides: Vec::new(),
            groups: Vec::new(),
        }
    }
}

/// Structured resolution failure for project, group, or IDE lookups.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ResolveError<T> {
    EmptyQuery,
    NotFound(String),
    Ambiguous { query: String, candidates: Vec<T> },
}

/// Resolve the OS-standard `workspace.json` location used by Tauri's `plugin-store`
/// (`<app_data_dir>/com.av404.openin/workspace.json`).
pub fn default_workspace_path() -> Result<PathBuf, String> {
    let base_dir = app_data_base_dir().ok_or_else(|| {
        "Could not determine the OS application data directory for OpenIn.".to_string()
    })?;
    Ok(base_dir.join(APP_IDENTIFIER).join(WORKSPACE_FILE_NAME))
}

#[cfg(target_os = "windows")]
fn app_data_base_dir() -> Option<PathBuf> {
    if let Some(appdata) = env::var_os("APPDATA").filter(|v| !v.is_empty()) {
        return Some(PathBuf::from(appdata));
    }
    env::var_os("USERPROFILE")
        .filter(|v| !v.is_empty())
        .map(|profile| PathBuf::from(profile).join("AppData").join("Roaming"))
}

#[cfg(target_os = "macos")]
fn app_data_base_dir() -> Option<PathBuf> {
    env::var_os("HOME")
        .filter(|v| !v.is_empty())
        .map(|home| PathBuf::from(home).join("Library").join("Application Support"))
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn app_data_base_dir() -> Option<PathBuf> {
    if let Some(xdg) = env::var_os("XDG_DATA_HOME").filter(|v| !v.is_empty()) {
        return Some(PathBuf::from(xdg));
    }
    env::var_os("HOME")
        .filter(|v| !v.is_empty())
        .map(|home| PathBuf::from(home).join(".local").join("share"))
}

/// Load and sanitize OpenIn's persisted `workspace.json`.
///
/// When `override_path` is `None`, reads from `default_workspace_path()`.
/// If the file does not exist yet (e.g., fresh installation before any folder is added),
/// returns an empty `WorkspaceData::default()`.
pub fn load_workspace(override_path: Option<&Path>) -> Result<WorkspaceData, String> {
    let path = match override_path {
        Some(custom) => custom.to_path_buf(),
        None => default_workspace_path()?,
    };

    if !path.exists() {
        return Ok(WorkspaceData::default());
    }

    let raw = fs::read_to_string(&path).map_err(|err| {
        format!(
            "Failed to read OpenIn workspace file '{}': {err}",
            path.display()
        )
    })?;

    parse_workspace_json(&raw)
}

/// Parse and sanitize raw `workspace.json` contents into a `WorkspaceData` snapshot.
pub fn parse_workspace_json(raw: &str) -> Result<WorkspaceData, String> {
    let root: Value = serde_json::from_str(raw)
        .map_err(|err| format!("Failed to parse workspace.json: {err}"))?;

    let obj = root
        .as_object()
        .ok_or_else(|| "workspace.json root must be a JSON object.".to_string())?;

    let custom_ides = sanitize_custom_ides(obj.get("customIdes"));

    let mut valid_ide_ids: HashSet<String> = builtin_ide_specs()
        .iter()
        .map(|spec| spec.id.to_string())
        .collect();
    for ide in &custom_ides {
        valid_ide_ids.insert(ide.id.clone());
    }

    let projects = sanitize_projects(obj.get("projects"), &valid_ide_ids);
    let valid_project_ids: HashSet<String> = projects.iter().map(|p| p.id.clone()).collect();
    let groups = sanitize_groups(obj.get("groups"), &valid_project_ids, &valid_ide_ids);

    let default_ide = obj
        .get("defaultIde")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|id| valid_ide_ids.contains(*id))
        .unwrap_or(DEFAULT_GLOBAL_IDE)
        .to_string();

    Ok(WorkspaceData {
        projects,
        default_ide,
        custom_ides,
        groups,
    })
}

fn sanitize_custom_ides(raw: Option<&Value>) -> Vec<WorkspaceCustomIde> {
    let Some(items) = raw.and_then(Value::as_array) else {
        return Vec::new();
    };

    let mut seen_ids = HashSet::new();
    let mut result = Vec::new();

    for item in items {
        let Some(obj) = item.as_object() else {
            continue;
        };

        let Some(id) = obj.get("id").and_then(Value::as_str).map(str::trim) else {
            continue;
        };
        let Some(name) = obj.get("name").and_then(Value::as_str).map(str::trim) else {
            continue;
        };
        let Some(command_raw) = obj.get("command").and_then(Value::as_str) else {
            continue;
        };

        if id.is_empty() || name.is_empty() || resolve_ide_spec(id).is_ok() {
            continue;
        }

        let Ok(command) = validate_custom_command(command_raw) else {
            continue;
        };

        let macos_app_name = obj
            .get("macosAppName")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .and_then(|s| validate_custom_command(s).ok());

        if seen_ids.insert(id.to_string()) {
            result.push(WorkspaceCustomIde {
                id: id.to_string(),
                name: name.to_string(),
                command,
                macos_app_name,
            });
        }
    }

    result
}

fn sanitize_projects(
    raw: Option<&Value>,
    valid_ide_ids: &HashSet<String>,
) -> Vec<WorkspaceProject> {
    let Some(items) = raw.and_then(Value::as_array) else {
        return Vec::new();
    };

    let mut seen_ids = HashSet::new();
    let mut result = Vec::new();

    for item in items {
        let Some(obj) = item.as_object() else {
            continue;
        };

        let Some(id) = obj.get("id").and_then(Value::as_str).map(str::trim) else {
            continue;
        };
        let Some(name) = obj.get("name").and_then(Value::as_str).map(str::trim) else {
            continue;
        };
        let Some(raw_path) = obj.get("path").and_then(Value::as_str) else {
            continue;
        };

        let path = normalize_path_for_storage(raw_path);
        if id.is_empty() || name.is_empty() || path.is_empty() {
            continue;
        }

        let default_ide = obj
            .get("defaultIde")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|ide_id| valid_ide_ids.contains(*ide_id))
            .map(ToString::to_string);

        let pinned = obj.get("pinned").and_then(Value::as_bool).unwrap_or(false);

        if seen_ids.insert(id.to_string()) {
            result.push(WorkspaceProject {
                id: id.to_string(),
                name: name.to_string(),
                path,
                default_ide,
                pinned,
            });
        }
    }

    result
}

fn sanitize_groups(
    raw: Option<&Value>,
    valid_project_ids: &HashSet<String>,
    valid_ide_ids: &HashSet<String>,
) -> Vec<WorkspaceGroup> {
    let Some(items) = raw.and_then(Value::as_array) else {
        return Vec::new();
    };

    let mut seen_ids = HashSet::new();
    let mut result = Vec::new();

    for item in items {
        let Some(obj) = item.as_object() else {
            continue;
        };

        let Some(id) = obj.get("id").and_then(Value::as_str).map(str::trim) else {
            continue;
        };
        let Some(name) = obj.get("name").and_then(Value::as_str).map(str::trim) else {
            continue;
        };
        let Some(raw_project_ids) = obj.get("projectIds").and_then(Value::as_array) else {
            continue;
        };

        if id.is_empty() || name.is_empty() {
            continue;
        }

        let mut seen_member_ids = HashSet::new();
        let mut project_ids = Vec::new();
        for raw_pid in raw_project_ids {
            if let Some(pid) = raw_pid.as_str()
                && valid_project_ids.contains(pid)
                && seen_member_ids.insert(pid.to_string())
            {
                project_ids.push(pid.to_string());
            }
        }

        let default_ide = obj
            .get("defaultIde")
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|ide_id| valid_ide_ids.contains(*ide_id))
            .map(ToString::to_string);

        if seen_ids.insert(id.to_string()) {
            result.push(WorkspaceGroup {
                id: id.to_string(),
                name: name.to_string(),
                project_ids,
                default_ide,
            });
        }
    }

    result
}

fn normalize_path_for_storage(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return String::new();
    }

    // Preserve POSIX root `/` and Windows drive roots like `C:\`.
    if trimmed == "/" {
        return "/".to_string();
    }

    let bytes = trimmed.as_bytes();
    if bytes.len() >= 3
        && bytes[0].is_ascii_alphabetic()
        && bytes[1] == b':'
        && trimmed[2..].chars().all(|c| c == '\\' || c == '/')
    {
        let sep = trimmed.chars().nth(2).unwrap_or('\\');
        return format!("{}:{sep}", &trimmed[0..1]);
    }

    trimmed.trim_end_matches(['/', '\\']).to_string()
}

fn normalize_query_token(raw: &str) -> String {
    raw.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn builtin_ide_aliases(ide_id: &str) -> &'static [&'static str] {
    match ide_id {
        "vscode" => &["vscode", "vs code", "visual studio code", "code"],
        "cursor" => &["cursor", "cursor ide", "cursor editor"],
        "webstorm" => &["webstorm", "web storm", "jetbrains webstorm", "ws"],
        "intellij" => &[
            "intellij",
            "intellij idea",
            "idea",
            "jetbrains intellij",
            "jetbrains intellij idea",
        ],
        "zed" => &["zed", "zed editor"],
        _ => &[],
    }
}

const JETBRAINS_KEYWORDS: &[&str] = &[
    "jetbrains",
    "intellij",
    "webstorm",
    "pycharm",
    "goland",
    "rustrover",
    "clion",
    "rider",
    "phpstorm",
    "rubymine",
    "datagrip",
    "fleet",
    "android studio",
];

fn is_jetbrains_ide(ide: &IdeInfo) -> bool {
    if ide.id == "webstorm" || ide.id == "intellij" {
        return true;
    }

    let haystacks = [
        ide.id.to_lowercase(),
        ide.name.to_lowercase(),
        ide.command.to_lowercase(),
    ];
    JETBRAINS_KEYWORDS
        .iter()
        .any(|kw| haystacks.iter().any(|h| h.contains(kw)))
}

impl WorkspaceData {
    /// Return all built-in IDEs followed by all saved Custom IDEs.
    pub fn all_ides(&self) -> Vec<IdeInfo> {
        let mut ides: Vec<IdeInfo> = builtin_ide_specs()
            .iter()
            .map(|spec| IdeInfo {
                id: spec.id.to_string(),
                name: spec.display_name.to_string(),
                command: spec.cli.to_string(),
                macos_app_name: Some(spec.macos_app_name.to_string()),
                is_custom: false,
            })
            .collect();

        for custom in &self.custom_ides {
            ides.push(IdeInfo {
                id: custom.id.clone(),
                name: custom.name.clone(),
                command: custom.command.clone(),
                macos_app_name: custom.macos_app_name.clone(),
                is_custom: true,
            });
        }

        ides
    }

    /// Look up an IDE by exact identifier across built-in and saved Custom IDEs.
    pub fn find_ide_by_id(&self, ide_id: &str) -> Option<IdeInfo> {
        self.all_ides().into_iter().find(|ide| ide.id == ide_id)
    }

    /// Resolve a human-friendly IDE query (ID, display name, CLI command, alias, or vendor).
    pub fn resolve_ide_query(&self, query: &str) -> Result<IdeInfo, ResolveError<IdeInfo>> {
        let normalized = normalize_query_token(query);
        if normalized.is_empty() {
            return Err(ResolveError::EmptyQuery);
        }

        let all = self.all_ides();

        // 1. Broad vendor query: "jetbrains" / "jb"
        if normalized == "jetbrains" || normalized == "jb" {
            let jb_candidates: Vec<IdeInfo> =
                all.into_iter().filter(is_jetbrains_ide).collect();
            return match jb_candidates.len() {
                0 => Err(ResolveError::NotFound(query.trim().to_string())),
                1 => Ok(jb_candidates.into_iter().next().expect("checked len == 1")),
                _ => Err(ResolveError::Ambiguous {
                    query: query.trim().to_string(),
                    candidates: jb_candidates,
                }),
            };
        }

        // 2. Exact match on ID, name, CLI command, or built-in alias.
        let exact: Vec<IdeInfo> = all
            .iter()
            .filter(|ide| {
                ide.id.eq_ignore_ascii_case(&normalized)
                    || normalize_query_token(&ide.name) == normalized
                    || ide.command.eq_ignore_ascii_case(&normalized)
                    || builtin_ide_aliases(&ide.id).contains(&normalized.as_str())
            })
            .cloned()
            .collect();

        if exact.len() == 1 {
            return Ok(exact.into_iter().next().expect("checked len == 1"));
        }
        if exact.len() > 1 {
            return Err(ResolveError::Ambiguous {
                query: query.trim().to_string(),
                candidates: exact,
            });
        }

        // 3. Case-insensitive substring match across ID, name, and CLI command.
        let partial: Vec<IdeInfo> = all
            .into_iter()
            .filter(|ide| {
                ide.id.to_lowercase().contains(&normalized)
                    || ide.name.to_lowercase().contains(&normalized)
                    || ide.command.to_lowercase().contains(&normalized)
            })
            .collect();

        match partial.len() {
            0 => Err(ResolveError::NotFound(query.trim().to_string())),
            1 => Ok(partial.into_iter().next().expect("checked len == 1")),
            _ => Err(ResolveError::Ambiguous {
                query: query.trim().to_string(),
                candidates: partial,
            }),
        }
    }

    /// Resolve the effective IDE for launching a project:
    /// explicit query -> project override -> global default IDE -> built-in VS Code.
    pub fn resolve_effective_ide_for_project(
        &self,
        project: &WorkspaceProject,
        explicit_ide: Option<&str>,
    ) -> Result<IdeInfo, ResolveError<IdeInfo>> {
        if let Some(raw) = explicit_ide.map(str::trim).filter(|s| !s.is_empty()) {
            return self.resolve_ide_query(raw);
        }

        if let Some(project_ide_id) = project.default_ide.as_deref()
            && let Some(ide) = self.find_ide_by_id(project_ide_id)
        {
            return Ok(ide);
        }

        if let Some(global_ide) = self.find_ide_by_id(&self.default_ide) {
            return Ok(global_ide);
        }

        Ok(self
            .find_ide_by_id(DEFAULT_GLOBAL_IDE)
            .expect("built-in default IDE always exists"))
    }

    /// Resolve the effective IDE for launching a project as part of a Workspace Group:
    /// explicit query -> group override -> project override -> global default IDE -> VS Code.
    pub fn resolve_effective_ide_for_group_member(
        &self,
        group: &WorkspaceGroup,
        project: &WorkspaceProject,
        explicit_ide: Option<&str>,
    ) -> Result<IdeInfo, ResolveError<IdeInfo>> {
        if let Some(raw) = explicit_ide.map(str::trim).filter(|s| !s.is_empty()) {
            return self.resolve_ide_query(raw);
        }

        if let Some(group_ide_id) = group.default_ide.as_deref()
            && let Some(ide) = self.find_ide_by_id(group_ide_id)
        {
            return Ok(ide);
        }

        self.resolve_effective_ide_for_project(project, None)
    }

    /// Filter saved projects by an optional case-insensitive substring query against name or path.
    pub fn filter_projects(&self, query: Option<&str>) -> Vec<&WorkspaceProject> {
        let Some(needle) = query.map(str::trim).filter(|s| !s.is_empty()) else {
            return self.projects.iter().collect();
        };
        let lower = needle.to_lowercase();
        self.projects
            .iter()
            .filter(|p| {
                p.id.to_lowercase().contains(&lower)
                    || p.name.to_lowercase().contains(&lower)
                    || p.path.to_lowercase().contains(&lower)
            })
            .collect()
    }

    /// Filter saved Workspace Groups by an optional case-insensitive substring query.
    pub fn filter_groups(&self, query: Option<&str>) -> Vec<&WorkspaceGroup> {
        let Some(needle) = query.map(str::trim).filter(|s| !s.is_empty()) else {
            return self.groups.iter().collect();
        };
        let lower = needle.to_lowercase();
        self.groups
            .iter()
            .filter(|g| {
                g.id.to_lowercase().contains(&lower) || g.name.to_lowercase().contains(&lower)
            })
            .collect()
    }

    /// Return the resolved member projects belonging to a Workspace Group in order.
    pub fn group_projects(&self, group: &WorkspaceGroup) -> Vec<&WorkspaceProject> {
        group
            .project_ids
            .iter()
            .filter_map(|pid| self.projects.iter().find(|p| &p.id == pid))
            .collect()
    }

    /// Resolve a saved project by ID, exact name, exact path, or unique partial match.
    pub fn resolve_project(
        &self,
        query: &str,
    ) -> Result<&WorkspaceProject, ResolveError<WorkspaceProject>> {
        let trimmed = query.trim();
        if trimmed.is_empty() {
            return Err(ResolveError::EmptyQuery);
        }

        // 1. Exact ID match (case-insensitive)
        if let Some(found) = self
            .projects
            .iter()
            .find(|p| p.id.eq_ignore_ascii_case(trimmed))
        {
            return Ok(found);
        }

        let normalized_name = normalize_query_token(trimmed);

        // 2. Exact display name match (case-insensitive)
        let exact_name: Vec<&WorkspaceProject> = self
            .projects
            .iter()
            .filter(|p| normalize_query_token(&p.name) == normalized_name)
            .collect();
        if exact_name.len() == 1 {
            return Ok(exact_name[0]);
        }
        if exact_name.len() > 1 {
            return Err(ResolveError::Ambiguous {
                query: trimmed.to_string(),
                candidates: exact_name.into_iter().cloned().collect(),
            });
        }

        // 3. Exact normalized path match
        let normalized_path = normalize_path_for_storage(trimmed);
        let exact_path: Vec<&WorkspaceProject> = self
            .projects
            .iter()
            .filter(|p| p.path.eq_ignore_ascii_case(&normalized_path))
            .collect();
        if exact_path.len() == 1 {
            return Ok(exact_path[0]);
        }
        if exact_path.len() > 1 {
            return Err(ResolveError::Ambiguous {
                query: trimmed.to_string(),
                candidates: exact_path.into_iter().cloned().collect(),
            });
        }

        // 4. Partial name match (case-insensitive substring)
        let lower = trimmed.to_lowercase();
        let partial_name: Vec<&WorkspaceProject> = self
            .projects
            .iter()
            .filter(|p| p.name.to_lowercase().contains(&lower))
            .collect();
        if partial_name.len() == 1 {
            return Ok(partial_name[0]);
        }
        if partial_name.len() > 1 {
            return Err(ResolveError::Ambiguous {
                query: trimmed.to_string(),
                candidates: partial_name.into_iter().cloned().collect(),
            });
        }

        // 5. Partial path match (case-insensitive substring)
        let partial_path: Vec<&WorkspaceProject> = self
            .projects
            .iter()
            .filter(|p| p.path.to_lowercase().contains(&lower))
            .collect();
        match partial_path.len() {
            0 => Err(ResolveError::NotFound(trimmed.to_string())),
            1 => Ok(partial_path[0]),
            _ => Err(ResolveError::Ambiguous {
                query: trimmed.to_string(),
                candidates: partial_path.into_iter().cloned().collect(),
            }),
        }
    }

    /// Resolve a saved Workspace Group by ID, exact name, or unique partial name match.
    pub fn resolve_group(
        &self,
        query: &str,
    ) -> Result<&WorkspaceGroup, ResolveError<WorkspaceGroup>> {
        let trimmed = query.trim();
        if trimmed.is_empty() {
            return Err(ResolveError::EmptyQuery);
        }

        // 1. Exact ID match
        if let Some(found) = self
            .groups
            .iter()
            .find(|g| g.id.eq_ignore_ascii_case(trimmed))
        {
            return Ok(found);
        }

        let normalized_name = normalize_query_token(trimmed);

        // 2. Exact name match
        let exact_name: Vec<&WorkspaceGroup> = self
            .groups
            .iter()
            .filter(|g| normalize_query_token(&g.name) == normalized_name)
            .collect();
        if exact_name.len() == 1 {
            return Ok(exact_name[0]);
        }
        if exact_name.len() > 1 {
            return Err(ResolveError::Ambiguous {
                query: trimmed.to_string(),
                candidates: exact_name.into_iter().cloned().collect(),
            });
        }

        // 3. Partial name match
        let lower = trimmed.to_lowercase();
        let partial_name: Vec<&WorkspaceGroup> = self
            .groups
            .iter()
            .filter(|g| g.name.to_lowercase().contains(&lower))
            .collect();
        match partial_name.len() {
            0 => Err(ResolveError::NotFound(trimmed.to_string())),
            1 => Ok(partial_name[0]),
            _ => Err(ResolveError::Ambiguous {
                query: trimmed.to_string(),
                candidates: partial_name.into_iter().cloned().collect(),
            }),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::{
        APP_IDENTIFIER, DEFAULT_GLOBAL_IDE, ResolveError, WORKSPACE_FILE_NAME, WorkspaceData,
        default_workspace_path, load_workspace, parse_workspace_json,
    };
    use std::fs;

    fn sample_workspace_json() -> &'static str {
        r#"{
            "defaultIde": "cursor",
            "customIdes": [
                {
                    "id": "custom-windsurf",
                    "name": "Windsurf",
                    "command": "windsurf",
                    "macosAppName": "Windsurf"
                },
                {
                    "id": "custom-pycharm",
                    "name": "PyCharm",
                    "command": "pycharm"
                },
                {
                    "id": "custom-bad",
                    "name": "Malicious",
                    "command": "evil; rm -rf /"
                },
                {
                    "id": "vscode",
                    "name": "Shadow Attempt",
                    "command": "evil"
                }
            ],
            "projects": [
                {
                    "id": "proj-1",
                    "name": "Folder 1",
                    "path": "C:\\Projects\\My App\\Frontend\\",
                    "pinned": true
                },
                {
                    "id": "proj-2",
                    "name": "Folder 2",
                    "path": "C:\\Projects\\My App\\Backend",
                    "defaultIde": "custom-windsurf"
                },
                {
                    "id": "proj-3",
                    "name": "Payments API",
                    "path": "/Users/dev/payments-api",
                    "defaultIde": "deleted-ide"
                }
            ],
            "groups": [
                {
                    "id": "grp-1",
                    "name": "Fullstack App",
                    "projectIds": ["proj-1", "proj-2", "missing-proj"],
                    "defaultIde": "webstorm"
                },
                {
                    "id": "grp-2",
                    "name": "Backend Services",
                    "projectIds": ["proj-2", "proj-3"]
                }
            ]
        }"#
    }

    #[test]
    fn resolves_default_workspace_path_with_app_identifier() {
        let path = default_workspace_path().expect("should resolve app data path");
        assert!(path.ends_with(format!("{APP_IDENTIFIER}/{WORKSPACE_FILE_NAME}")));
    }

    #[test]
    fn parses_and_sanitizes_workspace_json() {
        let ws = parse_workspace_json(sample_workspace_json()).expect("valid json should parse");

        assert_eq!(ws.default_ide, "cursor");
        assert_eq!(ws.custom_ides.len(), 2);
        assert_eq!(ws.custom_ides[0].id, "custom-windsurf");
        assert_eq!(ws.custom_ides[1].id, "custom-pycharm");

        assert_eq!(ws.projects.len(), 3);
        // Trailing slash normalized
        assert_eq!(ws.projects[0].path, "C:\\Projects\\My App\\Frontend");
        assert!(ws.projects[0].pinned);
        assert_eq!(ws.projects[1].default_ide.as_deref(), Some("custom-windsurf"));
        // Invalid/deleted IDE override dropped
        assert_eq!(ws.projects[2].default_ide, None);

        assert_eq!(ws.groups.len(), 2);
        // Dangling project ID stripped
        assert_eq!(ws.groups[0].project_ids, vec!["proj-1", "proj-2"]);
        assert_eq!(ws.groups[0].default_ide.as_deref(), Some("webstorm"));
    }

    #[test]
    fn loads_missing_file_as_default_and_rejects_corrupt_json() {
        let temp_dir = std::env::temp_dir().join("openin_workspace_load_test");
        let _ = fs::remove_dir_all(&temp_dir);
        fs::create_dir_all(&temp_dir).expect("should create temp dir");

        let missing_file = temp_dir.join("does_not_exist.json");
        let default_ws = load_workspace(Some(&missing_file)).expect("missing file -> default");
        assert!(default_ws.projects.is_empty());
        assert_eq!(default_ws.default_ide, DEFAULT_GLOBAL_IDE);

        let valid_file = temp_dir.join("workspace.json");
        fs::write(&valid_file, sample_workspace_json()).expect("should write valid json");
        let loaded = load_workspace(Some(&valid_file)).expect("should load valid file");
        assert_eq!(loaded.projects.len(), 3);

        let corrupt_file = temp_dir.join("corrupt.json");
        fs::write(&corrupt_file, "{ not valid json").expect("should write corrupt json");
        assert!(load_workspace(Some(&corrupt_file)).is_err());

        let _ = fs::remove_dir_all(&temp_dir);
    }

    #[test]
    fn resolves_projects_by_id_exact_name_partial_and_flags_ambiguity() {
        let ws = parse_workspace_json(sample_workspace_json()).unwrap();

        assert_eq!(ws.resolve_project("proj-1").unwrap().name, "Folder 1");
        assert_eq!(ws.resolve_project("folder 1").unwrap().id, "proj-1");
        assert_eq!(ws.resolve_project("Payments").unwrap().id, "proj-3");
        assert_eq!(
            ws.resolve_project("C:\\Projects\\My App\\Backend").unwrap().id,
            "proj-2"
        );

        // "Folder" matches both "Folder 1" and "Folder 2"
        match ws.resolve_project("Folder") {
            Err(ResolveError::Ambiguous { candidates, .. }) => {
                assert_eq!(candidates.len(), 2);
            }
            other => panic!("expected Ambiguous error, got {other:?}"),
        }

        assert!(matches!(
            ws.resolve_project("Nonexistent"),
            Err(ResolveError::NotFound(_))
        ));
        assert!(matches!(
            ws.resolve_project("   "),
            Err(ResolveError::EmptyQuery)
        ));
    }

    #[test]
    fn resolves_groups_and_member_projects() {
        let ws = parse_workspace_json(sample_workspace_json()).unwrap();

        let grp = ws.resolve_group("fullstack").expect("partial group match");
        assert_eq!(grp.id, "grp-1");
        assert_eq!(ws.group_projects(grp).len(), 2);

        assert_eq!(ws.resolve_group("grp-2").unwrap().name, "Backend Services");
        assert!(matches!(
            ws.resolve_group("Unknown Group"),
            Err(ResolveError::NotFound(_))
        ));
    }

    #[test]
    fn resolves_ides_aliases_custom_ides_and_jetbrains_disambiguation() {
        let ws = parse_workspace_json(sample_workspace_json()).unwrap();

        assert_eq!(ws.resolve_ide_query("VS Code").unwrap().id, "vscode");
        assert_eq!(ws.resolve_ide_query("code").unwrap().id, "vscode");
        assert_eq!(ws.resolve_ide_query("IntelliJ").unwrap().id, "intellij");
        assert_eq!(ws.resolve_ide_query("idea").unwrap().id, "intellij");
        assert_eq!(ws.resolve_ide_query("WebStorm").unwrap().id, "webstorm");
        assert_eq!(ws.resolve_ide_query("Windsurf").unwrap().id, "custom-windsurf");
        assert_eq!(ws.resolve_ide_query("pycharm").unwrap().id, "custom-pycharm");

        // "JetBrains" matches WebStorm, IntelliJ IDEA, and custom PyCharm -> Ambiguous
        match ws.resolve_ide_query("JetBrains") {
            Err(ResolveError::Ambiguous { candidates, .. }) => {
                let ids: Vec<&str> = candidates.iter().map(|c| c.id.as_str()).collect();
                assert!(ids.contains(&"webstorm"));
                assert!(ids.contains(&"intellij"));
                assert!(ids.contains(&"custom-pycharm"));
            }
            other => panic!("expected Ambiguous JetBrains error, got {other:?}"),
        }
    }

    #[test]
    fn resolves_effective_ide_precedence_for_projects_and_groups() {
        let ws = parse_workspace_json(sample_workspace_json()).unwrap();
        let proj1 = ws.resolve_project("Folder 1").unwrap();
        let proj2 = ws.resolve_project("Folder 2").unwrap();
        let grp1 = ws.resolve_group("Fullstack App").unwrap();
        let grp2 = ws.resolve_group("Backend Services").unwrap();

        // Explicit IDE always wins
        assert_eq!(
            ws.resolve_effective_ide_for_project(proj1, Some("IntelliJ"))
                .unwrap()
                .id,
            "intellij"
        );
        // Project without override uses global default ("cursor")
        assert_eq!(
            ws.resolve_effective_ide_for_project(proj1, None)
                .unwrap()
                .id,
            "cursor"
        );
        // Project with override uses its own IDE ("custom-windsurf")
        assert_eq!(
            ws.resolve_effective_ide_for_project(proj2, None)
                .unwrap()
                .id,
            "custom-windsurf"
        );

        // Group with defaultIde ("webstorm") overrides member's IDE unless explicit_ide given
        assert_eq!(
            ws.resolve_effective_ide_for_group_member(grp1, proj2, None)
                .unwrap()
                .id,
            "webstorm"
        );
        assert_eq!(
            ws.resolve_effective_ide_for_group_member(grp1, proj2, Some("zed"))
                .unwrap()
                .id,
            "zed"
        );
        // Group without defaultIde delegates to each member's own resolved IDE
        assert_eq!(
            ws.resolve_effective_ide_for_group_member(grp2, proj2, None)
                .unwrap()
                .id,
            "custom-windsurf"
        );

        // Fallback to vscode if global defaultIde is missing/empty
        let empty = WorkspaceData::default();
        assert_eq!(empty.default_ide, "vscode");
    }
}
