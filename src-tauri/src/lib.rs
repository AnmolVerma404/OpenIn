mod launcher;

/// Filters a list of dropped filesystem paths, keeping only existing directories.
#[tauri::command]
fn filter_directory_paths(paths: Vec<String>) -> Vec<String> {
    launcher::filter_existing_directories(paths)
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            filter_directory_paths,
            open_in_ide,
            check_ide_command
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
