mod launcher;

/// Filters a list of dropped filesystem paths, keeping only existing directories.
#[tauri::command]
fn filter_directory_paths(paths: Vec<String>) -> Vec<String> {
    launcher::filter_existing_directories(paths)
}

/// Launches the specified project folder in the requested supported IDE.
#[tauri::command]
async fn open_in_ide(path: String, ide_id: String) -> Result<String, String> {
    launcher::launch_in_ide(&path, &ide_id)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_store::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            filter_directory_paths,
            open_in_ide
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
