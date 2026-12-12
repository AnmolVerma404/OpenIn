import { invoke, isTauri } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { normalizeProjectPath } from "@/constants/ides";

/**
 * Trim whitespace, strip matching outer double/single quotes (e.g. Windows Explorer
 * "Copy as path"), and normalize trailing path separators.
 */
export function cleanFolderPathInput(rawPath: string): string {
  let trimmed = rawPath.trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }
  return normalizeProjectPath(trimmed);
}

/**
 * Clean and validate a user-entered folder path.
 * Inside Tauri, verifies via Rust `validate_directory_path` that the path exists
 * and is a directory on disk. In browser preview mode, returns the cleaned path.
 */
export async function validateProjectFolderPath(
  rawPath: string,
): Promise<string> {
  const cleaned = cleanFolderPathInput(rawPath);
  if (!cleaned) {
    throw new Error("Please enter a folder path.");
  }

  if (!isTauri()) {
    return cleaned;
  }

  try {
    const validated = await invoke<string>("validate_directory_path", {
      path: cleaned,
    });
    return normalizeProjectPath(validated);
  } catch (error) {
    const detail =
      typeof error === "string"
        ? error
        : error instanceof Error
          ? error.message
          : `Could not validate folder path: ${cleaned}`;
    throw new Error(detail);
  }
}

/**
 * Opens the native OS folder selection dialog (directory-only, multi-select)
 * when running inside Tauri, returning normalized selected folder paths.
 * Returns an empty array if the user cancels or when running outside Tauri.
 */
export async function pickProjectFolders(): Promise<string[]> {
  if (!isTauri()) {
    return [];
  }

  const selection = await open({
    title: "Select Project Folder",
    directory: true,
    multiple: true,
  });

  if (!selection) {
    return [];
  }

  const rawPaths = Array.isArray(selection) ? selection : [selection];
  return rawPaths
    .map((entry) => normalizeProjectPath(entry))
    .filter((entry) => entry.length > 0);
}
