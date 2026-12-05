import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  getIdeById,
  resolveProjectIde,
  validateIdeCommandInput,
} from "@/constants/ides";
import type { CustomIdeDefinition, IdeId, Project } from "@/types/project";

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

export interface GroupLaunchFailure {
  projectId: string;
  projectName: string;
  error: string;
}

export interface GroupLaunchResult {
  total: number;
  succeeded: number;
  failed: GroupLaunchFailure[];
  mode: "launched" | "preview";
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

/**
 * Launch every project folder in a workspace group simultaneously, using either
 * the group's chosen `ideOverride` or each project's own resolved IDE.
 * Aggregates per-folder successes and failures so one missing folder never blocks the rest.
 */
export async function openGroupInIde(
  projects: readonly Project[],
  globalDefaultIde: IdeId,
  customIdes: readonly CustomIdeDefinition[] = [],
  ideOverride?: IdeId,
): Promise<GroupLaunchResult> {
  const mode: "launched" | "preview" = isTauri() ? "launched" : "preview";
  if (projects.length === 0) {
    return {
      total: 0,
      succeeded: 0,
      failed: [],
      mode,
      message: "Add at least one project folder to this group before launching.",
    };
  }

  const results = await Promise.allSettled(
    projects.map((project) => {
      const targetIdeId =
        ideOverride ?? resolveProjectIde(project, globalDefaultIde, customIdes);
      const targetCustomIde = customIdes.find((ide) => ide.id === targetIdeId);
      return openProjectInIde(project.path, targetIdeId, targetCustomIde);
    }),
  );

  const failed: GroupLaunchFailure[] = [];
  let succeeded = 0;

  results.forEach((result, index) => {
    const project = projects[index];
    if (result.status === "fulfilled") {
      succeeded += 1;
    } else {
      failed.push({
        projectId: project.id,
        projectName: project.name,
        error: formatErrorDetail(
          result.reason,
          `Failed to launch ${project.name}.`,
        ),
      });
    }
  });

  const total = projects.length;
  const projectWord = total === 1 ? "project" : "projects";
  const targetLabel = ideOverride
    ? getIdeById(ideOverride, customIdes).name
    : "their configured editors";
  const prefix = mode === "preview" ? "Preview mode: would open" : "Opened";

  let message: string;
  if (failed.length === 0) {
    message = `${prefix} ${succeeded} of ${total} ${projectWord} in ${targetLabel}.`;
  } else {
    const failedNames = failed.map((item) => item.projectName).join(", ");
    message = `${prefix} ${succeeded} of ${total} ${projectWord} (${failed.length} failed: ${failedNames}).`;
  }

  return {
    total,
    succeeded,
    failed,
    mode,
    message,
  };
}
