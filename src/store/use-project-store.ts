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
  detectGitRemotes,
  getGitLinks,
  mergeDetectedGitLinks,
  sanitizeProjectLinks,
} from "@/lib/git-remotes";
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
  type PersistedSelection,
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
  ProjectLink,
  ProjectUpdate,
} from "@/types/project";

export interface GitRepoDetectionResult {
  status: "preview" | "unchanged" | "updated" | "cleared" | "not-found";
  links: ProjectLink[];
  message: string;
}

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
  /** Scan a project's folder for Git remotes and update its stored Git links. */
  detectProjectGitLinks: (id: string) => Promise<GitRepoDetectionResult>;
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

function buildPersistedSelection(
  selectedProjectId: string | null,
  selectedGroupId: string | null,
): PersistedSelection | null {
  if (selectedGroupId) {
    return { kind: "group", id: selectedGroupId };
  }
  if (selectedProjectId) {
    return { kind: "project", id: selectedProjectId };
  }
  return null;
}

function persistCurrentState(
  state: Pick<
    ProjectStoreState,
    | "projects"
    | "defaultIde"
    | "customIdes"
    | "groups"
    | "selectedProjectId"
    | "selectedGroupId"
  >,
) {
  void saveWorkspace({
    projects: state.projects,
    defaultIde: state.defaultIde,
    customIdes: state.customIdes,
    groups: state.groups,
    lastSelection: buildPersistedSelection(
      state.selectedProjectId,
      state.selectedGroupId,
    ),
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
        const initialProjectId = demo.projects[0]?.id ?? null;
        persistCurrentState({
          projects: demo.projects,
          defaultIde: demo.defaultIde,
          customIdes: demo.customIdes,
          groups: demo.groups ?? [],
          selectedProjectId: initialProjectId,
          selectedGroupId: null,
        });
        set({
          projects: demo.projects,
          groups: demo.groups ?? [],
          defaultIde: demo.defaultIde,
          customIdes: demo.customIdes,
          selectedProjectId: initialProjectId,
          selectedGroupId: null,
          isHydrated: true,
        });
        return;
      }

      set({ isHydrated: true });
      return;
    }

    const groups = persisted.groups ?? [];
    const lastSelection = persisted.lastSelection;
    let selectedProjectId: string | null = persisted.projects[0]?.id ?? null;
    let selectedGroupId: string | null = null;

    if (
      lastSelection?.kind === "group" &&
      groups.some((group) => group.id === lastSelection.id)
    ) {
      selectedGroupId = lastSelection.id;
      selectedProjectId = null;
    } else if (
      lastSelection?.kind === "project" &&
      persisted.projects.some((project) => project.id === lastSelection.id)
    ) {
      selectedProjectId = lastSelection.id;
      selectedGroupId = null;
    }

    set({
      projects: persisted.projects,
      groups,
      defaultIde: persisted.defaultIde,
      customIdes: persisted.customIdes,
      selectedProjectId,
      selectedGroupId,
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
      set((state) => {
        if (
          state.selectedProjectId === existing.id &&
          state.selectedGroupId === null
        ) {
          return state;
        }
        persistCurrentState({
          projects: state.projects,
          defaultIde: state.defaultIde,
          customIdes: state.customIdes,
          groups: state.groups,
          selectedProjectId: existing.id,
          selectedGroupId: null,
        });
        return { selectedProjectId: existing.id, selectedGroupId: null };
      });
      return existing;
    }

    const trimmedName = input.name?.trim();
    const initialLinks = sanitizeProjectLinks(input.links);
    const newProject: Project = {
      id: generateProjectId(),
      name: trimmedName || extractFolderName(normalizedPath),
      path: normalizedPath,
      ...(input.defaultIde !== undefined ? { defaultIde: input.defaultIde } : {}),
      ...(initialLinks.length > 0 ? { links: initialLinks } : {}),
    };

    set((state) => {
      const nextProjects = [...state.projects, newProject];
      persistCurrentState({
        projects: nextProjects,
        defaultIde: state.defaultIde,
        customIdes: state.customIdes,
        groups: state.groups,
        selectedProjectId: newProject.id,
        selectedGroupId: null,
      });
      return {
        projects: nextProjects,
        selectedProjectId: newProject.id,
        selectedGroupId: null,
      };
    });

    if (initialLinks.length === 0) {
      void get()
        .detectProjectGitLinks(newProject.id)
        .catch(() => {
          // Ignore background detection failures when adding non-repo or preview folders.
        });
    }

    return newProject;
  },

  detectProjectGitLinks: async (id) => {
    const target = get().projects.find((project) => project.id === id);
    if (!target) {
      return {
        status: "not-found",
        links: [],
        message: "Project not found.",
      };
    }

    const scan = await detectGitRemotes(target.path);
    const latest = get().projects.find((project) => project.id === id);
    if (!latest || latest.path !== target.path) {
      return {
        status: "not-found",
        links: [],
        message: "Project is no longer available.",
      };
    }

    const existingGitLinks = getGitLinks(latest);
    if (scan.mode === "preview") {
      return {
        status: "preview",
        links: existingGitLinks,
        message:
          "Preview mode: Git repository detection runs inside the Tauri desktop app.",
      };
    }

    const detected = scan.links;
    const prevGitSerialized = JSON.stringify(existingGitLinks);
    const nextGitSerialized = JSON.stringify(detected);

    if (detected.length === 0) {
      if (existingGitLinks.length > 0) {
        const merged = mergeDetectedGitLinks(latest.links, []);
        get().updateProject(id, {
          links: merged.length > 0 ? merged : undefined,
        });
        return {
          status: "cleared",
          links: [],
          message:
            "No Git repository found in this folder — cleared previously saved Git remotes.",
        };
      }
      return {
        status: "not-found",
        links: [],
        message: "No Git repository remotes found in this folder.",
      };
    }

    if (prevGitSerialized === nextGitSerialized) {
      const label =
        detected.length === 1
          ? `${detected[0].label} repository`
          : `${detected.length} Git remotes`;
      return {
        status: "unchanged",
        links: detected,
        message: `Git repository is already up to date (${label}).`,
      };
    }

    const merged = mergeDetectedGitLinks(latest.links, detected);
    get().updateProject(id, {
      links: merged.length > 0 ? merged : undefined,
    });

    return {
      status: "updated",
      links: detected,
      message:
        detected.length === 1
          ? `Detected ${detected[0].label} repository.`
          : `Detected ${detected.length} Git repository remotes.`,
    };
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
        selectedProjectId: nextSelectedId,
        selectedGroupId: state.selectedGroupId,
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

        if ("links" in updates) {
          const sanitizedLinks = sanitizeProjectLinks(updates.links);
          if (sanitizedLinks.length > 0) {
            updated.links = sanitizedLinks;
          } else {
            delete updated.links;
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
          selectedProjectId: state.selectedProjectId,
          selectedGroupId: state.selectedGroupId,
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
        selectedProjectId: state.selectedProjectId,
        selectedGroupId: state.selectedGroupId,
      });

      return { projects: nextProjects };
    });
  },

  selectProject: (id) => {
    set((state) => {
      if (id === null) {
        if (state.selectedProjectId === null) {
          return state;
        }
        persistCurrentState({
          projects: state.projects,
          defaultIde: state.defaultIde,
          customIdes: state.customIdes,
          groups: state.groups,
          selectedProjectId: null,
          selectedGroupId: state.selectedGroupId,
        });
        return { selectedProjectId: null };
      }
      const exists = state.projects.some((project) => project.id === id);
      if (!exists) {
        return state;
      }
      if (state.selectedProjectId === id && state.selectedGroupId === null) {
        return state;
      }
      persistCurrentState({
        projects: state.projects,
        defaultIde: state.defaultIde,
        customIdes: state.customIdes,
        groups: state.groups,
        selectedProjectId: id,
        selectedGroupId: null,
      });
      return { selectedProjectId: id, selectedGroupId: null };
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
        selectedProjectId: null,
        selectedGroupId: newGroup.id,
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
        selectedProjectId: state.selectedProjectId,
        selectedGroupId: state.selectedGroupId,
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
      const nextSelectedGroupId = wasSelected ? null : state.selectedGroupId;
      const nextSelectedProjectId = wasSelected
        ? (state.projects[0]?.id ?? null)
        : state.selectedProjectId;

      persistCurrentState({
        projects: state.projects,
        defaultIde: state.defaultIde,
        customIdes: state.customIdes,
        groups: nextGroups,
        selectedProjectId: nextSelectedProjectId,
        selectedGroupId: nextSelectedGroupId,
      });

      return {
        groups: nextGroups,
        selectedGroupId: nextSelectedGroupId,
        selectedProjectId: nextSelectedProjectId,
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
        selectedProjectId: state.selectedProjectId,
        selectedGroupId: state.selectedGroupId,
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
        selectedProjectId: state.selectedProjectId,
        selectedGroupId: state.selectedGroupId,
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
        selectedProjectId: state.selectedProjectId,
        selectedGroupId: state.selectedGroupId,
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
        selectedProjectId: state.selectedProjectId,
        selectedGroupId: state.selectedGroupId,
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
        selectedProjectId: state.selectedProjectId,
        selectedGroupId: state.selectedGroupId,
      });

      return { groups: nextGroups };
    });
  },

  selectGroup: (id) => {
    set((state) => {
      if (id === null) {
        if (state.selectedGroupId === null) {
          return state;
        }
        persistCurrentState({
          projects: state.projects,
          defaultIde: state.defaultIde,
          customIdes: state.customIdes,
          groups: state.groups,
          selectedProjectId: state.selectedProjectId,
          selectedGroupId: null,
        });
        return { selectedGroupId: null };
      }
      const exists = state.groups.some((group) => group.id === id);
      if (!exists) {
        return state;
      }
      if (state.selectedGroupId === id && state.selectedProjectId === null) {
        return state;
      }
      persistCurrentState({
        projects: state.projects,
        defaultIde: state.defaultIde,
        customIdes: state.customIdes,
        groups: state.groups,
        selectedProjectId: null,
        selectedGroupId: id,
      });
      return { selectedGroupId: id, selectedProjectId: null };
    });
  },

  setDefaultIde: (ide) => {
    set((state) => {
      persistCurrentState({
        projects: state.projects,
        defaultIde: ide,
        customIdes: state.customIdes,
        groups: state.groups,
        selectedProjectId: state.selectedProjectId,
        selectedGroupId: state.selectedGroupId,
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
        selectedProjectId: state.selectedProjectId,
        selectedGroupId: state.selectedGroupId,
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
        selectedProjectId: state.selectedProjectId,
        selectedGroupId: state.selectedGroupId,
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
        selectedProjectId: state.selectedProjectId,
        selectedGroupId: state.selectedGroupId,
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
    const nextSelectedGroupId = stillSelectedGroup
      ? state.selectedGroupId
      : null;
    const nextSelectedProjectId = stillSelectedGroup
      ? null
      : stillSelectedProject
        ? state.selectedProjectId
        : (nextState.projects[0]?.id ?? null);

    persistCurrentState({
      projects: nextState.projects,
      defaultIde: nextState.defaultIde,
      customIdes: nextState.customIdes,
      groups: nextGroups,
      selectedProjectId: nextSelectedProjectId,
      selectedGroupId: nextSelectedGroupId,
    });
    set({
      projects: nextState.projects,
      defaultIde: nextState.defaultIde,
      customIdes: nextState.customIdes,
      groups: nextGroups,
      selectedGroupId: nextSelectedGroupId,
      selectedProjectId: nextSelectedProjectId,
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
      const nextSelectedProjectId = state.selectedGroupId
        ? null
        : stillSelected
          ? state.selectedProjectId
          : (normalized[0]?.id ?? null);

      persistCurrentState({
        projects: normalized,
        defaultIde: state.defaultIde,
        customIdes: state.customIdes,
        groups: nextGroups,
        selectedProjectId: nextSelectedProjectId,
        selectedGroupId: state.selectedGroupId,
      });
      return {
        projects: normalized,
        groups: nextGroups,
        selectedProjectId: nextSelectedProjectId,
      };
    });
  },

  resetToDevDemoWorkspace: () => {
    const demo = createDevDemoWorkspace();
    const initialProjectId = demo.projects[0]?.id ?? null;
    persistCurrentState({
      projects: demo.projects,
      defaultIde: demo.defaultIde,
      customIdes: demo.customIdes,
      groups: demo.groups ?? [],
      selectedProjectId: initialProjectId,
      selectedGroupId: null,
    });
    set({
      projects: demo.projects,
      groups: demo.groups ?? [],
      defaultIde: demo.defaultIde,
      customIdes: demo.customIdes,
      selectedProjectId: initialProjectId,
      selectedGroupId: null,
      isHydrated: true,
    });
  },

  reset: () => {
    set(createInitialState());
  },
}));
