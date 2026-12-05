import { invoke, isTauri } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import { getDefaultBackupFilename } from "@/lib/workspace-backup";

export interface LoadedBackupFile {
  fileName: string;
  content: string;
}

function formatErrorDetail(error: unknown, fallback: string): string {
  if (typeof error === "string") {
    return error;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return fallback;
}

function extractFileName(filePath: string): string {
  const segments = filePath.split(/[\\/]/).filter(Boolean);
  return segments[segments.length - 1] ?? filePath;
}

/**
 * Save a JSON backup string to a user-selected file via native OS Save dialog in Tauri,
 * or trigger a browser download when running in web preview mode.
 * Returns the saved path/filename, or `null` if the user cancelled.
 */
export async function exportWorkspaceToFile(
  jsonContent: string,
  suggestedFilename: string = getDefaultBackupFilename(),
): Promise<string | null> {
  if (isTauri()) {
    const selectedPath = await save({
      title: "Export OpenIn Workspace Backup",
      defaultPath: suggestedFilename,
      filters: [{ name: "OpenIn Backup (JSON)", extensions: ["json"] }],
    });

    if (!selectedPath) {
      return null;
    }

    try {
      await invoke("export_workspace_file", {
        path: selectedPath,
        contents: jsonContent,
      });
      return selectedPath;
    } catch (error) {
      throw new Error(
        formatErrorDetail(error, "Failed to export workspace backup."),
      );
    }
  }

  if (typeof document === "undefined" || typeof URL === "undefined") {
    return null;
  }

  const blob = new Blob([jsonContent], { type: "application/json" });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = suggestedFilename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);

  return suggestedFilename;
}

/**
 * Prompt the user to select a `.json` workspace backup file via native OS Open dialog in Tauri,
 * or a browser file picker in web preview mode.
 * Returns `{ fileName, content }`, or `null` if the user cancelled.
 */
export async function importWorkspaceFromFile(): Promise<LoadedBackupFile | null> {
  if (isTauri()) {
    const selected = await open({
      title: "Import OpenIn Workspace Backup",
      multiple: false,
      directory: false,
      filters: [{ name: "OpenIn Backup (JSON)", extensions: ["json"] }],
    });

    const selectedPath = Array.isArray(selected) ? selected[0] : selected;
    if (!selectedPath) {
      return null;
    }

    try {
      const content = await invoke<string>("import_workspace_file", {
        path: selectedPath,
      });
      return {
        fileName: extractFileName(selectedPath),
        content,
      };
    } catch (error) {
      throw new Error(
        formatErrorDetail(error, "Failed to read workspace backup file."),
      );
    }
  }

  if (typeof document === "undefined") {
    return null;
  }

  return new Promise<LoadedBackupFile | null>((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";

    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      file
        .text()
        .then((content) => resolve({ fileName: file.name, content }))
        .catch(() => reject(new Error("Failed to read the selected file.")));
    });

    input.addEventListener("cancel", () => resolve(null));
    input.click();
  });
}
