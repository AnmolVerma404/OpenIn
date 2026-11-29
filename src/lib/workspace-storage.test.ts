import { describe, expect, it } from "vitest";
import { loadWorkspace, saveWorkspace } from "./workspace-storage";

describe("workspace-storage", () => {
  it("returns null when no workspace is persisted yet", async () => {
    expect(await loadWorkspace()).toBeNull();
  });

  it("persists and reloads projects and defaultIde via localStorage fallback", async () => {
    await saveWorkspace({
      defaultIde: "cursor",
      projects: [
        {
          id: "p1",
          name: "OpenIn",
          path: "D:\\Code\\OpenIn\\",
          defaultIde: "vscode",
          pinned: true,
        },
      ],
    });

    const loaded = await loadWorkspace();
    expect(loaded).toEqual({
      defaultIde: "cursor",
      projects: [
        {
          id: "p1",
          name: "OpenIn",
          path: "D:\\Code\\OpenIn",
          defaultIde: "vscode",
          pinned: true,
        },
      ],
    });
  });

  it("sanitizes corrupted entries and invalid IDE identifiers", async () => {
    window.localStorage.setItem(
      "openin-workspace",
      JSON.stringify({
        defaultIde: "unknown-editor",
        projects: [
          { id: "valid", name: "App", path: "/srv/app/", defaultIde: "invalid" },
          { id: "", name: "Bad", path: "/bad" },
          null,
        ],
      }),
    );

    const loaded = await loadWorkspace();
    expect(loaded).toEqual({
      defaultIde: "vscode",
      projects: [{ id: "valid", name: "App", path: "/srv/app" }],
    });
  });
});
