import { isTauri } from "@tauri-apps/api/core";
import { load, type Store } from "@tauri-apps/plugin-store";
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
  ProjectGroup,
} from "@/types/project";

export interface PersistedWorkspace {
  projects: Project[];
  defaultIde: IdeId;
  customIdes: CustomIdeDefinition[];
  groups?: ProjectGroup[];
}

const TAURI_STORE_FILE = "workspace.json";
const LOCAL_STORAGE_KEY = "openin-workspace";
const BUILT_IN_IDE_IDS = new Set<string>(SUPPORTED_IDES.map((ide) => ide.id));

let cachedTauriStore: Promise<Store> | null = null;

function sanitizeCustomIde(raw: unknown): CustomIdeDefinition | null {
  if (!raw || typeof raw !== "object") {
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
  const command = candidate.command.trim();

  if (!id || !name || isBuiltInIdeId(id) || validateIdeCommandInput(command) !== null) {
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

function sanitizeCustomIdes(rawCustomIdes: unknown): CustomIdeDefinition[] {
  if (!Array.isArray(rawCustomIdes)) {
    return [];
  }

  const seenIds = new Set<string>();
  const result: CustomIdeDefinition[] = [];

  for (const item of rawCustomIdes) {
    const sanitized = sanitizeCustomIde(item);
    if (sanitized && !seenIds.has(sanitized.id)) {
      seenIds.add(sanitized.id);
      result.push(sanitized);
    }
  }

  return result;
}

function sanitizeProject(
  raw: unknown,
  validIdeIds: ReadonlySet<string>,
): Project | null {
  if (!raw || typeof raw !== "object") {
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

function sanitizeGroup(
  raw: unknown,
  validProjectIds: ReadonlySet<string>,
  validIdeIds: ReadonlySet<string>,
): ProjectGroup | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }

  const candidate = raw as Record<string, unknown>;
  if (
    typeof candidate.id !== "string" ||
    typeof candidate.name !== "string" ||
    !Array.isArray(candidate.projectIds)
  ) {
    return null;
  }

  const id = candidate.id.trim();
  const name = candidate.name.trim();
  if (!id || !name) {
    return null;
  }

  const seenProjectIds = new Set<string>();
  const projectIds: string[] = [];
  for (const rawPid of candidate.projectIds) {
    if (
      typeof rawPid === "string" &&
      validProjectIds.has(rawPid) &&
      !seenProjectIds.has(rawPid)
    ) {
      seenProjectIds.add(rawPid);
      projectIds.push(rawPid);
    }
  }

  const group: ProjectGroup = { id, name, projectIds };
  if (
    typeof candidate.defaultIde === "string" &&
    validIdeIds.has(candidate.defaultIde)
  ) {
    group.defaultIde = candidate.defaultIde;
  }

  return group;
}

function sanitizeGroups(
  rawGroups: unknown,
  validProjectIds: ReadonlySet<string>,
  validIdeIds: ReadonlySet<string>,
): ProjectGroup[] {
  if (!Array.isArray(rawGroups)) {
    return [];
  }

  const seenIds = new Set<string>();
  const result: ProjectGroup[] = [];
  for (const item of rawGroups) {
    const sanitized = sanitizeGroup(item, validProjectIds, validIdeIds);
    if (sanitized && !seenIds.has(sanitized.id)) {
      seenIds.add(sanitized.id);
      result.push(sanitized);
    }
  }

  return result;
}

function sanitizeWorkspace(
  rawProjects: unknown,
  rawDefaultIde: unknown,
  rawCustomIdes: unknown,
  rawGroups: unknown,
): PersistedWorkspace | null {
  if (!Array.isArray(rawProjects)) {
    return null;
  }

  const customIdes = sanitizeCustomIdes(rawCustomIdes);
  const validIdeIds = new Set<string>([
    ...BUILT_IN_IDE_IDS,
    ...customIdes.map((ide) => ide.id),
  ]);

  const projects = rawProjects
    .map((item) => sanitizeProject(item, validIdeIds))
    .filter((item): item is Project => item !== null);

  const validProjectIds = new Set<string>(projects.map((p) => p.id));
  const groups = sanitizeGroups(rawGroups, validProjectIds, validIdeIds);

  const defaultIde =
    typeof rawDefaultIde === "string" && validIdeIds.has(rawDefaultIde)
      ? rawDefaultIde
      : DEFAULT_GLOBAL_IDE;

  return { projects, defaultIde, customIdes, groups };
}

async function getTauriStore(): Promise<Store> {
  if (!cachedTauriStore) {
    cachedTauriStore = load(TAURI_STORE_FILE, {
      autoSave: false,
      defaults: {},
    });
  }
  return cachedTauriStore;
}

/**
 * Load persisted workspace data from Tauri's `plugin-store` (`workspace.json`)
 * when running in the desktop app, or from `localStorage` in browser preview.
 * Returns `null` when no workspace has been saved yet.
 */
export async function loadWorkspace(): Promise<PersistedWorkspace | null> {
  if (isTauri()) {
    try {
      const store = await getTauriStore();
      const rawProjects = await store.get<unknown>("projects");
      const rawDefaultIde = await store.get<unknown>("defaultIde");
      const rawCustomIdes = await store.get<unknown>("customIdes");
      const rawGroups = await store.get<unknown>("groups");
      return sanitizeWorkspace(
        rawProjects,
        rawDefaultIde,
        rawCustomIdes,
        rawGroups,
      );
    } catch {
      return null;
    }
  }

  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as {
      projects?: unknown;
      defaultIde?: unknown;
      customIdes?: unknown;
      groups?: unknown;
    };
    return sanitizeWorkspace(
      parsed.projects,
      parsed.defaultIde,
      parsed.customIdes,
      parsed.groups,
    );
  } catch {
    return null;
  }
}

/**
 * Persist workspace projects, global Default IDE, and custom IDEs to Tauri's
 * `plugin-store` (`workspace.json`) or `localStorage` in browser preview.
 */
export async function saveWorkspace(
  workspace: PersistedWorkspace,
): Promise<void> {
  if (isTauri()) {
    try {
      const store = await getTauriStore();
      await store.set("projects", workspace.projects);
      await store.set("defaultIde", workspace.defaultIde);
      await store.set("customIdes", workspace.customIdes);
      await store.set("groups", workspace.groups ?? []);
      await store.save();
    } catch {
      // Ignore transient filesystem errors so UI state remains responsive.
    }
    return;
  }

  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(workspace));
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}
