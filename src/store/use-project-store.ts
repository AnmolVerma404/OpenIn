import { create } from "zustand";
import {
  DEFAULT_GLOBAL_IDE,
  extractFolderName,
  normalizeProjectPath,
} from "@/constants/ides";
import { MOCK_PROJECTS } from "@/data/mock-projects";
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

  /** Add a new project folder (or select the existing entry if the path is already tracked). */
  addProject: (input: NewProjectInput) => Project;
  /** Remove a project by ID and update the active selection if needed. */
  removeProject: (id: string) => void;
  /** Update a project's metadata or per-folder IDE override. */
  updateProject: (id: string, updates: ProjectUpdate) => void;
  /** Select a project by ID (or clear selection with `null`). */
  selectProject: (id: string | null) => void;
  /** Change the global default IDE. */
  setDefaultIde: (ide: IdeId) => void;
  /** Replace the full project list (used when hydrating from persistent storage). */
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
  "projects" | "selectedProjectId" | "defaultIde"
> {
  const initialProjects = MOCK_PROJECTS.map((project) => ({ ...project }));
  return {
    projects: initialProjects,
    selectedProjectId: initialProjects[0]?.id ?? null,
    defaultIde: DEFAULT_GLOBAL_IDE,
  };
}

/**
 * Global workspace store powered by Zustand.
 * Manages tracked project folders, active selection, and global/per-folder IDE settings.
 */
export const useProjectStore = create<ProjectStoreState>((set, get) => ({
  ...createInitialState(),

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

    set((state) => ({
      projects: [...state.projects, newProject],
      selectedProjectId: newProject.id,
    }));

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

      return {
        projects: nextProjects,
        selectedProjectId: nextSelectedId,
      };
    });
  },

  updateProject: (id, updates) => {
    set((state) => ({
      projects: state.projects.map((project) => {
        if (project.id !== id) {
          return project;
        }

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

        return updated;
      }),
    }));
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
    set({ defaultIde: ide });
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
