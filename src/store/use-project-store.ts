import { create } from "zustand";
import {
  DEFAULT_GLOBAL_IDE,
  extractFolderName,
  normalizeProjectPath,
} from "@/constants/ides";
import { loadWorkspace, saveWorkspace } from "@/lib/workspace-storage";
import type {
  IdeId,
  NewProjectInput,
  Project,
  ProjectUpdate,
} from "@/types/project";

export interface ProjectStoreState {
  /** Ordered list of tracked project folders. */
  projects: Project[];
  /** Currently selected project ID in the sidebar, or `null` if none. */
  selectedProjectId: string | null;
  /** Global default IDE applied to projects without a per-folder override. */
  defaultIde: IdeId;
  /** Whether initial persisted workspace hydration has completed. */
  isHydrated: boolean;

  /** Load persisted projects and default IDE from local storage on app startup. */
  hydrate: () => Promise<void>;
  /** Add a new project folder (or select the existing entry if the path is already tracked). */
  addProject: (input: NewProjectInput) => Project;
  /** Remove a project by ID and update the active selection if needed. */
  removeProject: (id: string) => void;
  /** Update a project's metadata or per-folder IDE override. */
  updateProject: (id: string, updates: ProjectUpdate) => void;
  /** Pin or unpin a project folder in the sidebar. */
  togglePinProject: (id: string) => void;
  /** Select a project by ID (or clear selection with `null`). */
  selectProject: (id: string | null) => void;
  /** Change the global default IDE. */
  setDefaultIde: (ide: IdeId) => void;
  /** Replace the full project list (used when hydrating or resetting). */
  setProjects: (projects: Project[]) => void;
  /** Reset store state back to initial defaults (useful for tests). */
  reset: () => void;
}

function generateProjectId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `proj-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function createInitialState(): Pick<
  ProjectStoreState,
  "projects" | "selectedProjectId" | "defaultIde" | "isHydrated"
> {
  return {
    projects: [],
    selectedProjectId: null,
    defaultIde: DEFAULT_GLOBAL_IDE,
    isHydrated: false,
  };
}

function persistCurrentState(state: Pick<ProjectStoreState, "projects" | "defaultIde">) {
  void saveWorkspace({
    projects: state.projects,
    defaultIde: state.defaultIde,
  });
}

/**
 * Global workspace store powered by Zustand.
 * Manages tracked project folders, active selection, global/per-folder IDE settings,
 * and automatic persistence via `workspace-storage`.
 */
export const useProjectStore = create<ProjectStoreState>((set, get) => ({
  ...createInitialState(),

  hydrate: async () => {
    const persisted = await loadWorkspace();
    if (!persisted) {
      set({ isHydrated: true });
      return;
    }

    set({
      projects: persisted.projects,
      defaultIde: persisted.defaultIde,
      selectedProjectId: persisted.projects[0]?.id ?? null,
      isHydrated: true,
    });
  },

  addProject: (input) => {
    const normalizedPath = normalizeProjectPath(input.path);
    if (!normalizedPath) {
      throw new Error("Project path cannot be empty");
    }

    // Deduplicate by normalized path (case-insensitive for Windows compatibility).
    const existing = get().projects.find(
      (project) =>
        normalizeProjectPath(project.path).toLowerCase() ===
        normalizedPath.toLowerCase(),
    );
    if (existing) {
      set({ selectedProjectId: existing.id });
      return existing;
    }

    const trimmedName = input.name?.trim();
    const newProject: Project = {
      id: generateProjectId(),
      name: trimmedName || extractFolderName(normalizedPath),
      path: normalizedPath,
      ...(input.defaultIde !== undefined ? { defaultIde: input.defaultIde } : {}),
    };

    set((state) => {
      const nextProjects = [...state.projects, newProject];
      persistCurrentState({
        projects: nextProjects,
        defaultIde: state.defaultIde,
      });
      return {
        projects: nextProjects,
        selectedProjectId: newProject.id,
      };
    });

    return newProject;
  },

  removeProject: (id) => {
    set((state) => {
      const index = state.projects.findIndex((project) => project.id === id);
      if (index === -1) {
        return state;
      }

      const nextProjects = state.projects.filter((project) => project.id !== id);
      let nextSelectedId = state.selectedProjectId;

      if (state.selectedProjectId === id) {
        // Select the item that shifted into this slot, or fall back to the previous item.
        nextSelectedId =
          nextProjects[index]?.id ?? nextProjects[index - 1]?.id ?? null;
      }

      persistCurrentState({
        projects: nextProjects,
        defaultIde: state.defaultIde,
      });

      return {
        projects: nextProjects,
        selectedProjectId: nextSelectedId,
      };
    });
  },

  updateProject: (id, updates) => {
    set((state) => {
      let changed = false;
      const nextProjects = state.projects.map((project) => {
        if (project.id !== id) {
          return project;
        }
        changed = true;

        const nextPath =
          updates.path !== undefined
            ? normalizeProjectPath(updates.path) || project.path
            : project.path;

        const nextName =
          updates.name !== undefined
            ? updates.name.trim() || project.name
            : project.name;

        const updated: Project = {
          ...project,
          name: nextName,
          path: nextPath,
        };

        if ("defaultIde" in updates) {
          if (updates.defaultIde === undefined) {
            delete updated.defaultIde;
          } else {
            updated.defaultIde = updates.defaultIde;
          }
        }

        if ("pinned" in updates) {
          if (updates.pinned) {
            updated.pinned = true;
          } else {
            delete updated.pinned;
          }
        }

        return updated;
      });

      if (changed) {
        persistCurrentState({
          projects: nextProjects,
          defaultIde: state.defaultIde,
        });
      }

      return { projects: nextProjects };
    });
  },

  togglePinProject: (id) => {
    set((state) => {
      let changed = false;
      const nextProjects = state.projects.map((project) => {
        if (project.id !== id) {
          return project;
        }
        changed = true;
        const nextProject = { ...project };
        if (nextProject.pinned) {
          delete nextProject.pinned;
        } else {
          nextProject.pinned = true;
        }
        return nextProject;
      });

      if (!changed) {
        return state;
      }

      persistCurrentState({
        projects: nextProjects,
        defaultIde: state.defaultIde,
      });

      return { projects: nextProjects };
    });
  },

  selectProject: (id) => {
    set((state) => {
      if (id === null) {
        return { selectedProjectId: null };
      }
      const exists = state.projects.some((project) => project.id === id);
      return exists ? { selectedProjectId: id } : state;
    });
  },

  setDefaultIde: (ide) => {
    set((state) => {
      persistCurrentState({
        projects: state.projects,
        defaultIde: ide,
      });
      return { defaultIde: ide };
    });
  },

  setProjects: (projects) => {
    set((state) => {
      const normalized = projects.map((project) => ({
        ...project,
        path: normalizeProjectPath(project.path),
      }));
      const stillSelected = normalized.some(
        (project) => project.id === state.selectedProjectId,
      );
      persistCurrentState({
        projects: normalized,
        defaultIde: state.defaultIde,
      });
      return {
        projects: normalized,
        selectedProjectId: stillSelected
          ? state.selectedProjectId
          : (normalized[0]?.id ?? null),
      };
    });
  },

  reset: () => {
    set(createInitialState());
  },
}));
