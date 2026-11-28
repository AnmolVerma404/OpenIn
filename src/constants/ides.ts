import type { IdeDefinition, IdeId, Project } from "@/types/project";

/**
 * Global fallback IDE for new installations.
 */
export const DEFAULT_GLOBAL_IDE: IdeId = "vscode";

/**
 * Registry of supported IDEs and their default launch commands.
 */
export const SUPPORTED_IDES: readonly IdeDefinition[] = [
  {
    id: "vscode",
    name: "VS Code",
    command: "code",
    description: "Visual Studio Code",
  },
  {
    id: "cursor",
    name: "Cursor",
    command: "cursor",
    description: "Cursor AI Code Editor",
  },
  {
    id: "webstorm",
    name: "WebStorm",
    command: "webstorm",
    description: "JetBrains WebStorm",
  },
  {
    id: "intellij",
    name: "IntelliJ IDEA",
    command: "idea",
    description: "JetBrains IntelliJ IDEA",
  },
  {
    id: "zed",
    name: "Zed",
    command: "zed",
    description: "Zed Editor",
  },
] as const;

const IDE_MAP = new Map<IdeId, IdeDefinition>(
  SUPPORTED_IDES.map((ide) => [ide.id, ide]),
);

/**
 * Look up an IDE definition by its identifier.
 */
export function getIdeById(id: IdeId): IdeDefinition {
  return IDE_MAP.get(id) ?? SUPPORTED_IDES[0];
}

/**
 * Resolve the effective IDE for a project:
 * uses the project's per-folder override when set, otherwise falls back to the global default.
 */
export function resolveProjectIde(
  project: Pick<Project, "defaultIde">,
  globalDefaultIde: IdeId,
): IdeId {
  return project.defaultIde ?? globalDefaultIde;
}

/**
 * Trim whitespace and trailing path separators (while preserving root paths like `/` or `C:\`)
 * so paths can be compared consistently across Windows, macOS, and Linux.
 */
export function normalizeProjectPath(rawPath: string): string {
  const trimmed = rawPath.trim();
  if (!trimmed) {
    return "";
  }

  // Preserve filesystem roots such as "/" or "C:\"
  if (trimmed === "/" || /^[a-zA-Z]:[\\/]+$/.test(trimmed)) {
    return trimmed.replace(/[\\/]+$/, (match) => match[0]);
  }

  return trimmed.replace(/[\\/]+$/, "");
}

/**
 * Extract a displayable folder name from a Windows or POSIX filesystem path.
 */
export function extractFolderName(folderPath: string): string {
  const normalized = normalizeProjectPath(folderPath);
  if (!normalized) {
    return "Untitled Project";
  }

  const segments = normalized.split(/[\\/]/).filter(Boolean);
  return segments[segments.length - 1] ?? normalized;
}
