import type {
  BuiltInIdeId,
  CustomIdeDefinition,
  IdeDefinition,
  IdeId,
  Project,
} from "@/types/project";

/**
 * Global fallback IDE for new installations.
 */
export const DEFAULT_GLOBAL_IDE: BuiltInIdeId = "vscode";

/**
 * Registry of built-in IDEs and their default launch commands.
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

const IDE_MAP = new Map<string, IdeDefinition>(
  SUPPORTED_IDES.map((ide) => [ide.id, ide]),
);

const FORBIDDEN_COMMAND_CHARS = /[;|&><`$\r\n\0]/;

/**
 * Check whether an IDE identifier belongs to the built-in preset list.
 */
export function isBuiltInIdeId(id: string): id is BuiltInIdeId {
  return IDE_MAP.has(id);
}

/**
 * Validate a custom IDE CLI command before saving or passing it to the Rust backend.
 * Strips matching outer double quotes (e.g. Windows "Copy as path") and returns a
 * human-readable error message when invalid, or `null` when valid.
 */
export function validateIdeCommandInput(rawCommand: string): string | null {
  let trimmed = rawCommand.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    trimmed = trimmed.slice(1, -1).trim();
  }

  if (!trimmed) {
    return "CLI command cannot be empty.";
  }

  if (trimmed.includes('"') || trimmed.includes("'")) {
    return "CLI command cannot contain quote characters.";
  }

  if (FORBIDDEN_COMMAND_CHARS.test(trimmed)) {
    return "CLI command cannot contain shell characters like ; | & > < ` or $.";
  }

  return null;
}

/**
 * Generate a stable `custom-<slug>` identifier for a new custom IDE,
 * appending a numeric suffix if an IDE with the same slug already exists.
 */
export function generateCustomIdeId(
  name: string,
  existingIds: readonly string[] = [],
): string {
  const existingSet = new Set(existingIds);
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  const base = slug
    ? `custom-${slug}`
    : `custom-${Math.random().toString(36).slice(2, 8)}`;

  if (!existingSet.has(base)) {
    return base;
  }

  let suffix = 2;
  while (existingSet.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}

/**
 * Convert a persisted `CustomIdeDefinition` into a display-ready `IdeDefinition`.
 */
export function toIdeDefinition(customIde: CustomIdeDefinition): IdeDefinition {
  return {
    id: customIde.id,
    name: customIde.name,
    command: customIde.command,
    description: customIde.command,
    isCustom: true,
    ...(customIde.macosAppName ? { macosAppName: customIde.macosAppName } : {}),
  };
}

/**
 * Return built-in IDEs followed by user-defined custom IDEs.
 */
export function getAllIdes(
  customIdes: readonly CustomIdeDefinition[] = [],
): IdeDefinition[] {
  return [...SUPPORTED_IDES, ...customIdes.map(toIdeDefinition)];
}

/**
 * Look up an IDE definition by its identifier across built-in and custom IDEs.
 * Falls back to VS Code when the identifier is unknown or was deleted.
 */
export function getIdeById(
  id: IdeId,
  customIdes: readonly CustomIdeDefinition[] = [],
): IdeDefinition {
  const builtIn = IDE_MAP.get(id);
  if (builtIn) {
    return builtIn;
  }

  const custom = customIdes.find((ide) => ide.id === id);
  if (custom) {
    return toIdeDefinition(custom);
  }

  return SUPPORTED_IDES[0];
}

/**
 * Resolve the effective IDE for a project:
 * uses the project's per-folder override when set (and still valid if `customIdes` is supplied),
 * otherwise falls back to the global default IDE (or VS Code if that was also removed).
 */
export function resolveProjectIde(
  project: Pick<Project, "defaultIde">,
  globalDefaultIde: IdeId,
  customIdes?: readonly CustomIdeDefinition[],
): IdeId {
  if (!customIdes) {
    return project.defaultIde ?? globalDefaultIde;
  }

  const exists = (id: IdeId) =>
    IDE_MAP.has(id) || customIdes.some((ide) => ide.id === id);

  if (project.defaultIde && exists(project.defaultIde)) {
    return project.defaultIde;
  }

  if (exists(globalDefaultIde)) {
    return globalDefaultIde;
  }

  return DEFAULT_GLOBAL_IDE;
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
