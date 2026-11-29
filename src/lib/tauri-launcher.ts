import { invoke, isTauri } from "@tauri-apps/api/core";
import { getIdeById } from "@/constants/ides";
import type { IdeId } from "@/types/project";

export interface LaunchResult {
  /** "launched" when executed via the Tauri Rust backend; "preview" in browser dev mode. */
  mode: "launched" | "preview";
  /** Human-readable feedback message for the UI. */
  message: string;
}

/**
 * Launch a project folder in the requested IDE via Tauri's `open_in_ide` Rust command.
 * Falls back to a non-destructive preview message when running outside the Tauri desktop runtime.
 */
export async function openProjectInIde(
  projectPath: string,
  ideId: IdeId,
): Promise<LaunchResult> {
  const ide = getIdeById(ideId);

  if (!isTauri()) {
    return {
      mode: "preview",
      message: `Preview mode: "${ide.command} ${projectPath}" runs inside the Tauri desktop app.`,
    };
  }

  try {
    const message = await invoke<string>("open_in_ide", {
      path: projectPath,
      ideId,
    });
    return { mode: "launched", message };
  } catch (error) {
    const detail =
      typeof error === "string"
        ? error
        : error instanceof Error
          ? error.message
          : `Failed to launch ${ide.name}.`;
    throw new Error(detail);
  }
}
