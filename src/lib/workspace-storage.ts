import { isTauri } from "@tauri-apps/api/core";
import { load, type Store } from "@tauri-apps/plugin-store";
import {
  DEFAULT_GLOBAL_IDE,
  SUPPORTED_IDES,
  isBuiltInIdeId,
  normalizeProjectPath,
  validateIdeCommandInput,
} from "@/constants/ides";
import { sanitizeProjectLinks } from "@/lib/git-remotes";
import type {
  CustomIdeDefinition,
  IdeId,
  Project,
  ProjectGroup,
} from "@/types/project";

export type PersistedSelection =
  | { kind: "project"; id: string }
  | { kind: "group"; id: string };

export interface PersistedWorkspace {
  projects: Project[];
  defaultIde: IdeId;
  customIdes: CustomIdeDefinition[];
  groups?: ProjectGroup[];
  lastSelection?: PersistedSelection | null;
}

const PROD_TAURI_STORE_FILE = "workspace.json";
const DEV_TAURI_STORE_FILE = "workspace.dev.json";
const PROD_LOCAL_STORAGE_KEY = "openin-workspace";
const DEV_LOCAL_STORAGE_KEY = "openin-workspace-dev";
const BUILT_IN_IDE_IDS = new Set<string>(SUPPORTED_IDES.map((ide) => ide.id));

let cachedTauriStore: { file: string; promise: Promise<Store> } | null = null;

/**
 * Return `true` when running in Vite local development (`npm run dev` / `npm run tauri dev`),
 * and `false` in production builds and automated Vitest runs.
 */
export function isDevWorkspaceMode(
  env: { DEV?: boolean; MODE?: string } = import.meta.env,
): boolean {
  return Boolean(env.DEV) && env.MODE !== "test";
}

/**
 * Resolve the active Tauri store filename and browser localStorage key.
 * Dev mode uses isolated `workspace.dev.json` so local testing never mutates
 * the installed production app's `workspace.json`.
 */
export function getWorkspaceStorageConfig(devMode = isDevWorkspaceMode()): {
  tauriStoreFile: string;
  localStorageKey: string;
} {
  return devMode
    ? {
        tauriStoreFile: DEV_TAURI_STORE_FILE,
        localStorageKey: DEV_LOCAL_STORAGE_KEY,
      }
    : {
        tauriStoreFile: PROD_TAURI_STORE_FILE,
        localStorageKey: PROD_LOCAL_STORAGE_KEY,
      };
}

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
  const links = sanitizeProjectLinks(candidate.links);
  if (links.length > 0) {
    project.links = links;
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

function sanitizeLastSelection(
  raw: unknown,
  validProjectIds: ReadonlySet<string>,
  validGroupIds: ReadonlySet<string>,
): PersistedSelection | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return undefined;
  }

  const candidate = raw as Record<string, unknown>;
  if (typeof candidate.id !== "string") {
    return undefined;
  }
  const id = candidate.id.trim();
  if (!id) {
    return undefined;
  }

  if (candidate.kind === "project" && validProjectIds.has(id)) {
    return { kind: "project", id };
  }
  if (candidate.kind === "group" && validGroupIds.has(id)) {
    return { kind: "group", id };
  }

  return undefined;
}

function sanitizeWorkspace(
  rawProjects: unknown,
  rawDefaultIde: unknown,
  rawCustomIdes: unknown,
  rawGroups: unknown,
  rawLastSelection?: unknown,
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
  const validGroupIds = new Set<string>(groups.map((g) => g.id));

  const defaultIde =
    typeof rawDefaultIde === "string" && validIdeIds.has(rawDefaultIde)
      ? rawDefaultIde
      : DEFAULT_GLOBAL_IDE;

  const lastSelection = sanitizeLastSelection(
    rawLastSelection,
    validProjectIds,
    validGroupIds,
  );

  return {
    projects,
    defaultIde,
    customIdes,
    groups,
    ...(lastSelection ? { lastSelection } : {}),
  };
}

async function getTauriStore(storeFile: string): Promise<Store> {
  if (!cachedTauriStore || cachedTauriStore.file !== storeFile) {
    cachedTauriStore = {
      file: storeFile,
      promise: load(storeFile, {
        autoSave: false,
        defaults: {},
      }),
    };
  }
  return cachedTauriStore.promise;
}

/**
 * Load persisted workspace data from Tauri's `plugin-store` (`workspace.json` in
 * production, `workspace.dev.json` in dev mode) or from `localStorage` in browser preview.
 * Returns `null` when no workspace has been saved yet.
 */
export async function loadWorkspace(
  devMode = isDevWorkspaceMode(),
): Promise<PersistedWorkspace | null> {
  const { tauriStoreFile, localStorageKey } = getWorkspaceStorageConfig(devMode);

  if (isTauri()) {
    try {
      const store = await getTauriStore(tauriStoreFile);
      const rawProjects = await store.get<unknown>("projects");
      const rawDefaultIde = await store.get<unknown>("defaultIde");
      const rawCustomIdes = await store.get<unknown>("customIdes");
      const rawGroups = await store.get<unknown>("groups");
      const rawLastSelection = await store.get<unknown>("lastSelection");
      return sanitizeWorkspace(
        rawProjects,
        rawDefaultIde,
        rawCustomIdes,
        rawGroups,
        rawLastSelection,
      );
    } catch {
      return null;
    }
  }

  if (typeof window === "undefined") {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(localStorageKey);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as {
      projects?: unknown;
      defaultIde?: unknown;
      customIdes?: unknown;
      groups?: unknown;
      lastSelection?: unknown;
    };
    return sanitizeWorkspace(
      parsed.projects,
      parsed.defaultIde,
      parsed.customIdes,
      parsed.groups,
      parsed.lastSelection,
    );
  } catch {
    return null;
  }
}

/**
 * Persist workspace projects, global Default IDE, custom IDEs, groups, and last active
 * selection to Tauri's `plugin-store` (`workspace.json` in prod, `workspace.dev.json` in dev)
 * or `localStorage` in browser preview.
 */
export async function saveWorkspace(
  workspace: PersistedWorkspace,
  devMode = isDevWorkspaceMode(),
): Promise<void> {
  const { tauriStoreFile, localStorageKey } = getWorkspaceStorageConfig(devMode);

  if (isTauri()) {
    try {
      const store = await getTauriStore(tauriStoreFile);
      await store.set("projects", workspace.projects);
      await store.set("defaultIde", workspace.defaultIde);
      await store.set("customIdes", workspace.customIdes);
      await store.set("groups", workspace.groups ?? []);
      if (workspace.lastSelection) {
        await store.set("lastSelection", workspace.lastSelection);
      } else {
        await store.delete("lastSelection");
      }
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
    const payload: PersistedWorkspace = {
      projects: workspace.projects,
      defaultIde: workspace.defaultIde,
      customIdes: workspace.customIdes,
      groups: workspace.groups ?? [],
      ...(workspace.lastSelection
        ? { lastSelection: workspace.lastSelection }
        : {}),
    };
    window.localStorage.setItem(localStorageKey, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}
