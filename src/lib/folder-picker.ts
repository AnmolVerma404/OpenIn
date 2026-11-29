import { isTauri } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { normalizeProjectPath } from "@/constants/ides";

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
