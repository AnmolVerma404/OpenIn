import { describe, expect, it } from "vitest";
import { createDevDemoWorkspace } from "./dev-demo-workspace";
import {
  getWorkspaceStorageConfig,
  isDevWorkspaceMode,
  loadWorkspace,
  saveWorkspace,
} from "./workspace-storage";

describe("workspace-storage", () => {
  it("returns null when no workspace is persisted yet", async () => {
    expect(await loadWorkspace()).toBeNull();
  });

  it("persists and reloads projects, defaultIde, and customIdes via localStorage fallback", async () => {
    await saveWorkspace({
      defaultIde: "custom-windsurf",
      customIdes: [
        {
          id: "custom-windsurf",
          name: "Windsurf",
          command: "windsurf",
          macosAppName: "Windsurf",
        },
      ],
      projects: [
        {
          id: "p1",
          name: "OpenIn",
          path: "D:\\Code\\OpenIn\\",
          defaultIde: "custom-windsurf",
          pinned: true,
        },
      ],
    });

    const loaded = await loadWorkspace();
    expect(loaded).toEqual({
      defaultIde: "custom-windsurf",
      customIdes: [
        {
          id: "custom-windsurf",
          name: "Windsurf",
          command: "windsurf",
          macosAppName: "Windsurf",
        },
      ],
      projects: [
        {
          id: "p1",
          name: "OpenIn",
          path: "D:\\Code\\OpenIn",
          defaultIde: "custom-windsurf",
          pinned: true,
        },
      ],
      groups: [],
    });
  });

  it("sanitizes corrupted entries, unsafe custom commands, and invalid IDE identifiers", async () => {
    window.localStorage.setItem(
      "openin-workspace",
      JSON.stringify({
        defaultIde: "unknown-editor",
        customIdes: [
          { id: "custom-subl", name: "Sublime Text", command: "subl" },
          { id: "custom-bad", name: "Bad", command: "subl; rm -rf /" },
          { id: "vscode", name: "Shadow", command: "code" },
          null,
        ],
        projects: [
          { id: "valid", name: "App", path: "/srv/app/", defaultIde: "invalid" },
          { id: "with-custom", name: "Web", path: "/srv/web", defaultIde: "custom-subl" },
          { id: "", name: "Bad", path: "/bad" },
          null,
        ],
      }),
    );

    const loaded = await loadWorkspace();
    expect(loaded).toEqual({
      defaultIde: "vscode",
      customIdes: [{ id: "custom-subl", name: "Sublime Text", command: "subl" }],
      projects: [
        { id: "valid", name: "App", path: "/srv/app" },
        { id: "with-custom", name: "Web", path: "/srv/web", defaultIde: "custom-subl" },
      ],
      groups: [],
    });
  });

  it("persists and sanitizes workspace groups, pruning unknown project IDs", async () => {
    await saveWorkspace({
      defaultIde: "vscode",
      customIdes: [],
      projects: [{ id: "p1", name: "API", path: "/srv/api" }],
      groups: [
        {
          id: "g1",
          name: "Core Stack",
          projectIds: ["p1", "missing-id", "p1"],
          defaultIde: "cursor",
        },
      ],
    });

    const loaded = await loadWorkspace();
    expect(loaded?.groups).toEqual([
      {
        id: "g1",
        name: "Core Stack",
        projectIds: ["p1"],
        defaultIde: "cursor",
      },
    ]);
  });

  it("isolates dev storage from production storage and builds generic demo seed data", async () => {
    expect(isDevWorkspaceMode({ DEV: true, MODE: "development" })).toBe(true);
    expect(isDevWorkspaceMode({ DEV: true, MODE: "test" })).toBe(false);
    expect(isDevWorkspaceMode({ DEV: false, MODE: "production" })).toBe(false);

    expect(getWorkspaceStorageConfig(true)).toEqual({
      tauriStoreFile: "workspace.dev.json",
      localStorageKey: "openin-workspace-dev",
    });
    expect(getWorkspaceStorageConfig(false)).toEqual({
      tauriStoreFile: "workspace.json",
      localStorageKey: "openin-workspace",
    });

    await saveWorkspace(
      {
        defaultIde: "vscode",
        customIdes: [],
        projects: [{ id: "prod-1", name: "Real App", path: "/Users/dev/real" }],
        groups: [],
      },
      false,
    );

    const demo = createDevDemoWorkspace("Windows");
    expect(demo.groups).toHaveLength(1);
    expect(demo.groups?.[0].name).toBe("Test Group 1");
    expect(demo.projects.map((p) => p.name)).toEqual([
      "Folder 1",
      "Folder 2",
      "Folder 3",
      "Folder 4",
    ]);
    expect(demo.projects[0].path).toBe("C:\\Projects\\Folder 1");

    await saveWorkspace(demo, true);

    const prodLoaded = await loadWorkspace(false);
    const devLoaded = await loadWorkspace(true);
    expect(prodLoaded?.projects.map((p) => p.name)).toEqual(["Real App"]);
    expect(devLoaded?.projects.map((p) => p.name)).toEqual([
      "Folder 1",
      "Folder 2",
      "Folder 3",
      "Folder 4",
    ]);
    expect(devLoaded?.groups?.[0].name).toBe("Test Group 1");
  });

  it("persists and sanitizes lastSelection for projects and groups, dropping stale IDs", async () => {
    await saveWorkspace({
      defaultIde: "vscode",
      customIdes: [],
      projects: [
        { id: "p1", name: "Folder 1", path: "/Users/dev/folder-1" },
        { id: "p2", name: "Folder 2", path: "/Users/dev/folder-2" },
      ],
      groups: [{ id: "g1", name: "Group 1", projectIds: ["p1"] }],
      lastSelection: { kind: "project", id: "p2" },
    });

    expect((await loadWorkspace())?.lastSelection).toEqual({
      kind: "project",
      id: "p2",
    });

    await saveWorkspace({
      defaultIde: "vscode",
      customIdes: [],
      projects: [{ id: "p1", name: "Folder 1", path: "/Users/dev/folder-1" }],
      groups: [{ id: "g1", name: "Group 1", projectIds: ["p1"] }],
      lastSelection: { kind: "group", id: "g1" },
    });

    expect((await loadWorkspace())?.lastSelection).toEqual({
      kind: "group",
      id: "g1",
    });

    // Dangling selection pointing to a removed project is stripped on load
    window.localStorage.setItem(
      "openin-workspace",
      JSON.stringify({
        defaultIde: "vscode",
        customIdes: [],
        projects: [{ id: "p1", name: "Folder 1", path: "/Users/dev/folder-1" }],
        groups: [],
        lastSelection: { kind: "project", id: "deleted-id" },
      }),
    );

    const loaded = await loadWorkspace();
    expect(loaded?.lastSelection).toBeUndefined();
  });
});
