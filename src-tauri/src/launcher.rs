use std::env;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Supported IDE launch metadata used by the Rust backend.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct IdeCommandSpec {
    pub id: &'static str,
    pub display_name: &'static str,
    pub cli: &'static str,
    #[allow(dead_code)]
    pub macos_app_name: &'static str,
}

const IDE_SPECS: &[IdeCommandSpec] = &[
    IdeCommandSpec {
        id: "vscode",
        display_name: "VS Code",
        cli: "code",
        macos_app_name: "Visual Studio Code",
    },
    IdeCommandSpec {
        id: "cursor",
        display_name: "Cursor",
        cli: "cursor",
        macos_app_name: "Cursor",
    },
    IdeCommandSpec {
        id: "webstorm",
        display_name: "WebStorm",
        cli: "webstorm",
        macos_app_name: "WebStorm",
    },
    IdeCommandSpec {
        id: "intellij",
        display_name: "IntelliJ IDEA",
        cli: "idea",
        macos_app_name: "IntelliJ IDEA",
    },
    IdeCommandSpec {
        id: "zed",
        display_name: "Zed",
        cli: "zed",
        macos_app_name: "Zed",
    },
];

/// Look up an allow-listed IDE specification by ID.
/// Rejects arbitrary command names so the frontend cannot spawn unintended binaries.
pub fn resolve_ide_spec(ide_id: &str) -> Result<IdeCommandSpec, String> {
    IDE_SPECS
        .iter()
        .copied()
        .find(|spec| spec.id == ide_id)
        .ok_or_else(|| format!("Unsupported IDE identifier: '{ide_id}'"))
}

/// Validate that the requested IDE is supported and the target path is an existing directory.
pub fn validate_launch_request(
    project_path: &str,
    ide_id: &str,
) -> Result<(IdeCommandSpec, PathBuf), String> {
    let spec = resolve_ide_spec(ide_id)?;
    let trimmed = project_path.trim();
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

    Ok((spec, path))
}

/// Search `PATH` for an executable matching `cli` (including `.cmd`/`.exe`/`.bat` on Windows).
fn find_executable_in_path(cli: &str) -> Option<PathBuf> {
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

    None
}

/// Spawn the resolved IDE as a detached OS process pointing at `project_path`.
pub fn launch_in_ide(project_path: &str, ide_id: &str) -> Result<String, String> {
    let (spec, dir_path) = validate_launch_request(project_path, ide_id)?;
    let dir_str = dir_path.to_string_lossy().to_string();

    #[cfg(target_os = "windows")]
    {
        let resolved = find_executable_in_path(spec.cli).ok_or_else(|| {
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
            let mut c = Command::new("cmd");
            c.args(["/C", &resolved.to_string_lossy(), &dir_str]);
            c
        } else {
            let mut c = Command::new(&resolved);
            c.arg(&dir_str);
            c
        };

        cmd.stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|err| format!("Failed to launch {}: {err}", spec.display_name))?;

        Ok(format!("Opened in {}", spec.display_name))
    }

    #[cfg(target_os = "macos")]
    {
        if let Some(resolved) = find_executable_in_path(spec.cli) {
            Command::new(resolved)
                .arg(&dir_str)
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
                .map_err(|err| format!("Failed to launch {}: {err}", spec.display_name))?;
        } else {
            Command::new("open")
                .args(["-a", spec.macos_app_name, &dir_str])
                .stdin(Stdio::null())
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .spawn()
                .map_err(|err| format!("Failed to launch {}: {err}", spec.display_name))?;
        }

        Ok(format!("Opened in {}", spec.display_name))
    }

    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        let resolved = find_executable_in_path(spec.cli).ok_or_else(|| {
            format!(
                "Could not find '{}' in your system PATH. Make sure {} CLI is installed.",
                spec.cli, spec.display_name
            )
        })?;

        Command::new(resolved)
            .arg(&dir_str)
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|err| format!("Failed to launch {}: {err}", spec.display_name))?;

        Ok(format!("Opened in {}", spec.display_name))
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
    use super::{filter_existing_directories, resolve_ide_spec, validate_launch_request};
    use std::fs;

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
    fn validates_directory_and_rejects_files_or_missing_paths() {
        let temp_dir = std::env::temp_dir().join("openin_launch_validate_test");
        let _ = fs::create_dir_all(&temp_dir);

        let file_path = temp_dir.join("note.txt");
        fs::write(&file_path, "test").expect("should create temp file");
        let missing_path = temp_dir.join("missing_folder");

        assert!(validate_launch_request(&temp_dir.to_string_lossy(), "vscode").is_ok());
        assert!(validate_launch_request(&file_path.to_string_lossy(), "vscode").is_err());
        assert!(validate_launch_request(&missing_path.to_string_lossy(), "vscode").is_err());
        assert!(validate_launch_request("   ", "vscode").is_err());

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
}
