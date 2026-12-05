use std::fs;
use std::path::PathBuf;

/// Maximum backup file size (5 MiB) to guard against accidentally loading huge non-backup files.
const MAX_BACKUP_BYTES: u64 = 5 * 1024 * 1024;

/// Validate that a backup file path is non-empty and targets a `.json` file.
pub fn validate_json_path(raw_path: &str) -> Result<PathBuf, String> {
    let trimmed = raw_path.trim();
    if trimmed.is_empty() {
        return Err("Backup file path cannot be empty.".to_string());
    }

    let path = PathBuf::from(trimmed);
    let is_json = path
        .extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| ext.eq_ignore_ascii_case("json"))
        .unwrap_or(false);

    if !is_json {
        return Err("Backup file must have a .json extension.".to_string());
    }

    Ok(path)
}

/// Write validated JSON workspace backup contents to a `.json` file chosen by the user.
pub fn write_backup_file(raw_path: &str, contents: &str) -> Result<(), String> {
    let path = validate_json_path(raw_path)?;

    if contents.len() as u64 > MAX_BACKUP_BYTES {
        return Err("Backup payload exceeds the 5 MB safety limit.".to_string());
    }

    serde_json::from_str::<serde_json::Value>(contents)
        .map_err(|err| format!("Backup contents must be valid JSON: {err}"))?;

    fs::write(&path, contents).map_err(|err| format!("Failed to write backup file: {err}"))
}

/// Read a `.json` workspace backup file chosen by the user, enforcing size and file-type checks.
pub fn read_backup_file(raw_path: &str) -> Result<String, String> {
    let path = validate_json_path(raw_path)?;

    if !path.exists() {
        return Err(format!("Backup file does not exist: {}", path.display()));
    }
    if !path.is_file() {
        return Err(format!("Path is not a file: {}", path.display()));
    }

    let metadata =
        fs::metadata(&path).map_err(|err| format!("Failed to inspect backup file: {err}"))?;
    if metadata.len() > MAX_BACKUP_BYTES {
        return Err("Backup file is too large (maximum supported size is 5 MB).".to_string());
    }

    fs::read_to_string(&path).map_err(|err| format!("Failed to read backup file: {err}"))
}

#[cfg(test)]
mod tests {
    use super::{read_backup_file, validate_json_path, write_backup_file};
    use std::fs;

    #[test]
    fn validates_json_extension_and_rejects_other_paths() {
        assert!(validate_json_path("openin-backup-2026-12-05.json").is_ok());
        assert!(validate_json_path("C:\\Backups\\WORKSPACE.JSON").is_ok());
        assert!(validate_json_path("").is_err());
        assert!(validate_json_path("   ").is_err());
        assert!(validate_json_path("notes.txt").is_err());
        assert!(validate_json_path("backup").is_err());
    }

    #[test]
    fn writes_and_reads_valid_json_backup_file() {
        let temp_dir = std::env::temp_dir().join("openin_backup_io_test");
        let _ = fs::create_dir_all(&temp_dir);
        let file_path = temp_dir.join("openin-backup.json");
        let path_str = file_path.to_string_lossy().to_string();

        let payload = r#"{"schemaVersion":1,"defaultIde":"vscode","customIdes":[],"projects":[]}"#;
        write_backup_file(&path_str, payload).expect("should write valid json backup");

        let read_back = read_backup_file(&path_str).expect("should read json backup");
        assert_eq!(read_back, payload);

        let _ = fs::remove_file(&file_path);
        let _ = fs::remove_dir(&temp_dir);
    }

    #[test]
    fn rejects_invalid_json_on_write_and_missing_or_non_file_on_read() {
        let temp_dir = std::env::temp_dir().join("openin_backup_invalid_test");
        let _ = fs::create_dir_all(&temp_dir);
        let file_path = temp_dir.join("broken.json");
        let missing_path = temp_dir.join("does-not-exist.json");

        assert!(write_backup_file(&file_path.to_string_lossy(), "{not valid json").is_err());
        assert!(read_backup_file(&missing_path.to_string_lossy()).is_err());

        let _ = fs::remove_dir(&temp_dir);
    }
}
