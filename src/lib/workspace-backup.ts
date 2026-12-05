import {
  DEFAULT_GLOBAL_IDE,
  SUPPORTED_IDES,
  isBuiltInIdeId,
  normalizeProjectPath,
  validateIdeCommandInput,
} from "@/constants/ides";
import type {
  CustomIdeDefinition,
  IdeId,
  Project,
} from "@/types/project";

export const WORKSPACE_BACKUP_SCHEMA_VERSION = 1 as const;

export type ImportMode = "merge" | "replace";

export interface WorkspaceBackupState {
  projects: Project[];
  defaultIde: IdeId;
  customIdes: CustomIdeDefinition[];
}

export interface WorkspaceBackupFile extends WorkspaceBackupState {
  schemaVersion: typeof WORKSPACE_BACKUP_SCHEMA_VERSION;
  exportedAt: string;
}

export interface WorkspaceImportSummary {
  mode: ImportMode;
  projectsAdded: number;
  projectsSkipped: number;
  totalProjects: number;
  customIdesAdded: number;
  customIdesSkipped: number;
  totalCustomIdes: number;
}

export interface WorkspaceMergeResult {
  nextState: WorkspaceBackupState;
  summary: WorkspaceImportSummary;
}

const BUILT_IN_IDE_IDS = new Set<string>(SUPPORTED_IDES.map((ide) => ide.id));

function stripOuterQuotes(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function generateFallbackProjectId(existingIds: ReadonlySet<string>): string {
  let candidate: string;
  do {
    candidate =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `proj-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  } while (existingIds.has(candidate));
  return candidate;
}

function sanitizeCustomIde(raw: unknown): CustomIdeDefinition | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }

  const candidate = raw as Record<string, unknown>;
  if (
    typeof candidate.id !== "string" ||
    typeof candidate.name !== "string" ||
    typeof candidate.command !== "string"
  ) {
    return null;
  }

  const id = candidate.id.trim();
  const name = candidate.name.trim();
  const command = stripOuterQuotes(candidate.command);

  if (
    !id ||
    !name ||
    isBuiltInIdeId(id) ||
    validateIdeCommandInput(command) !== null
  ) {
    return null;
  }

  const customIde: CustomIdeDefinition = { id, name, command };
  if (typeof candidate.macosAppName === "string") {
    const macosAppName = candidate.macosAppName.trim();
    if (macosAppName) {
      customIde.macosAppName = macosAppName;
    }
  }

  return customIde;
}

function sanitizeProject(
  raw: unknown,
  validIdeIds: ReadonlySet<string>,
): Project | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }

  const candidate = raw as Record<string, unknown>;
  if (
    typeof candidate.id !== "string" ||
    typeof candidate.name !== "string" ||
    typeof candidate.path !== "string"
  ) {
    return null;
  }

  const id = candidate.id.trim();
  const name = candidate.name.trim();
  const path = normalizeProjectPath(candidate.path);

  if (!id || !name || !path) {
    return null;
  }

  const project: Project = { id, name, path };
  if (
    typeof candidate.defaultIde === "string" &&
    validIdeIds.has(candidate.defaultIde)
  ) {
    project.defaultIde = candidate.defaultIde;
  }
  if (candidate.pinned === true) {
    project.pinned = true;
  }

  return project;
}

/**
 * Generate a date-stamped default backup filename (`openin-backup-YYYY-MM-DD.json`).
 */
export function getDefaultBackupFilename(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `openin-backup-${year}-${month}-${day}.json`;
}

/**
 * Serialize the current OpenIn workspace state into a versioned, portable JSON string.
 */
export function serializeWorkspaceBackup(
  state: WorkspaceBackupState,
  exportedAt: Date = new Date(),
): string {
  const payload: WorkspaceBackupFile = {
    schemaVersion: WORKSPACE_BACKUP_SCHEMA_VERSION,
    exportedAt: exportedAt.toISOString(),
    defaultIde: state.defaultIde,
    customIdes: state.customIdes.map((ide) => ({
      id: ide.id,
      name: ide.name,
      command: ide.command,
      ...(ide.macosAppName ? { macosAppName: ide.macosAppName } : {}),
    })),
    projects: state.projects.map((project) => ({
      id: project.id,
      name: project.name,
      path: normalizeProjectPath(project.path),
      ...(project.defaultIde !== undefined
        ? { defaultIde: project.defaultIde }
        : {}),
      ...(project.pinned ? { pinned: true } : {}),
    })),
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Parse and validate a JSON workspace backup string.
 * Throws a clear, human-readable Error if the JSON is malformed or incompatible.
 */
export function parseWorkspaceBackup(jsonString: string): WorkspaceBackupFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    throw new Error("Invalid JSON file: could not parse backup data.");
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Invalid backup file: expected a JSON object.");
  }

  const candidate = parsed as Record<string, unknown>;
  if (typeof candidate.schemaVersion !== "number") {
    throw new Error("Invalid backup file: missing or invalid schemaVersion.");
  }

  if (candidate.schemaVersion !== WORKSPACE_BACKUP_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported backup schema version (${candidate.schemaVersion}). This version of OpenIn supports schema version ${WORKSPACE_BACKUP_SCHEMA_VERSION}.`,
    );
  }

  if (!Array.isArray(candidate.projects)) {
    throw new Error("Invalid backup file: 'projects' must be an array.");
  }

  if (
    candidate.customIdes !== undefined &&
    !Array.isArray(candidate.customIdes)
  ) {
    throw new Error("Invalid backup file: 'customIdes' must be an array.");
  }

  const seenCustomIdeIds = new Set<string>();
  const customIdes: CustomIdeDefinition[] = [];
  for (const rawIde of candidate.customIdes ?? []) {
    const sanitized = sanitizeCustomIde(rawIde);
    if (sanitized && !seenCustomIdeIds.has(sanitized.id)) {
      seenCustomIdeIds.add(sanitized.id);
      customIdes.push(sanitized);
    }
  }

  const validIdeIds = new Set<string>([
    ...BUILT_IN_IDE_IDS,
    ...customIdes.map((ide) => ide.id),
  ]);

  const seenProjectPaths = new Set<string>();
  const seenProjectIds = new Set<string>();
  const projects: Project[] = [];
  for (const rawProject of candidate.projects) {
    const sanitized = sanitizeProject(rawProject, validIdeIds);
    if (!sanitized) {
      continue;
    }

    const pathKey = sanitized.path.toLowerCase();
    if (seenProjectPaths.has(pathKey)) {
      continue;
    }
    seenProjectPaths.add(pathKey);

    if (seenProjectIds.has(sanitized.id)) {
      sanitized.id = generateFallbackProjectId(seenProjectIds);
    }
    seenProjectIds.add(sanitized.id);
    projects.push(sanitized);
  }

  const defaultIde: IdeId =
    typeof candidate.defaultIde === "string" &&
    validIdeIds.has(candidate.defaultIde)
      ? candidate.defaultIde
      : DEFAULT_GLOBAL_IDE;

  const exportedAt =
    typeof candidate.exportedAt === "string" && candidate.exportedAt.trim()
      ? candidate.exportedAt.trim()
      : new Date().toISOString();

  return {
    schemaVersion: WORKSPACE_BACKUP_SCHEMA_VERSION,
    exportedAt,
    defaultIde,
    customIdes,
    projects,
  };
}

/**
 * Apply a validated backup to the current workspace state in either `merge` or `replace` mode.
 */
export function applyWorkspaceBackup(
  current: WorkspaceBackupState,
  backup: WorkspaceBackupFile,
  mode: ImportMode,
): WorkspaceMergeResult {
  if (mode === "replace") {
    const nextState: WorkspaceBackupState = {
      projects: backup.projects.map((project) => ({ ...project })),
      customIdes: backup.customIdes.map((ide) => ({ ...ide })),
      defaultIde: backup.defaultIde,
    };

    return {
      nextState,
      summary: {
        mode: "replace",
        projectsAdded: nextState.projects.length,
        projectsSkipped: 0,
        totalProjects: nextState.projects.length,
        customIdesAdded: nextState.customIdes.length,
        customIdesSkipped: 0,
        totalCustomIdes: nextState.customIdes.length,
      },
    };
  }

  // Merge mode: preserve existing custom IDEs & projects, append non-duplicates.
  const existingCustomIdeIds = new Set(current.customIdes.map((ide) => ide.id));
  const nextCustomIdes = [...current.customIdes];
  let customIdesAdded = 0;
  let customIdesSkipped = 0;

  for (const ide of backup.customIdes) {
    if (existingCustomIdeIds.has(ide.id)) {
      customIdesSkipped += 1;
      continue;
    }
    existingCustomIdeIds.add(ide.id);
    nextCustomIdes.push({ ...ide });
    customIdesAdded += 1;
  }

  const existingProjectPaths = new Set(
    current.projects.map((project) =>
      normalizeProjectPath(project.path).toLowerCase(),
    ),
  );
  const existingProjectIds = new Set(current.projects.map((project) => project.id));
  const nextProjects = [...current.projects];
  let projectsAdded = 0;
  let projectsSkipped = 0;

  for (const project of backup.projects) {
    const normalizedPath = normalizeProjectPath(project.path);
    const pathKey = normalizedPath.toLowerCase();
    if (existingProjectPaths.has(pathKey)) {
      projectsSkipped += 1;
      continue;
    }

    existingProjectPaths.add(pathKey);
    const id = existingProjectIds.has(project.id)
      ? generateFallbackProjectId(existingProjectIds)
      : project.id;
    existingProjectIds.add(id);

    nextProjects.push({
      ...project,
      id,
      path: normalizedPath,
    });
    projectsAdded += 1;
  }

  return {
    nextState: {
      projects: nextProjects,
      customIdes: nextCustomIdes,
      defaultIde: current.defaultIde,
    },
    summary: {
      mode: "merge",
      projectsAdded,
      projectsSkipped,
      totalProjects: nextProjects.length,
      customIdesAdded,
      customIdesSkipped,
      totalCustomIdes: nextCustomIdes.length,
    },
  };
}

/**
 * Format a concise human-readable confirmation message for a completed workspace import.
 */
export function formatImportSummaryMessage(
  summary: WorkspaceImportSummary,
): string {
  const projectLabel = `${summary.projectsAdded} ${summary.projectsAdded === 1 ? "project" : "projects"}`;
  const ideLabel = `${summary.customIdesAdded} ${summary.customIdesAdded === 1 ? "custom IDE" : "custom IDEs"}`;

  if (summary.mode === "replace") {
    if (summary.customIdesAdded > 0) {
      return `Replaced workspace with ${projectLabel} and ${ideLabel}.`;
    }
    return `Replaced workspace with ${projectLabel}.`;
  }

  if (summary.projectsAdded === 0 && summary.customIdesAdded === 0) {
    const skippedTotal = summary.projectsSkipped + summary.customIdesSkipped;
    return skippedTotal > 0
      ? `Everything in this backup is already in your workspace (${skippedTotal} skipped).`
      : "Backup file contained no projects or custom IDEs to import.";
  }

  const parts: string[] = [];
  if (summary.projectsAdded > 0) {
    parts.push(projectLabel);
  }
  if (summary.customIdesAdded > 0) {
    parts.push(ideLabel);
  }

  const base = `Imported ${parts.join(" and ")}`;
  return summary.projectsSkipped > 0
    ? `${base} (${summary.projectsSkipped} duplicate ${summary.projectsSkipped === 1 ? "folder" : "folders"} skipped).`
    : `${base}.`;
}
