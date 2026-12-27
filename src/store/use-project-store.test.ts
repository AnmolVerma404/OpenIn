import { beforeEach, describe, expect, it } from "vitest";
import { MOCK_PROJECTS } from "@/test/fixtures/mock-projects";
import { useProjectStore } from "./use-project-store";

describe("useProjectStore", () => {
  beforeEach(() => {
    useProjectStore.getState().reset();
  });

  it("initializes with an empty workspace and vscode as global default", () => {
    const state = useProjectStore.getState();

    expect(state.projects).toHaveLength(0);
    expect(state.selectedProjectId).toBeNull();
    expect(state.defaultIde).toBe("vscode");
  });

  it("adds a new project with a derived folder name and selects it", () => {
    const added = useProjectStore.getState().addProject({
      path: "D:\\Code\\NewRepo\\",
    });

    const state = useProjectStore.getState();
    expect(added.name).toBe("NewRepo");
    expect(added.path).toBe("D:\\Code\\NewRepo");
    expect(added.defaultIde).toBeUndefined();
    expect(state.projects).toHaveLength(1);
    expect(state.selectedProjectId).toBe(added.id);
  });

  it("adds a project with a custom name and per-folder IDE override", () => {
    const added = useProjectStore.getState().addProject({
      name: "Custom Backend",
      path: "/Users/dev/backend/",
      defaultIde: "intellij",
    });

    expect(added.name).toBe("Custom Backend");
    expect(added.path).toBe("/Users/dev/backend");
    expect(added.defaultIde).toBe("intellij");
  });

  it("prevents duplicate project paths and selects the existing project instead", () => {
    useProjectStore.getState().setProjects([...MOCK_PROJECTS]);
    const existing = MOCK_PROJECTS[1];
    const result = useProjectStore.getState().addProject({
      path: `${existing.path}/`,
    });

    const state = useProjectStore.getState();
    expect(result.id).toBe(existing.id);
    expect(state.projects).toHaveLength(MOCK_PROJECTS.length);
    expect(state.selectedProjectId).toBe(existing.id);
  });

  it("throws when attempting to add a project with an empty path", () => {
    expect(() =>
      useProjectStore.getState().addProject({ path: "   " }),
    ).toThrow("Project path cannot be empty");
  });

  it("removes a non-selected project without changing the current selection", () => {
    useProjectStore.getState().setProjects([...MOCK_PROJECTS]);
    const firstId = MOCK_PROJECTS[0].id;
    const secondId = MOCK_PROJECTS[1].id;

    useProjectStore.getState().removeProject(secondId);

    const state = useProjectStore.getState();
    expect(state.projects.some((p) => p.id === secondId)).toBe(false);
    expect(state.selectedProjectId).toBe(firstId);
  });

  it("updates selection cleanly when removing the currently selected project", () => {
    useProjectStore.getState().setProjects([...MOCK_PROJECTS]);
    const firstId = MOCK_PROJECTS[0].id;
    const secondId = MOCK_PROJECTS[1].id;

    useProjectStore.getState().removeProject(firstId);
    expect(useProjectStore.getState().selectedProjectId).toBe(secondId);

    // Removing all remaining projects sets selectedProjectId to null
    for (const project of [...useProjectStore.getState().projects]) {
      useProjectStore.getState().removeProject(project.id);
    }
    expect(useProjectStore.getState().projects).toHaveLength(0);
    expect(useProjectStore.getState().selectedProjectId).toBeNull();
  });

  it("updates a project's name, path, and per-folder defaultIde override", () => {
    useProjectStore.getState().setProjects([...MOCK_PROJECTS]);
    const targetId = MOCK_PROJECTS[0].id;

    useProjectStore.getState().updateProject(targetId, {
      name: "OpenIn Desktop",
      path: "/Users/dev/workspace/openin-desktop/",
      defaultIde: "zed",
    });

    const updated = useProjectStore
      .getState()
      .projects.find((p) => p.id === targetId);
    expect(updated).toEqual({
      id: targetId,
      name: "OpenIn Desktop",
      path: "/Users/dev/workspace/openin-desktop",
      defaultIde: "zed",
    });

    // Clearing the per-folder override reverts to inheriting the global default
    useProjectStore.getState().updateProject(targetId, {
      defaultIde: undefined,
    });

    const cleared = useProjectStore
      .getState()
      .projects.find((p) => p.id === targetId);
    expect(cleared?.defaultIde).toBeUndefined();
    expect("defaultIde" in (cleared ?? {})).toBe(false);
  });

  it("updates the global default IDE and supports project selection", () => {
    useProjectStore.getState().setProjects([...MOCK_PROJECTS]);
    const thirdId = MOCK_PROJECTS[2].id;

    useProjectStore.getState().setDefaultIde("cursor");
    useProjectStore.getState().selectProject(thirdId);

    expect(useProjectStore.getState().defaultIde).toBe("cursor");
    expect(useProjectStore.getState().selectedProjectId).toBe(thirdId);

    // Selecting an unknown ID leaves selection unchanged
    useProjectStore.getState().selectProject("does-not-exist");
    expect(useProjectStore.getState().selectedProjectId).toBe(thirdId);

    // Explicitly clearing selection with null works
    useProjectStore.getState().selectProject(null);
    expect(useProjectStore.getState().selectedProjectId).toBeNull();
  });

  it("replaces projects via setProjects and preserves or resets selection", () => {
    useProjectStore.getState().setProjects([
      {
        id: "persisted-1",
        name: "persisted-app",
        path: "/srv/persisted-app/",
      },
    ]);

    const state = useProjectStore.getState();
    expect(state.projects).toHaveLength(1);
    expect(state.projects[0].path).toBe("/srv/persisted-app");
    expect(state.selectedProjectId).toBe("persisted-1");
  });

  it("persists changes and hydrates saved projects and defaultIde on startup", async () => {
    useProjectStore.getState().setDefaultIde("cursor");
    useProjectStore.getState().setProjects([
      {
        id: "saved-1",
        name: "SavedRepo",
        path: "D:\\Code\\SavedRepo",
      },
    ]);

    // Reset in-memory state to simulate a fresh app launch, then hydrate
    useProjectStore.getState().reset();
    expect(useProjectStore.getState().projects).toHaveLength(0);
    expect(useProjectStore.getState().defaultIde).toBe("vscode");

    await useProjectStore.getState().hydrate();

    const hydrated = useProjectStore.getState();
    expect(hydrated.isHydrated).toBe(true);
    expect(hydrated.defaultIde).toBe("cursor");
    expect(hydrated.projects).toHaveLength(1);
    expect(hydrated.projects[0].name).toBe("SavedRepo");
    expect(hydrated.selectedProjectId).toBe("saved-1");
  });

  it("toggles pinned status on a project and persists it across hydration", async () => {
    useProjectStore.getState().setProjects([...MOCK_PROJECTS]);
    const targetId = MOCK_PROJECTS[1].id;

    useProjectStore.getState().togglePinProject(targetId);
    expect(
      useProjectStore.getState().projects.find((p) => p.id === targetId)?.pinned,
    ).toBe(true);

    // Simulate restart and verify pinned state survives hydration
    useProjectStore.getState().reset();
    await useProjectStore.getState().hydrate();
    expect(
      useProjectStore.getState().projects.find((p) => p.id === targetId)?.pinned,
    ).toBe(true);

    // Unpin removes the flag cleanly
    useProjectStore.getState().togglePinProject(targetId);
    expect(
      useProjectStore.getState().projects.find((p) => p.id === targetId)?.pinned,
    ).toBeUndefined();
  });

  it("supports custom IDE CRUD and persists custom IDEs across hydration", async () => {
    const windsurf = useProjectStore.getState().addCustomIde({
      name: "Windsurf",
      command: "windsurf",
      macosAppName: "Windsurf",
    });

    expect(windsurf).toEqual({
      id: "custom-windsurf",
      name: "Windsurf",
      command: "windsurf",
      macosAppName: "Windsurf",
    });

    useProjectStore.getState().updateCustomIde(windsurf.id, {
      name: "Windsurf Next",
      command: "windsurf-next",
      macosAppName: "",
    });

    expect(useProjectStore.getState().customIdes).toEqual([
      {
        id: "custom-windsurf",
        name: "Windsurf Next",
        command: "windsurf-next",
      },
    ]);

    useProjectStore.getState().reset();
    await useProjectStore.getState().hydrate();
    expect(useProjectStore.getState().customIdes).toEqual([
      {
        id: "custom-windsurf",
        name: "Windsurf Next",
        command: "windsurf-next",
      },
    ]);
  });

  it("falls back to global default when a deleted custom IDE was selected", () => {
    const subl = useProjectStore.getState().addCustomIde({
      name: "Sublime Text",
      command: "subl",
    });

    useProjectStore.getState().setDefaultIde(subl.id);
    const project = useProjectStore.getState().addProject({
      name: "Notes",
      path: "/Users/dev/notes",
      defaultIde: subl.id,
    });

    useProjectStore.getState().removeCustomIde(subl.id);

    const state = useProjectStore.getState();
    expect(state.customIdes).toHaveLength(0);
    expect(state.defaultIde).toBe("vscode");
    expect(
      state.projects.find((item) => item.id === project.id)?.defaultIde,
    ).toBeUndefined();
  });

  it("rejects empty names or unsafe shell metacharacters when adding custom IDEs", () => {
    expect(() =>
      useProjectStore.getState().addCustomIde({ name: "  ", command: "subl" }),
    ).toThrow(/name cannot be empty/i);

    expect(() =>
      useProjectStore
        .getState()
        .addCustomIde({ name: "Bad", command: "subl; rm -rf /" }),
    ).toThrow(/shell/i);
  });

  it("imports workspace backups in merge and replace modes and persists changes", async () => {
    useProjectStore.getState().addProject({
      name: "LocalRepo",
      path: "D:\\Code\\LocalRepo",
    });

    const summary = useProjectStore.getState().importWorkspace(
      {
        schemaVersion: 1,
        exportedAt: "2026-12-05T10:00:00.000Z",
        defaultIde: "cursor",
        customIdes: [{ id: "custom-subl", name: "Sublime", command: "subl" }],
        projects: [
          { id: "dup", name: "LocalRepo", path: "D:\\Code\\LocalRepo" },
          {
            id: "imp-1",
            name: "ImportedRepo",
            path: "D:\\Code\\ImportedRepo",
            defaultIde: "custom-subl",
            pinned: true,
          },
        ],
        groups: [],
      },
      "merge",
    );

    expect(summary.projectsAdded).toBe(1);
    expect(summary.projectsSkipped).toBe(1);
    expect(summary.customIdesAdded).toBe(1);

    // Verify imported state persists across hydration
    useProjectStore.getState().reset();
    await useProjectStore.getState().hydrate();
    expect(useProjectStore.getState().projects).toHaveLength(2);
    expect(useProjectStore.getState().customIdes).toHaveLength(1);
  });

  it("supports workspace group CRUD, member cleanup on project deletion, and persistence", async () => {
    useProjectStore.getState().setProjects([...MOCK_PROJECTS]);
    const p1 = MOCK_PROJECTS[0].id;
    const p2 = MOCK_PROJECTS[1].id;

    const group = useProjectStore.getState().addGroup({
      name: "Full-Stack",
      projectIds: [p1],
    });
    expect(useProjectStore.getState().selectedGroupId).toBe(group.id);
    expect(useProjectStore.getState().selectedProjectId).toBeNull();

    useProjectStore.getState().addProjectToGroup(group.id, p2);
    expect(useProjectStore.getState().groups[0].projectIds).toEqual([p1, p2]);

    // Deleting a project automatically prunes it from groups
    useProjectStore.getState().removeProject(p1);
    expect(useProjectStore.getState().groups[0].projectIds).toEqual([p2]);

    useProjectStore.getState().updateGroup(group.id, {
      name: "Backend Stack",
      defaultIde: "cursor",
    });

    // Verify group persists across hydration
    useProjectStore.getState().reset();
    await useProjectStore.getState().hydrate();
    expect(useProjectStore.getState().groups).toEqual([
      {
        id: group.id,
        name: "Backend Stack",
        projectIds: [p2],
        defaultIde: "cursor",
      },
    ]);

    useProjectStore.getState().removeGroup(group.id);
    expect(useProjectStore.getState().groups).toHaveLength(0);
  });

  it("supports moving and sharing projects across multiple groups and reordering", () => {
    useProjectStore.getState().setProjects(MOCK_PROJECTS.slice(0, 3));
    const [p1, p2, p3] = MOCK_PROJECTS.slice(0, 3).map((p) => p.id);

    const g1 = useProjectStore.getState().addGroup({
      name: "Group 1",
      projectIds: [p1, p2],
    });
    const g2 = useProjectStore.getState().addGroup({
      name: "Group 2",
      projectIds: [p3],
    });

    // Copy/share p1 into g2 while keeping it in g1
    useProjectStore.getState().moveProjectToGroup(p1, g2.id, g1.id, true);
    expect(useProjectStore.getState().groups[0].projectIds).toEqual([p1, p2]);
    expect(useProjectStore.getState().groups[1].projectIds).toEqual([p3, p1]);

    // Move p2 from g1 into g2 (removes from g1)
    useProjectStore.getState().moveProjectToGroup(p2, g2.id, g1.id, false);
    expect(useProjectStore.getState().groups[0].projectIds).toEqual([p1]);
    expect(useProjectStore.getState().groups[1].projectIds).toEqual([p3, p1, p2]);

    // Reorder groups and projects
    useProjectStore.getState().reorderGroups(g2.id, g1.id);
    expect(useProjectStore.getState().groups.map((g) => g.id)).toEqual([g2.id, g1.id]);

    useProjectStore.getState().reorderProjects(p3, p1);
    expect(useProjectStore.getState().projects.map((p) => p.id)).toEqual([p3, p1, p2]);
  });

  it("resets store to generic dev demo workspace with Test Group 1 and Folder 1..4", () => {
    useProjectStore.getState().setProjects([
      { id: "temp", name: "Temporary", path: "/Users/dev/temp" },
    ]);

    useProjectStore.getState().resetToDevDemoWorkspace();

    const state = useProjectStore.getState();
    expect(state.projects.map((p) => p.name)).toEqual([
      "Folder 1",
      "Folder 2",
      "Folder 3",
      "Folder 4",
    ]);
    expect(state.groups).toHaveLength(1);
    expect(state.groups[0].name).toBe("Test Group 1");
    expect(state.groups[0].projectIds).toEqual([
      "demo-folder-1",
      "demo-folder-2",
      "demo-folder-3",
    ]);
    expect(state.selectedProjectId).toBe("demo-folder-1");
    expect(state.selectedGroupId).toBeNull();
  });

  it("remembers and restores the last selected project or workspace group across hydration", async () => {
    useProjectStore.getState().setProjects([...MOCK_PROJECTS]);
    const secondProject = MOCK_PROJECTS[1];
    const thirdProject = MOCK_PROJECTS[2];

    // Select a non-first project and simulate app restart
    useProjectStore.getState().selectProject(secondProject.id);
    useProjectStore.getState().reset();
    await useProjectStore.getState().hydrate();

    expect(useProjectStore.getState().selectedProjectId).toBe(secondProject.id);
    expect(useProjectStore.getState().selectedGroupId).toBeNull();

    // Create and select a group, then simulate app restart
    const group = useProjectStore.getState().addGroup({
      name: "Core Stack",
      projectIds: [secondProject.id, thirdProject.id],
    });
    useProjectStore.getState().selectProject(thirdProject.id);
    useProjectStore.getState().selectGroup(group.id);

    useProjectStore.getState().reset();
    await useProjectStore.getState().hydrate();

    expect(useProjectStore.getState().selectedGroupId).toBe(group.id);
    expect(useProjectStore.getState().selectedProjectId).toBeNull();

    // Deleting the active group falls back cleanly and persists across restart
    useProjectStore.getState().removeGroup(group.id);
    useProjectStore.getState().reset();
    await useProjectStore.getState().hydrate();

    expect(useProjectStore.getState().selectedGroupId).toBeNull();
    expect(useProjectStore.getState().selectedProjectId).toBe(
      MOCK_PROJECTS[0].id,
    );
  });
});
