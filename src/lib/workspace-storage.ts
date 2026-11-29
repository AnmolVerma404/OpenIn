import { isTauri } from "@tauri-apps/api/core";
import { load, type Store } from "@tauri-apps/plugin-store";
import {
  DEFAULT_GLOBAL_IDE,
  SUPPORTED_IDES,
  normalizeProjectPath,
} from "@/constants/ides";
import type { IdeId, Project } from "@/types/project";

export interface PersistedWorkspace {
  projects: Project[];
  defaultIde: IdeId;
}

const TAURI_STORE_FILE = "workspace.json";
const LOCAL_STORAGE_KEY = "openin-workspace";
const VALID_IDE_IDS = new Set<string>(SUPPORTED_IDES.map((ide) => ide.id));

let cachedTauriStore: Promise<Store> | null = null;

function isValidIdeId(value: unknown): value is IdeId {
  return typeof value === "string" && VALID_IDE_IDS.has(value);
}

function sanitizeProject(raw: unknown): Project | null {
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
  if (isValidIdeId(candidate.defaultIde)) {
    project.defaultIde = candidate.defaultIde;
  }
  if (candidate.pinned === true) {
    project.pinned = true;
  }

  return project;
}

function sanitizeWorkspace(
  rawProjects: unknown,
  rawDefaultIde: unknown,
): PersistedWorkspace | null {
  if (!Array.isArray(rawProjects)) {
    return null;
  }

  const projects = rawProjects
    .map(sanitizeProject)
    .filter((item): item is Project => item !== null);

  const defaultIde = isValidIdeId(rawDefaultIde)
    ? rawDefaultIde
    : DEFAULT_GLOBAL_IDE;

  return { projects, defaultIde };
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
      return sanitizeWorkspace(rawProjects, rawDefaultIde);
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
    };
    return sanitizeWorkspace(parsed.projects, parsed.defaultIde);
  } catch {
    return null;
  }
}

/**
 * Persist workspace projects and global Default IDE to Tauri's `plugin-store`
 * (`workspace.json`) or `localStorage` in browser preview.
 */
export async function saveWorkspace(
  workspace: PersistedWorkspace,
): Promise<void> {
  if (isTauri()) {
    try {
      const store = await getTauriStore();
      await store.set("projects", workspace.projects);
      await store.set("defaultIde", workspace.defaultIde);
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
