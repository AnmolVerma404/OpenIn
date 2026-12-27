mod backup;
pub mod git;
pub mod launcher;
pub mod mcp;
pub mod workspace;

/// Filters a list of dropped filesystem paths, keeping only existing directories.
#[tauri::command]
fn filter_directory_paths(paths: Vec<String>) -> Vec<String> {
    launcher::filter_existing_directories(paths)
}

/// Validates that a user-entered folder path exists and is a directory on disk.
#[tauri::command]
async fn validate_directory_path(path: String) -> Result<String, String> {
    launcher::validate_existing_directory(&path).map(|p| p.to_string_lossy().to_string())
}

/// Launches the specified project folder in the requested built-in or custom IDE.
#[tauri::command]
async fn open_in_ide(
    path: String,
    ide_id: String,
    custom_command: Option<String>,
    custom_name: Option<String>,
    macos_app_name: Option<String>,
) -> Result<String, String> {
    launcher::launch_in_ide(
        &path,
        &ide_id,
        custom_command.as_deref(),
        custom_name.as_deref(),
        macos_app_name.as_deref(),
    )
}

/// Validates a custom IDE CLI command and checks whether it is available on PATH or as a file.
#[tauri::command]
async fn check_ide_command(command: String) -> Result<String, String> {
    launcher::check_ide_command(&command)
}

/// Opens a validated project directory in the native OS file manager.
#[tauri::command]
async fn open_in_file_manager(path: String) -> Result<String, String> {
    launcher::open_in_file_manager(&path)
}

/// Writes a validated JSON workspace backup to the user-selected `.json` file.
#[tauri::command]
async fn export_workspace_file(path: String, contents: String) -> Result<(), String> {
    backup::write_backup_file(&path, &contents)
}

/// Reads a user-selected `.json` workspace backup file.
#[tauri::command]
async fn import_workspace_file(path: String) -> Result<String, String> {
    backup::read_backup_file(&path)
}

/// Returns the auto-detected MCP stdio server configuration for the installed OpenIn executable.
#[tauri::command]
fn get_mcp_server_config() -> Result<mcp::McpServerConfig, String> {
    mcp::current_mcp_server_config()
}

/// Detects normalized Git remote repository URLs strictly for the given folder path.
#[tauri::command]
async fn detect_git_remotes(path: String) -> Result<Vec<git::DetectedGitRemote>, String> {
    git::detect_git_remotes(&path)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            filter_directory_paths,
            validate_directory_path,
            open_in_ide,
            check_ide_command,
            open_in_file_manager,
            export_workspace_file,
            import_workspace_file,
            get_mcp_server_config,
            detect_git_remotes
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
