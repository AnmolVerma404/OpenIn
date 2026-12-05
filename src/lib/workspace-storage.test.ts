import { describe, expect, it } from "vitest";
import { loadWorkspace, saveWorkspace } from "./workspace-storage";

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
});
