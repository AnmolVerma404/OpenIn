import { create } from "zustand";
import {
  DEFAULT_GLOBAL_IDE,
  extractFolderName,
  generateCustomIdeId,
  normalizeProjectPath,
  validateIdeCommandInput,
} from "@/constants/ides";
import { createDevDemoWorkspace } from "@/lib/dev-demo-workspace";
import {
  applyWorkspaceBackup,
  type ImportMode,
  type WorkspaceBackupFile,
  type WorkspaceImportSummary,
} from "@/lib/workspace-backup";
import {
  isDevWorkspaceMode,
  loadWorkspace,
  saveWorkspace,
} from "@/lib/workspace-storage";
import type {
  CustomIdeDefinition,
  CustomIdeUpdate,
  IdeId,
  NewCustomIdeInput,
  NewProjectGroupInput,
  NewProjectInput,
  Project,
  ProjectGroup,
  ProjectGroupUpdate,
  ProjectUpdate,
} from "@/types/project";

export interface ProjectStoreState {
  /** Ordered list of tracked project folders. */
  projects: Project[];
  /** Currently selected project ID in the sidebar, or `null` if none. */
  selectedProjectId: string | null;
  /** Ordered list of Workspace Groups (launch macros). */
  groups: ProjectGroup[];
  /** Currently selected group ID in the sidebar, or `null` if viewing a project or welcome screen. */
  selectedGroupId: string | null;
  /** Global default IDE applied to projects without a per-folder override. */
  defaultIde: IdeId;
  /** User-defined custom IDEs persisted alongside projects. */
  customIdes: CustomIdeDefinition[];
  /** Whether initial persisted workspace hydration has completed. */
  isHydrated: boolean;

  /** Load persisted projects, groups, default IDE, and custom IDEs from local storage on startup. */
  hydrate: () => Promise<void>;
  /** Add a new project folder (or select the existing entry if the path is already tracked). */
  addProject: (input: NewProjectInput) => Project;
  /** Remove a project by ID, pruning it from any workspace groups and updating selection. */
  removeProject: (id: string) => void;
  /** Update a project's metadata or per-folder IDE override. */
  updateProject: (id: string, updates: ProjectUpdate) => void;
  /** Pin or unpin a project folder in the sidebar. */
  togglePinProject: (id: string) => void;
  /** Select a project by ID (or clear selection with `null`). */
  selectProject: (id: string | null) => void;
  /** Create a new workspace group and select it. */
  addGroup: (input: NewProjectGroupInput) => ProjectGroup;
  /** Update a workspace group's name, members, or IDE override. */
  updateGroup: (id: string, updates: ProjectGroupUpdate) => void;
  /** Delete a workspace group by ID. */
  removeGroup: (id: string) => void;
  /** Add a tracked project ID to a workspace group. */
  addProjectToGroup: (groupId: string, projectId: string) => void;
  /** Remove a project ID from a workspace group. */
  removeProjectFromGroup: (groupId: string, projectId: string) => void;
  /** Move (or copy when `copy=true`) a project into a target workspace group. */
  moveProjectToGroup: (
    projectId: string,
    targetGroupId: string,
    sourceGroupId?: string | null,
    copy?: boolean,
  ) => void;
  /** Reorder a project folder to the position of another project folder. */
  reorderProjects: (fromProjectId: string, toProjectId: string) => void;
  /** Reorder a workspace group to the position of another workspace group. */
  reorderGroups: (fromGroupId: string, toGroupId: string) => void;
  /** Select a workspace group by ID (or clear group selection with `null`). */
  selectGroup: (id: string | null) => void;
  /** Change the global default IDE. */
  setDefaultIde: (ide: IdeId) => void;
  /** Register a new custom IDE definition. */
  addCustomIde: (input: NewCustomIdeInput) => CustomIdeDefinition;
  /** Update an existing custom IDE definition. */
  updateCustomIde: (id: string, updates: CustomIdeUpdate) => void;
  /** Delete a custom IDE and gracefully fall back any references to the global default. */
  removeCustomIde: (id: string) => void;
  /** Import a validated workspace backup in either `merge` or `replace` mode. */
  importWorkspace: (
    backup: WorkspaceBackupFile,
    mode: ImportMode,
  ) => WorkspaceImportSummary;
  /** Replace the full project list (used when hydrating or resetting). */
  setProjects: (projects: Project[]) => void;
  /** Reset the isolated dev workspace back to clean generic demo data (`Test Group 1` + `Folder 1..4`). */
  resetToDevDemoWorkspace: () => void;
  /** Reset store state back to initial defaults (useful for tests). */
  reset: () => void;
}

function generateProjectId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `proj-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function generateGroupId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `group-${crypto.randomUUID()}`;
  }
  return `group-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function createInitialState(): Pick<
  ProjectStoreState,
  | "projects"
  | "selectedProjectId"
  | "groups"
  | "selectedGroupId"
  | "defaultIde"
  | "customIdes"
  | "isHydrated"
> {
  return {
    projects: [],
    selectedProjectId: null,
    groups: [],
    selectedGroupId: null,
    defaultIde: DEFAULT_GLOBAL_IDE,
    customIdes: [],
    isHydrated: false,
  };
}

function persistCurrentState(
  state: Pick<
    ProjectStoreState,
    "projects" | "defaultIde" | "customIdes" | "groups"
  >,
) {
  void saveWorkspace({
    projects: state.projects,
    defaultIde: state.defaultIde,
    customIdes: state.customIdes,
    groups: state.groups,
  });
}

/**
 * Global workspace store powered by Zustand.
 * Manages tracked project folders, active selection, global/per-folder IDE settings,
 * custom IDEs, and automatic persistence via `workspace-storage`.
 */
export const useProjectStore = create<ProjectStoreState>((set, get) => ({
  ...createInitialState(),

  hydrate: async () => {
    const persisted = await loadWorkspace();
    if (!persisted) {
      if (isDevWorkspaceMode()) {
        const demo = createDevDemoWorkspace();
        persistCurrentState({
          projects: demo.projects,
          defaultIde: demo.defaultIde,
          customIdes: demo.customIdes,
          groups: demo.groups ?? [],
        });
        set({
          projects: demo.projects,
          groups: demo.groups ?? [],
          defaultIde: demo.defaultIde,
          customIdes: demo.customIdes,
          selectedProjectId: demo.projects[0]?.id ?? null,
          selectedGroupId: null,
          isHydrated: true,
        });
        return;
      }

      set({ isHydrated: true });
      return;
    }

    set({
      projects: persisted.projects,
      groups: persisted.groups ?? [],
      defaultIde: persisted.defaultIde,
      customIdes: persisted.customIdes,
      selectedProjectId: persisted.projects[0]?.id ?? null,
      selectedGroupId: null,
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
      set({ selectedProjectId: existing.id, selectedGroupId: null });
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
        customIdes: state.customIdes,
        groups: state.groups,
      });
      return {
        projects: nextProjects,
        selectedProjectId: newProject.id,
        selectedGroupId: null,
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
      const nextGroups = state.groups.map((group) =>
        group.projectIds.includes(id)
          ? {
              ...group,
              projectIds: group.projectIds.filter((pid) => pid !== id),
            }
          : group,
      );
      let nextSelectedId = state.selectedProjectId;

      if (state.selectedProjectId === id) {
        // Select the item that shifted into this slot, or fall back to the previous item.
        nextSelectedId =
          nextProjects[index]?.id ?? nextProjects[index - 1]?.id ?? null;
      }

      persistCurrentState({
        projects: nextProjects,
        defaultIde: state.defaultIde,
        customIdes: state.customIdes,
        groups: nextGroups,
      });

      return {
        projects: nextProjects,
        groups: nextGroups,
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
          customIdes: state.customIdes,
          groups: state.groups,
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
        customIdes: state.customIdes,
        groups: state.groups,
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
      return exists ? { selectedProjectId: id, selectedGroupId: null } : state;
    });
  },

  addGroup: (input) => {
    const trimmedName = input.name.trim();
    if (!trimmedName) {
      throw new Error("Group name cannot be empty.");
    }

    const validProjectIds = new Set(get().projects.map((p) => p.id));
    const uniqueProjectIds = Array.from(
      new Set((input.projectIds ?? []).filter((pid) => validProjectIds.has(pid))),
    );

    const newGroup: ProjectGroup = {
      id: generateGroupId(),
      name: trimmedName,
      projectIds: uniqueProjectIds,
      ...(input.defaultIde !== undefined ? { defaultIde: input.defaultIde } : {}),
    };

    set((state) => {
      const nextGroups = [...state.groups, newGroup];
      persistCurrentState({
        projects: state.projects,
        defaultIde: state.defaultIde,
        customIdes: state.customIdes,
        groups: nextGroups,
      });
      return {
        groups: nextGroups,
        selectedGroupId: newGroup.id,
        selectedProjectId: null,
      };
    });

    return newGroup;
  },

  updateGroup: (id, updates) => {
    if (updates.name !== undefined && !updates.name.trim()) {
      throw new Error("Group name cannot be empty.");
    }

    set((state) => {
      let changed = false;
      const validProjectIds = new Set(state.projects.map((p) => p.id));

      const nextGroups = state.groups.map((group) => {
        if (group.id !== id) {
          return group;
        }
        changed = true;

        const updated: ProjectGroup = {
          ...group,
          name: updates.name !== undefined ? updates.name.trim() : group.name,
          projectIds:
            updates.projectIds !== undefined
              ? Array.from(
                  new Set(
                    updates.projectIds.filter((pid) => validProjectIds.has(pid)),
                  ),
                )
              : group.projectIds,
        };

        if ("defaultIde" in updates) {
          if (updates.defaultIde === undefined) {
            delete updated.defaultIde;
          } else {
            updated.defaultIde = updates.defaultIde;
          }
        }

        return updated;
      });

      if (!changed) {
        return state;
      }

      persistCurrentState({
        projects: state.projects,
        defaultIde: state.defaultIde,
        customIdes: state.customIdes,
        groups: nextGroups,
      });

      return { groups: nextGroups };
    });
  },

  removeGroup: (id) => {
    set((state) => {
      const exists = state.groups.some((group) => group.id === id);
      if (!exists) {
        return state;
      }

      const nextGroups = state.groups.filter((group) => group.id !== id);
      const wasSelected = state.selectedGroupId === id;

      persistCurrentState({
        projects: state.projects,
        defaultIde: state.defaultIde,
        customIdes: state.customIdes,
        groups: nextGroups,
      });

      return {
        groups: nextGroups,
        selectedGroupId: wasSelected ? null : state.selectedGroupId,
        selectedProjectId: wasSelected
          ? (state.projects[0]?.id ?? null)
          : state.selectedProjectId,
      };
    });
  },

  addProjectToGroup: (groupId, projectId) => {
    set((state) => {
      if (!state.projects.some((p) => p.id === projectId)) {
        return state;
      }
      let changed = false;
      const nextGroups = state.groups.map((group) => {
        if (group.id !== groupId || group.projectIds.includes(projectId)) {
          return group;
        }
        changed = true;
        return { ...group, projectIds: [...group.projectIds, projectId] };
      });

      if (!changed) {
        return state;
      }

      persistCurrentState({
        projects: state.projects,
        defaultIde: state.defaultIde,
        customIdes: state.customIdes,
        groups: nextGroups,
      });

      return { groups: nextGroups };
    });
  },

  removeProjectFromGroup: (groupId, projectId) => {
    set((state) => {
      let changed = false;
      const nextGroups = state.groups.map((group) => {
        if (group.id !== groupId || !group.projectIds.includes(projectId)) {
          return group;
        }
        changed = true;
        return {
          ...group,
          projectIds: group.projectIds.filter((pid) => pid !== projectId),
        };
      });

      if (!changed) {
        return state;
      }

      persistCurrentState({
        projects: state.projects,
        defaultIde: state.defaultIde,
        customIdes: state.customIdes,
        groups: nextGroups,
      });

      return { groups: nextGroups };
    });
  },

  moveProjectToGroup: (
    projectId,
    targetGroupId,
    sourceGroupId = null,
    copy = false,
  ) => {
    set((state) => {
      if (!state.projects.some((p) => p.id === projectId)) {
        return state;
      }
      if (!state.groups.some((g) => g.id === targetGroupId)) {
        return state;
      }

      let changed = false;
      const nextGroups = state.groups.map((group) => {
        if (group.id === targetGroupId) {
          if (group.projectIds.includes(projectId)) {
            return group;
          }
          changed = true;
          return { ...group, projectIds: [...group.projectIds, projectId] };
        }

        if (
          !copy &&
          sourceGroupId &&
          group.id === sourceGroupId &&
          sourceGroupId !== targetGroupId &&
          group.projectIds.includes(projectId)
        ) {
          changed = true;
          return {
            ...group,
            projectIds: group.projectIds.filter((pid) => pid !== projectId),
          };
        }

        return group;
      });

      if (!changed) {
        return state;
      }

      persistCurrentState({
        projects: state.projects,
        defaultIde: state.defaultIde,
        customIdes: state.customIdes,
        groups: nextGroups,
      });

      return { groups: nextGroups };
    });
  },

  reorderProjects: (fromProjectId, toProjectId) => {
    if (fromProjectId === toProjectId) {
      return;
    }

    set((state) => {
      const fromIndex = state.projects.findIndex((p) => p.id === fromProjectId);
      const toIndex = state.projects.findIndex((p) => p.id === toProjectId);
      if (fromIndex === -1 || toIndex === -1) {
        return state;
      }

      const nextProjects = [...state.projects];
      const [moved] = nextProjects.splice(fromIndex, 1);
      nextProjects.splice(toIndex, 0, moved);

      persistCurrentState({
        projects: nextProjects,
        defaultIde: state.defaultIde,
        customIdes: state.customIdes,
        groups: state.groups,
      });

      return { projects: nextProjects };
    });
  },

  reorderGroups: (fromGroupId, toGroupId) => {
    if (fromGroupId === toGroupId) {
      return;
    }

    set((state) => {
      const fromIndex = state.groups.findIndex((g) => g.id === fromGroupId);
      const toIndex = state.groups.findIndex((g) => g.id === toGroupId);
      if (fromIndex === -1 || toIndex === -1) {
        return state;
      }

      const nextGroups = [...state.groups];
      const [moved] = nextGroups.splice(fromIndex, 1);
      nextGroups.splice(toIndex, 0, moved);

      persistCurrentState({
        projects: state.projects,
        defaultIde: state.defaultIde,
        customIdes: state.customIdes,
        groups: nextGroups,
      });

      return { groups: nextGroups };
    });
  },

  selectGroup: (id) => {
    set((state) => {
      if (id === null) {
        return { selectedGroupId: null };
      }
      const exists = state.groups.some((group) => group.id === id);
      return exists ? { selectedGroupId: id, selectedProjectId: null } : state;
    });
  },

  setDefaultIde: (ide) => {
    set((state) => {
      persistCurrentState({
        projects: state.projects,
        defaultIde: ide,
        customIdes: state.customIdes,
        groups: state.groups,
      });
      return { defaultIde: ide };
    });
  },

  addCustomIde: (input) => {
    const trimmedName = input.name.trim();
    if (!trimmedName) {
      throw new Error("Editor name cannot be empty.");
    }

    const commandError = validateIdeCommandInput(input.command);
    if (commandError) {
      throw new Error(commandError);
    }

    const trimmedCommand = input.command.trim();
    const trimmedMacosApp = input.macosAppName?.trim();

    const newIde: CustomIdeDefinition = {
      id: generateCustomIdeId(
        trimmedName,
        get().customIdes.map((ide) => ide.id),
      ),
      name: trimmedName,
      command: trimmedCommand,
      ...(trimmedMacosApp ? { macosAppName: trimmedMacosApp } : {}),
    };

    set((state) => {
      const nextCustomIdes = [...state.customIdes, newIde];
      persistCurrentState({
        projects: state.projects,
        defaultIde: state.defaultIde,
        customIdes: nextCustomIdes,
        groups: state.groups,
      });
      return { customIdes: nextCustomIdes };
    });

    return newIde;
  },

  updateCustomIde: (id, updates) => {
    if (updates.name !== undefined && !updates.name.trim()) {
      throw new Error("Editor name cannot be empty.");
    }

    if (updates.command !== undefined) {
      const commandError = validateIdeCommandInput(updates.command);
      if (commandError) {
        throw new Error(commandError);
      }
    }

    set((state) => {
      let changed = false;
      const nextCustomIdes = state.customIdes.map((ide) => {
        if (ide.id !== id) {
          return ide;
        }
        changed = true;

        const updated: CustomIdeDefinition = {
          ...ide,
          name: updates.name !== undefined ? updates.name.trim() : ide.name,
          command:
            updates.command !== undefined ? updates.command.trim() : ide.command,
        };

        if ("macosAppName" in updates) {
          const trimmedMacosApp = updates.macosAppName?.trim();
          if (trimmedMacosApp) {
            updated.macosAppName = trimmedMacosApp;
          } else {
            delete updated.macosAppName;
          }
        }

        return updated;
      });

      if (!changed) {
        return state;
      }

      persistCurrentState({
        projects: state.projects,
        defaultIde: state.defaultIde,
        customIdes: nextCustomIdes,
        groups: state.groups,
      });

      return { customIdes: nextCustomIdes };
    });
  },

  removeCustomIde: (id) => {
    set((state) => {
      const exists = state.customIdes.some((ide) => ide.id === id);
      if (!exists) {
        return state;
      }

      const nextCustomIdes = state.customIdes.filter((ide) => ide.id !== id);
      const nextDefaultIde =
        state.defaultIde === id ? DEFAULT_GLOBAL_IDE : state.defaultIde;
      const nextProjects = state.projects.map((project) => {
        if (project.defaultIde !== id) {
          return project;
        }
        const cleaned = { ...project };
        delete cleaned.defaultIde;
        return cleaned;
      });
      const nextGroups = state.groups.map((group) => {
        if (group.defaultIde !== id) {
          return group;
        }
        const cleaned = { ...group };
        delete cleaned.defaultIde;
        return cleaned;
      });

      persistCurrentState({
        projects: nextProjects,
        defaultIde: nextDefaultIde,
        customIdes: nextCustomIdes,
        groups: nextGroups,
      });

      return {
        customIdes: nextCustomIdes,
        defaultIde: nextDefaultIde,
        projects: nextProjects,
        groups: nextGroups,
      };
    });
  },

  importWorkspace: (backup, mode) => {
    const state = get();
    const { nextState, summary } = applyWorkspaceBackup(
      {
        projects: state.projects,
        defaultIde: state.defaultIde,
        customIdes: state.customIdes,
        groups: state.groups,
      },
      backup,
      mode,
    );

    const nextGroups = nextState.groups ?? [];
    const stillSelectedProject = nextState.projects.some(
      (project) => project.id === state.selectedProjectId,
    );
    const stillSelectedGroup = nextGroups.some(
      (group) => group.id === state.selectedGroupId,
    );

    persistCurrentState({
      projects: nextState.projects,
      defaultIde: nextState.defaultIde,
      customIdes: nextState.customIdes,
      groups: nextGroups,
    });
    set({
      projects: nextState.projects,
      defaultIde: nextState.defaultIde,
      customIdes: nextState.customIdes,
      groups: nextGroups,
      selectedGroupId: stillSelectedGroup ? state.selectedGroupId : null,
      selectedProjectId: stillSelectedGroup
        ? null
        : stillSelectedProject
          ? state.selectedProjectId
          : (nextState.projects[0]?.id ?? null),
    });

    return summary;
  },

  setProjects: (projects) => {
    set((state) => {
      const normalized = projects.map((project) => ({
        ...project,
        path: normalizeProjectPath(project.path),
      }));
      const validIds = new Set(normalized.map((p) => p.id));
      const nextGroups = state.groups.map((group) => ({
        ...group,
        projectIds: group.projectIds.filter((pid) => validIds.has(pid)),
      }));
      const stillSelected = normalized.some(
        (project) => project.id === state.selectedProjectId,
      );
      persistCurrentState({
        projects: normalized,
        defaultIde: state.defaultIde,
        customIdes: state.customIdes,
        groups: nextGroups,
      });
      return {
        projects: normalized,
        groups: nextGroups,
        selectedProjectId: state.selectedGroupId
          ? null
          : stillSelected
            ? state.selectedProjectId
            : (normalized[0]?.id ?? null),
      };
    });
  },

  resetToDevDemoWorkspace: () => {
    const demo = createDevDemoWorkspace();
    persistCurrentState({
      projects: demo.projects,
      defaultIde: demo.defaultIde,
      customIdes: demo.customIdes,
      groups: demo.groups ?? [],
    });
    set({
      projects: demo.projects,
      groups: demo.groups ?? [],
      defaultIde: demo.defaultIde,
      customIdes: demo.customIdes,
      selectedProjectId: demo.projects[0]?.id ?? null,
      selectedGroupId: null,
      isHydrated: true,
    });
  },

  reset: () => {
    set(createInitialState());
  },
}));
