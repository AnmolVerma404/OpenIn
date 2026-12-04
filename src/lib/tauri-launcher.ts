import { invoke, isTauri } from "@tauri-apps/api/core";
import { getIdeById, validateIdeCommandInput } from "@/constants/ides";
import type { CustomIdeDefinition, IdeId } from "@/types/project";

export interface LaunchResult {
  /** "launched" when executed via the Tauri Rust backend; "preview" in browser dev mode. */
  mode: "launched" | "preview";
  /** Human-readable feedback message for the UI. */
  message: string;
}

export interface CommandCheckResult {
  /** Whether the executable was found on PATH (or passed validation in preview mode). */
  ok: boolean;
  /** Human-readable status message for the Test Command button. */
  message: string;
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

/**
 * Launch a project folder in the requested built-in or custom IDE via Tauri's
 * `open_in_ide` Rust command. Falls back to a non-destructive preview message
 * when running outside the Tauri desktop runtime.
 */
export async function openProjectInIde(
  projectPath: string,
  ideId: IdeId,
  customIde?: CustomIdeDefinition,
): Promise<LaunchResult> {
  const ide = getIdeById(ideId, customIde ? [customIde] : []);

  if (!isTauri()) {
    return {
      mode: "preview",
      message: `Preview mode: "${ide.command} ${projectPath}" runs inside the Tauri desktop app.`,
    };
  }

  try {
    const payload = customIde
      ? {
          path: projectPath,
          ideId,
          customCommand: customIde.command,
          customName: customIde.name,
          ...(customIde.macosAppName
            ? { macosAppName: customIde.macosAppName }
            : {}),
        }
      : {
          path: projectPath,
          ideId,
        };

    const message = await invoke<string>("open_in_ide", payload);
    return { mode: "launched", message };
  } catch (error) {
    throw new Error(formatErrorDetail(error, `Failed to launch ${ide.name}.`));
  }
}

/**
 * Verify whether a custom IDE CLI command is valid and available on the system PATH
 * (or exists as an executable file) via Tauri's `check_ide_command` Rust command.
 */
export async function testIdeCommand(
  command: string,
): Promise<CommandCheckResult> {
  const validationError = validateIdeCommandInput(command);
  if (validationError) {
    return { ok: false, message: validationError };
  }

  const trimmed = command.trim();

  if (!isTauri()) {
    return {
      ok: true,
      message: `Command "${trimmed}" syntax is valid (live PATH check runs in the desktop app).`,
    };
  }

  try {
    const message = await invoke<string>("check_ide_command", {
      command: trimmed,
    });
    return { ok: true, message };
  } catch (error) {
    return {
      ok: false,
      message: formatErrorDetail(
        error,
        `Could not find "${trimmed}" in your system PATH.`,
      ),
    };
  }
}
