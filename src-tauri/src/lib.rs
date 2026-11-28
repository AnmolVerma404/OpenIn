use std::path::Path;

/// Filters a list of dropped filesystem paths, keeping only existing directories.
#[tauri::command]
fn filter_directory_paths(paths: Vec<String>) -> Vec<String> {
    paths
        .into_iter()
        .filter(|raw| {
            let trimmed = raw.trim();
            !trimmed.is_empty() && Path::new(trimmed).is_dir()
        })
        .collect()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![filter_directory_paths])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::filter_directory_paths;
    use std::fs;

    #[test]
    fn keeps_only_existing_directories() {
        let temp_dir = std::env::temp_dir().join("openin_filter_dir_test");
        let _ = fs::create_dir_all(&temp_dir);

        let file_path = temp_dir.join("sample.txt");
        fs::write(&file_path, "hello").expect("should create temp file");

        let missing_path = temp_dir.join("does_not_exist");

        let result = filter_directory_paths(vec![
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
