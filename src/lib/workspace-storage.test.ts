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
    });
  });
});
