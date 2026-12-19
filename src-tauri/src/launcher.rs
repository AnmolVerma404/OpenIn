use std::env;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Shell metacharacters forbidden in custom IDE executable commands.
const FORBIDDEN_COMMAND_CHARS: &[char] = &[';', '|', '&', '>', '<', '`', '$', '\n', '\r', '\0'];

/// Built-in IDE launch metadata used by the Rust backend.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct IdeCommandSpec {
    pub id: &'static str,
    pub display_name: &'static str,
    pub cli: &'static str,
    #[allow(dead_code)]
    pub macos_app_name: &'static str,
    /// Optional flag passed before the folder path so each project opens in its own window.
    pub new_window_flag: Option<&'static str>,
}

/// Resolved built-in or user-defined IDE launch configuration.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResolvedIde {
    pub display_name: String,
    pub cli: String,
    #[allow(dead_code)]
    pub macos_app_name: Option<String>,
    pub new_window_flag: Option<&'static str>,
}

const IDE_SPECS: &[IdeCommandSpec] = &[
    IdeCommandSpec {
        id: "vscode",
        display_name: "VS Code",
        cli: "code",
        macos_app_name: "Visual Studio Code",
        new_window_flag: Some("--new-window"),
    },
    IdeCommandSpec {
        id: "cursor",
        display_name: "Cursor",
        cli: "cursor",
        macos_app_name: "Cursor",
        new_window_flag: Some("--new-window"),
    },
    IdeCommandSpec {
        id: "webstorm",
        display_name: "WebStorm",
        cli: "webstorm",
        macos_app_name: "WebStorm",
        new_window_flag: None,
    },
    IdeCommandSpec {
        id: "intellij",
        display_name: "IntelliJ IDEA",
        cli: "idea",
        macos_app_name: "IntelliJ IDEA",
        new_window_flag: None,
    },
    IdeCommandSpec {
        id: "zed",
        display_name: "Zed",
        cli: "zed",
        macos_app_name: "Zed",
        new_window_flag: None,
    },
];

/// Return the allow-listed built-in IDE specifications.
pub fn builtin_ide_specs() -> &'static [IdeCommandSpec] {
    IDE_SPECS
}

/// Look up an allow-listed built-in IDE specification by ID.
pub fn resolve_ide_spec(ide_id: &str) -> Result<IdeCommandSpec, String> {
    IDE_SPECS
        .iter()
        .copied()
        .find(|spec| spec.id == ide_id)
        .ok_or_else(|| format!("Unsupported IDE identifier: '{ide_id}'"))
}

/// Validate a custom IDE command string before resolving or spawning it.
/// Strips matching outer double quotes (e.g. Windows Explorer "Copy as path")
/// and strictly rejects empty strings, stray quotes, and shell metacharacters.
pub fn validate_custom_command(raw_command: &str) -> Result<String, String> {
    let mut trimmed = raw_command.trim();
    if trimmed.len() >= 2 && trimmed.starts_with('"') && trimmed.ends_with('"') {
        trimmed = trimmed[1..trimmed.len() - 1].trim();
    }

    if trimmed.is_empty() {
        return Err("CLI command cannot be empty.".to_string());
    }

    if trimmed.contains('"') || trimmed.contains('\'') {
        return Err("CLI command cannot contain quote characters.".to_string());
    }

    if let Some(bad) = trimmed
        .chars()
        .find(|ch| FORBIDDEN_COMMAND_CHARS.contains(ch))
    {
        return Err(format!(
            "CLI command contains forbidden shell character '{bad}'."
        ));
    }

    Ok(trimmed.to_string())
}

/// Resolve either a built-in IDE ID or a validated custom IDE command.
/// Built-in IDE IDs always resolve to their allow-listed spec and cannot be shadowed.
pub fn resolve_launch_target(
    ide_id: &str,
    custom_command: Option<&str>,
    custom_name: Option<&str>,
    macos_app_name: Option<&str>,
) -> Result<ResolvedIde, String> {
    if let Ok(spec) = resolve_ide_spec(ide_id) {
        return Ok(ResolvedIde {
            display_name: spec.display_name.to_string(),
            cli: spec.cli.to_string(),
            macos_app_name: Some(spec.macos_app_name.to_string()),
            new_window_flag: spec.new_window_flag,
        });
    }

    if let Some(raw_command) = custom_command {
        let cli = validate_custom_command(raw_command)?;
        let display_name = custom_name
            .map(str::trim)
            .filter(|name| !name.is_empty())
            .unwrap_or(&cli)
            .to_string();

        let sanitized_macos_app = match macos_app_name.map(str::trim).filter(|s| !s.is_empty()) {
            Some(app) => Some(validate_custom_command(app)?),
            None => None,
        };

        return Ok(ResolvedIde {
            display_name,
            cli,
            macos_app_name: sanitized_macos_app,
            new_window_flag: None,
        });
    }

    Err(format!("Unsupported IDE identifier: '{ide_id}'"))
}

/// Validate that `project_path` is a non-empty, existing directory on disk.
/// Strips matching outer quotes (e.g., Windows Explorer "Copy as path").
pub fn validate_existing_directory(project_path: &str) -> Result<PathBuf, String> {
    let mut trimmed = project_path.trim();
    if trimmed.len() >= 2
        && ((trimmed.starts_with('"') && trimmed.ends_with('"'))
            || (trimmed.starts_with('\'') && trimmed.ends_with('\'')))
    {
        trimmed = trimmed[1..trimmed.len() - 1].trim();
    }

    if trimmed.is_empty() {
        return Err("Project path cannot be empty.".to_string());
    }

    let path = PathBuf::from(trimmed);
    if !path.exists() {
        return Err(format!("Folder does not exist: {trimmed}"));
    }
    if !path.is_dir() {
        return Err(format!("Path is not a directory: {trimmed}"));
    }

    Ok(path)
}

/// Validate that the requested IDE is supported and the target path is an existing directory.
pub fn validate_launch_request(
    project_path: &str,
    ide_id: &str,
    custom_command: Option<&str>,
    custom_name: Option<&str>,
    macos_app_name: Option<&str>,
) -> Result<(ResolvedIde, PathBuf), String> {
    let resolved_ide = resolve_launch_target(ide_id, custom_command, custom_name, macos_app_name)?;
    let path = validate_existing_directory(project_path)?;
    Ok((resolved_ide, path))
}

/// Resolve an executable either from an explicit file path or by searching `PATH`
/// (including `.cmd`/`.exe`/`.bat` extensions on Windows).
pub fn resolve_executable(cli: &str) -> Option<PathBuf> {
    let direct_path = Path::new(cli);
    let looks_like_path =
        direct_path.is_absolute() || cli.contains('/') || cli.contains('\\');

    if looks_like_path {
        if direct_path.is_file() {
            return Some(direct_path.to_path_buf());
        }

        #[cfg(target_os = "windows")]
        if direct_path.extension().is_none() {
            for ext in ["cmd", "exe", "bat"] {
                let with_ext = PathBuf::from(format!("{cli}.{ext}"));
                if with_ext.is_file() {
                    return Some(with_ext);
                }
            }
        }

        return None;
    }

    let path_var = env::var_os("PATH")?;

    #[cfg(target_os = "windows")]
    let candidates = [
        format!("{cli}.cmd"),
        format!("{cli}.exe"),
        format!("{cli}.bat"),
        cli.to_string(),
    ];

    #[cfg(not(target_os = "windows"))]
    let candidates = [cli.to_string()];

    for dir in env::split_paths(&path_var) {
        for candidate in &candidates {
            let full = dir.join(candidate);
            if full.is_file() {
                return Some(full);
            }
        }
    }

    #[cfg(target_os = "macos")]
    {
        for dir in macos_standard_cli_dirs(env::var_os("HOME").map(PathBuf::from).as_deref()) {
            let full = dir.join(cli);
            if full.is_file() {
                return Some(full);
            }
        }
    }

    None
}

/// Standard macOS CLI directories that GUI apps launched from Finder/Dock do not inherit in `PATH`.
#[cfg(any(target_os = "macos", test))]
fn macos_standard_cli_dirs(home_dir: Option<&Path>) -> Vec<PathBuf> {
    let mut dirs = vec![
        PathBuf::from("/opt/homebrew/bin"),
        PathBuf::from("/usr/local/bin"),
    ];
    if let Some(home) = home_dir {
        dirs.push(home.join(".local").join("bin"));
    }
    dirs
}

/// Candidate CLI paths inside macOS `.app` bundles (e.g. VS Code / Cursor's bundled `code` / `cursor` CLI).
/// Resolving these directly lets OpenIn pass `--new-window` instead of falling back to `open -a`,
/// which macOS LaunchServices otherwise coalesces into a single multi-root window during group launches.
#[cfg(any(target_os = "macos", test))]
fn macos_app_bundle_cli_candidates(
    cli: &str,
    macos_app_name: &str,
    home_dir: Option<&Path>,
) -> Vec<PathBuf> {
    let bundle_name = if macos_app_name.ends_with(".app") {
        macos_app_name.to_string()
    } else {
        format!("{macos_app_name}.app")
    };

    let mut roots = vec![PathBuf::from("/Applications")];
    if let Some(home) = home_dir {
        roots.push(home.join("Applications"));
    }

    let mut candidates = Vec::new();
    for root in roots {
        let app_dir = root.join(&bundle_name).join("Contents");
        candidates.push(app_dir.join("Resources").join("app").join("bin").join(cli));
        candidates.push(app_dir.join("MacOS").join(cli));
    }
    candidates
}

#[cfg(target_os = "macos")]
fn resolve_macos_app_bundle_cli(cli: &str, macos_app_name: Option<&str>) -> Option<PathBuf> {
    let app_name = macos_app_name?;
    let home = env::var_os("HOME").map(PathBuf::from);
    macos_app_bundle_cli_candidates(cli, app_name, home.as_deref())
        .into_iter()
        .find(|candidate| candidate.is_file())
}

/// Build the CLI argument list passed to a resolved editor executable (optional new-window flag + folder path).
fn build_cli_launch_args<'a>(new_window_flag: Option<&'a str>, dir_str: &'a str) -> Vec<&'a str> {
    let mut args = Vec::with_capacity(2);
    if let Some(flag) = new_window_flag {
        args.push(flag);
    }
    args.push(dir_str);
    args
}

/// Validate a CLI command and check whether it exists on `PATH` or as an executable file.
pub fn check_ide_command(command: &str) -> Result<String, String> {
    let validated = validate_custom_command(command)?;
    match resolve_executable(&validated) {
        Some(resolved) => Ok(format!("Found: {}", resolved.display())),
        None => Err(format!(
            "Could not find '{validated}' in your system PATH or as an executable file."
        )),
    }
}

/// Build the raw argument string passed to `cmd.exe /D /S /C`.
/// With `/S`, `cmd.exe` always strips the single outer pair of quotes, leaving:
/// `"<resolved_exe>" [flag] "<dir_path>"` — which works reliably even when both paths contain spaces.
#[cfg(any(target_os = "windows", test))]
fn build_windows_batch_raw_arg(
    resolved_exe: &str,
    new_window_flag: Option<&str>,
    dir_str: &str,
) -> Result<String, String> {
    if resolved_exe.contains('"') || dir_str.contains('"') {
        return Err("Executable or folder path cannot contain quote characters.".to_string());
    }
    match new_window_flag {
        Some(flag) => Ok(format!("\"\"{resolved_exe}\" {flag} \"{dir_str}\"\"")),
        None => Ok(format!("\"\"{resolved_exe}\" \"{dir_str}\"\"")),
    }
}

/// Spawn a command and briefly verify it did not exit immediately with a non-zero status.
/// For short-lived batch wrappers (`capture_stderr = true`), captures stderr so failures
/// surface an actionable error instead of silently reporting success.
fn spawn_and_check_launch(
    mut cmd: Command,
    display_name: &str,
    capture_stderr: bool,
) -> Result<String, String> {
    cmd.stdin(Stdio::null()).stdout(Stdio::null());
    if capture_stderr {
        cmd.stderr(Stdio::piped());
    } else {
        cmd.stderr(Stdio::null());
    }

    let mut child = cmd
        .spawn()
        .map_err(|err| format!("Failed to launch {display_name}: {err}"))?;

    let poll_budget = if capture_stderr {
        Duration::from_millis(400)
    } else {
        Duration::from_millis(150)
    };
    let started = Instant::now();

    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                if status.success() {
                    return Ok(format!("Opened in {display_name}"));
                }

                let mut stderr_text = String::new();
                if let Some(mut stderr) = child.stderr.take() {
                    let _ = stderr.read_to_string(&mut stderr_text);
                }
                let detail = stderr_text.trim();
                let code_desc = status
                    .code()
                    .map(|c| format!("exit code {c}"))
                    .unwrap_or_else(|| "terminated by signal".to_string());

                if detail.is_empty() {
                    return Err(format!("Failed to launch {display_name} ({code_desc})."));
                }
                return Err(format!(
                    "Failed to launch {display_name} ({code_desc}): {detail}"
                ));
            }
            Ok(None) => {
                if started.elapsed() >= poll_budget {
                    // Process is still running cleanly (e.g., direct GUI process).
                    return Ok(format!("Opened in {display_name}"));
                }
                thread::sleep(Duration::from_millis(25));
            }
            Err(err) => {
                return Err(format!(
                    "Failed to verify {display_name} launch status: {err}"
                ));
            }
        }
    }
}

/// Spawn the resolved IDE as a detached OS process pointing at `project_path`.
pub fn launch_in_ide(
    project_path: &str,
    ide_id: &str,
    custom_command: Option<&str>,
    custom_name: Option<&str>,
    macos_app_name: Option<&str>,
) -> Result<String, String> {
    let (spec, dir_path) =
        validate_launch_request(project_path, ide_id, custom_command, custom_name, macos_app_name)?;
    let dir_str = dir_path.to_string_lossy().to_string();

    #[cfg(target_os = "windows")]
    {
        let resolved = resolve_executable(&spec.cli).ok_or_else(|| {
            format!(
                "Could not find '{}' in your system PATH. Make sure {} CLI is installed.",
                spec.cli, spec.display_name
            )
        })?;

        let is_batch = resolved
            .extension()
            .and_then(|ext| ext.to_str())
            .map(|ext| ext.eq_ignore_ascii_case("cmd") || ext.eq_ignore_ascii_case("bat"))
            .unwrap_or(false);

        let mut cmd = if is_batch {
            let raw_arg = build_windows_batch_raw_arg(
                &resolved.to_string_lossy(),
                spec.new_window_flag,
                &dir_str,
            )?;
            let mut c = Command::new("cmd");
            c.args(["/D", "/S", "/C"]).raw_arg(raw_arg);
            c
        } else {
            let mut c = Command::new(&resolved);
            c.args(build_cli_launch_args(spec.new_window_flag, &dir_str));
            c
        };

        cmd.creation_flags(CREATE_NO_WINDOW);
        spawn_and_check_launch(cmd, &spec.display_name, is_batch)
    }

    #[cfg(target_os = "macos")]
    {
        let resolved_cli = resolve_executable(&spec.cli)
            .or_else(|| resolve_macos_app_bundle_cli(&spec.cli, spec.macos_app_name.as_deref()));

        let cmd = if let Some(resolved) = resolved_cli {
            let mut c = Command::new(resolved);
            c.args(build_cli_launch_args(spec.new_window_flag, &dir_str));
            c
        } else if let Some(app_name) = spec.macos_app_name.as_deref() {
            let mut c = Command::new("open");
            c.args(["-a", app_name, &dir_str]);
            c
        } else {
            return Err(format!(
                "Could not find '{}' in your system PATH. Make sure {} CLI is installed.",
                spec.cli, spec.display_name
            ));
        };

        spawn_and_check_launch(cmd, &spec.display_name, false)
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        let resolved = resolve_executable(&spec.cli).ok_or_else(|| {
            format!(
                "Could not find '{}' in your system PATH. Make sure {} CLI is installed.",
                spec.cli, spec.display_name
            )
        })?;

        let mut cmd = Command::new(resolved);
        cmd.args(build_cli_launch_args(spec.new_window_flag, &dir_str));
        spawn_and_check_launch(cmd, &spec.display_name, false)
    }
}

/// Open a validated existing directory in the native OS file manager
/// (Windows File Explorer, macOS Finder, or Linux xdg-open).
pub fn open_in_file_manager(project_path: &str) -> Result<String, String> {
    let dir_path = validate_existing_directory(project_path)?;
    let dir_str = dir_path.to_string_lossy().to_string();

    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .arg(&dir_str)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|err| format!("Failed to open File Explorer: {err}"))?;

        Ok("Opened in File Explorer".to_string())
    }

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(&dir_str)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|err| format!("Failed to reveal in Finder: {err}"))?;

        Ok("Revealed in Finder".to_string())
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        Command::new("xdg-open")
            .arg(&dir_str)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|err| format!("Failed to open File Manager: {err}"))?;

        Ok("Opened in File Manager".to_string())
    }
}

/// Filter a list of dropped filesystem paths, returning only existing directories.
pub fn filter_existing_directories(paths: Vec<String>) -> Vec<String> {
    paths
        .into_iter()
        .filter(|raw| {
            let trimmed = raw.trim();
            !trimmed.is_empty() && Path::new(trimmed).is_dir()
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::{
        build_cli_launch_args, build_windows_batch_raw_arg, check_ide_command,
        filter_existing_directories, macos_app_bundle_cli_candidates, macos_standard_cli_dirs,
        resolve_ide_spec, resolve_launch_target, validate_custom_command,
        validate_existing_directory, validate_launch_request,
    };
    use std::fs;
    use std::path::{Path, PathBuf};

    #[test]
    fn resolves_known_ides_and_rejects_unknown_ones() {
        assert_eq!(resolve_ide_spec("vscode").unwrap().cli, "code");
        assert_eq!(resolve_ide_spec("cursor").unwrap().cli, "cursor");
        assert_eq!(resolve_ide_spec("webstorm").unwrap().cli, "webstorm");
        assert_eq!(resolve_ide_spec("intellij").unwrap().cli, "idea");
        assert_eq!(resolve_ide_spec("zed").unwrap().cli, "zed");
        assert!(resolve_ide_spec("rm -rf /").is_err());
    }

    #[test]
    fn validates_custom_commands_and_rejects_shell_metacharacters() {
        assert_eq!(validate_custom_command("  windsurf  ").unwrap(), "windsurf");
        assert_eq!(validate_custom_command("subl").unwrap(), "subl");
        assert_eq!(
            validate_custom_command("C:\\Program Files\\Sublime Text\\subl.exe").unwrap(),
            "C:\\Program Files\\Sublime Text\\subl.exe"
        );
        assert_eq!(
            validate_custom_command("\"C:\\Program Files\\Sublime Text\\subl.exe\"").unwrap(),
            "C:\\Program Files\\Sublime Text\\subl.exe"
        );

        assert!(validate_custom_command("").is_err());
        assert!(validate_custom_command("   ").is_err());
        assert!(validate_custom_command("\"\"").is_err());
        assert!(validate_custom_command("code\"whoami").is_err());
        assert!(validate_custom_command("code; rm -rf /").is_err());
        assert!(validate_custom_command("code | calc").is_err());
        assert!(validate_custom_command("code && whoami").is_err());
        assert!(validate_custom_command("code > out.txt").is_err());
        assert!(validate_custom_command("code < in.txt").is_err());
        assert!(validate_custom_command("`whoami`").is_err());
        assert!(validate_custom_command("$(whoami)").is_err());
        assert!(validate_custom_command("code\nwhoami").is_err());
    }

    #[test]
    fn resolves_custom_ide_launch_target() {
        let resolved = resolve_launch_target(
            "custom-windsurf",
            Some("windsurf"),
            Some("Windsurf"),
            Some("Windsurf"),
        )
        .expect("should resolve custom IDE");

        assert_eq!(resolved.display_name, "Windsurf");
        assert_eq!(resolved.cli, "windsurf");
        assert_eq!(resolved.macos_app_name.as_deref(), Some("Windsurf"));

        // Built-in IDE IDs cannot be shadowed by custom_command
        let builtin = resolve_launch_target("vscode", Some("evil"), Some("Evil"), None)
            .expect("built-in IDE should always resolve to allow-listed spec");
        assert_eq!(builtin.cli, "code");
        assert_eq!(builtin.display_name, "VS Code");

        // Rejects unknown IDE when no custom command is provided
        assert!(resolve_launch_target("custom-missing", None, None, None).is_err());
        // Rejects malicious custom command
        assert!(
            resolve_launch_target("custom-bad", Some("windsurf; rm -rf /"), Some("Bad"), None)
                .is_err()
        );
    }

    #[test]
    fn checks_explicit_executable_file_and_rejects_missing_or_unsafe_commands() {
        let temp_dir = std::env::temp_dir().join("openin_check_cmd_test");
        let _ = fs::create_dir_all(&temp_dir);

        let fake_bin = temp_dir.join("fake-editor.exe");
        fs::write(&fake_bin, "binary").expect("should create temp file");

        let ok = check_ide_command(&fake_bin.to_string_lossy());
        assert!(ok.is_ok());
        assert!(ok.unwrap().contains("Found:"));

        assert!(check_ide_command("definitely_not_a_real_openin_editor_cli_9999").is_err());
        assert!(check_ide_command("subl && whoami").is_err());

        let _ = fs::remove_file(&fake_bin);
        let _ = fs::remove_dir(&temp_dir);
    }

    #[test]
    fn validates_directory_and_rejects_files_or_missing_paths() {
        let temp_dir = std::env::temp_dir().join("openin_launch_validate_test");
        let _ = fs::create_dir_all(&temp_dir);

        let file_path = temp_dir.join("note.txt");
        fs::write(&file_path, "test").expect("should create temp file");
        let missing_path = temp_dir.join("missing_folder");

        assert!(
            validate_launch_request(&temp_dir.to_string_lossy(), "vscode", None, None, None)
                .is_ok()
        );
        assert!(
            validate_launch_request(
                &temp_dir.to_string_lossy(),
                "custom-subl",
                Some("subl"),
                Some("Sublime Text"),
                None
            )
            .is_ok()
        );
        assert!(
            validate_launch_request(&file_path.to_string_lossy(), "vscode", None, None, None)
                .is_err()
        );
        assert!(
            validate_launch_request(&missing_path.to_string_lossy(), "vscode", None, None, None)
                .is_err()
        );
        assert!(validate_launch_request("   ", "vscode", None, None, None).is_err());

        let _ = fs::remove_file(&file_path);
        let _ = fs::remove_dir(&temp_dir);
    }

    #[test]
    fn keeps_only_existing_directories() {
        let temp_dir = std::env::temp_dir().join("openin_filter_dir_test");
        let _ = fs::create_dir_all(&temp_dir);

        let file_path = temp_dir.join("sample.txt");
        fs::write(&file_path, "hello").expect("should create temp file");
        let missing_path = temp_dir.join("does_not_exist");

        let result = filter_existing_directories(vec![
            temp_dir.to_string_lossy().to_string(),
            file_path.to_string_lossy().to_string(),
            missing_path.to_string_lossy().to_string(),
            "   ".to_string(),
        ]);

        assert_eq!(result, vec![temp_dir.to_string_lossy().to_string()]);

        let _ = fs::remove_file(&file_path);
        let _ = fs::remove_dir(&temp_dir);
    }

    #[test]
    fn validates_existing_directory_for_file_manager() {
        let temp_dir = std::env::temp_dir().join("openin_file_manager_validate_test");
        let _ = fs::create_dir_all(&temp_dir);
        let file_path = temp_dir.join("readme.txt");
        fs::write(&file_path, "hello").expect("should create temp file");
        let missing_path = temp_dir.join("missing");

        assert!(validate_existing_directory(&temp_dir.to_string_lossy()).is_ok());
        assert!(validate_existing_directory(&format!("\"{}\"", temp_dir.to_string_lossy())).is_ok());
        assert!(validate_existing_directory(&file_path.to_string_lossy()).is_err());
        assert!(validate_existing_directory(&missing_path.to_string_lossy()).is_err());
        assert!(validate_existing_directory("   ").is_err());

        let _ = fs::remove_file(&file_path);
        let _ = fs::remove_dir(&temp_dir);
    }

    #[test]
    fn builds_safe_windows_batch_command_line_with_spaces() {
        let raw = build_windows_batch_raw_arg(
            "C:\\Users\\Dev\\Microsoft VS Code\\bin\\code.cmd",
            None,
            "C:\\Projects\\My App\\Frontend",
        )
        .expect("should format valid paths with spaces");
        assert_eq!(
            raw,
            "\"\"C:\\Users\\Dev\\Microsoft VS Code\\bin\\code.cmd\" \"C:\\Projects\\My App\\Frontend\"\""
        );

        let with_flag = build_windows_batch_raw_arg(
            "C:\\Users\\Dev\\Microsoft VS Code\\bin\\code.cmd",
            Some("--new-window"),
            "C:\\Projects\\My App\\Frontend",
        )
        .expect("should format valid paths with spaces and new-window flag");
        assert_eq!(
            with_flag,
            "\"\"C:\\Users\\Dev\\Microsoft VS Code\\bin\\code.cmd\" --new-window \"C:\\Projects\\My App\\Frontend\"\""
        );

        assert!(build_windows_batch_raw_arg("code.cmd", None, "C:\\Bad\"Path").is_err());
    }

    #[test]
    fn builds_cli_launch_args_and_macos_bundle_cli_candidates() {
        assert_eq!(
            build_cli_launch_args(Some("--new-window"), "/Users/dev/frontend"),
            vec!["--new-window", "/Users/dev/frontend"]
        );
        assert_eq!(
            build_cli_launch_args(None, "/Users/dev/frontend"),
            vec!["/Users/dev/frontend"]
        );

        assert_eq!(
            resolve_ide_spec("vscode").unwrap().new_window_flag,
            Some("--new-window")
        );
        assert_eq!(
            resolve_ide_spec("cursor").unwrap().new_window_flag,
            Some("--new-window")
        );
        assert_eq!(resolve_ide_spec("webstorm").unwrap().new_window_flag, None);

        let home = Path::new("/Users/dev");
        let std_dirs = macos_standard_cli_dirs(Some(home));
        assert_eq!(
            std_dirs,
            vec![
                PathBuf::from("/opt/homebrew/bin"),
                PathBuf::from("/usr/local/bin"),
                PathBuf::from("/Users/dev/.local/bin"),
            ]
        );

        let candidates = macos_app_bundle_cli_candidates("code", "Visual Studio Code", Some(home));
        assert!(candidates.contains(&PathBuf::from(
            "/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code"
        )));
        assert!(candidates.contains(&PathBuf::from(
            "/Users/dev/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code"
        )));
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn launches_windows_batch_script_with_spaces_and_surfaces_failures() {
        use super::launch_in_ide;

        let root = std::env::temp_dir().join("openin space launch test");
        let bin_dir = root.join("Microsoft Mock Code");
        let target_dir = root.join("My App").join("Frontend");
        let marker_file = root.join("launched_path.txt");

        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&bin_dir).expect("should create bin dir with spaces");
        fs::create_dir_all(&target_dir).expect("should create target dir with spaces");

        let ok_cmd = bin_dir.join("mock code.cmd");
        fs::write(
            &ok_cmd,
            format!("@echo off\r\necho %~1>\"{}\"\r\nexit /b 0\r\n", marker_file.display()),
        )
        .expect("should write mock success cmd");

        let ok_res = launch_in_ide(
            &target_dir.to_string_lossy(),
            "custom-mock",
            Some(&ok_cmd.to_string_lossy()),
            Some("Mock VS Code"),
            None,
        );
        assert_eq!(ok_res.expect("should launch with spaces"), "Opened in Mock VS Code");

        let written = fs::read_to_string(&marker_file).expect("marker file should exist");
        assert_eq!(written.trim(), target_dir.to_string_lossy());

        let fail_cmd = bin_dir.join("fail code.cmd");
        fs::write(&fail_cmd, "@echo off\r\necho Simulated CLI failure 1>&2\r\nexit /b 1\r\n")
            .expect("should write mock failing cmd");

        let err_res = launch_in_ide(
            &target_dir.to_string_lossy(),
            "custom-fail",
            Some(&fail_cmd.to_string_lossy()),
            Some("Fail IDE"),
            None,
        );
        let err_msg = err_res.expect_err("failing launcher should return Err");
        assert!(err_msg.contains("exit code 1"));
        assert!(err_msg.contains("Simulated CLI failure"));

        let _ = fs::remove_dir_all(&root);
    }
}
