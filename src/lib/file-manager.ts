import { invoke, isTauri } from "@tauri-apps/api/core";
import { detectUserOs, type SupportedOs } from "@/lib/ide-discovery";

export interface FileManagerResult {
  /** "opened" when executed via Tauri Rust backend; "preview" in browser dev mode. */
  mode: "opened" | "preview";
  /** Human-readable confirmation message for the UI. */
  message: string;
}

/**
 * Return the OS-appropriate label for revealing a folder in the native file manager.
 */
export function getFileManagerActionLabel(
  os: SupportedOs = detectUserOs(),
): string {
  switch (os) {
    case "Windows":
      return "Open in File Explorer";
    case "macOS":
      return "Reveal in Finder";
    default:
      return "Open in File Manager";
  }
}

/**
 * Open a project folder in Windows File Explorer, macOS Finder, or Linux File Manager
 * via Tauri's `open_in_file_manager` Rust command (with safe preview fallback in browser).
 */
export async function openFolderInFileManager(
  folderPath: string,
): Promise<FileManagerResult> {
  const label = getFileManagerActionLabel();

  if (!isTauri()) {
    return {
      mode: "preview",
      message: `Preview mode: "${label}" for ${folderPath} runs inside the Tauri desktop app.`,
    };
  }

  try {
    const message = await invoke<string>("open_in_file_manager", {
      path: folderPath,
    });
    return { mode: "opened", message };
  } catch (error) {
    const detail =
      typeof error === "string"
        ? error
        : error instanceof Error
          ? error.message
          : `Failed to ${label.toLowerCase()}.`;
    throw new Error(detail);
  }
}
