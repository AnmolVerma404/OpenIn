import { afterEach, describe, expect, it, vi } from "vitest";
import * as tauriCore from "@tauri-apps/api/core";
import { openGroupInIde, openProjectInIde, testIdeCommand } from "./tauri-launcher";

vi.mock("@tauri-apps/api/core", () => ({
  isTauri: vi.fn(() => false),
  invoke: vi.fn(),
}));

describe("openProjectInIde", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns preview feedback when running outside Tauri", async () => {
    vi.mocked(tauriCore.isTauri).mockReturnValue(false);

    const result = await openProjectInIde("/Users/dev/openin", "vscode");

    expect(result.mode).toBe("preview");
    expect(result.message).toContain("code /Users/dev/openin");
    expect(tauriCore.invoke).not.toHaveBeenCalled();
  });

  it("invokes the Rust open_in_ide command for built-in IDEs inside Tauri", async () => {
    vi.mocked(tauriCore.isTauri).mockReturnValue(true);
    vi.mocked(tauriCore.invoke).mockResolvedValue("Opened in Cursor");

    const result = await openProjectInIde("D:\\Code\\OpenIn", "cursor");

    expect(tauriCore.invoke).toHaveBeenCalledWith("open_in_ide", {
      path: "D:\\Code\\OpenIn",
      ideId: "cursor",
    });
    expect(result).toEqual({
      mode: "launched",
      message: "Opened in Cursor",
    });
  });

  it("passes custom IDE command metadata when launching a custom IDE inside Tauri", async () => {
    vi.mocked(tauriCore.isTauri).mockReturnValue(true);
    vi.mocked(tauriCore.invoke).mockResolvedValue("Opened in Windsurf");

    const result = await openProjectInIde("D:\\Code\\OpenIn", "custom-windsurf", {
      id: "custom-windsurf",
      name: "Windsurf",
      command: "windsurf",
      macosAppName: "Windsurf",
    });

    expect(tauriCore.invoke).toHaveBeenCalledWith("open_in_ide", {
      path: "D:\\Code\\OpenIn",
      ideId: "custom-windsurf",
      customCommand: "windsurf",
      customName: "Windsurf",
      macosAppName: "Windsurf",
    });
    expect(result).toEqual({
      mode: "launched",
      message: "Opened in Windsurf",
    });
  });

  it("surfaces Rust command errors as readable Error instances", async () => {
    vi.mocked(tauriCore.isTauri).mockReturnValue(true);
    vi.mocked(tauriCore.invoke).mockRejectedValue(
      "Could not find 'webstorm' in your system PATH.",
    );

    await expect(
      openProjectInIde("D:\\Code\\OpenIn", "webstorm"),
    ).rejects.toThrow("Could not find 'webstorm' in your system PATH.");
  });
});

describe("testIdeCommand", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("rejects empty or unsafe shell commands without calling Tauri", async () => {
    vi.mocked(tauriCore.isTauri).mockReturnValue(true);

    const emptyRes = await testIdeCommand("   ");
    expect(emptyRes.ok).toBe(false);

    const unsafeRes = await testIdeCommand("subl && whoami");
    expect(unsafeRes.ok).toBe(false);
    expect(unsafeRes.message).toMatch(/shell/i);
    expect(tauriCore.invoke).not.toHaveBeenCalled();
  });

  it("returns syntax-valid feedback in browser preview mode", async () => {
    vi.mocked(tauriCore.isTauri).mockReturnValue(false);

    const result = await testIdeCommand("windsurf");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("windsurf");
  });

  it("invokes Rust check_ide_command inside Tauri and handles success and failure", async () => {
    vi.mocked(tauriCore.isTauri).mockReturnValue(true);
    vi.mocked(tauriCore.invoke).mockResolvedValue("Found: /usr/local/bin/subl");

    const okResult = await testIdeCommand("subl");
    expect(tauriCore.invoke).toHaveBeenCalledWith("check_ide_command", {
      command: "subl",
    });
    expect(okResult).toEqual({
      ok: true,
      message: "Found: /usr/local/bin/subl",
    });

    vi.mocked(tauriCore.invoke).mockRejectedValue(
      "Could not find 'missing' in your system PATH.",
    );
    const errResult = await testIdeCommand("missing");
    expect(errResult).toEqual({
      ok: false,
      message: "Could not find 'missing' in your system PATH.",
    });
  });
});

describe("openGroupInIde", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("launches every project in the group and aggregates partial failures", async () => {
    vi.mocked(tauriCore.isTauri).mockReturnValue(true);
    vi.mocked(tauriCore.invoke)
      .mockResolvedValueOnce("Opened in VS Code")
      .mockRejectedValueOnce("Folder does not exist: D:\\Code\\Missing");

    const result = await openGroupInIde(
      [
        { id: "p1", name: "Frontend", path: "D:\\Code\\Frontend" },
        { id: "p2", name: "Missing", path: "D:\\Code\\Missing", defaultIde: "cursor" },
      ],
      "vscode",
      [],
    );

    expect(tauriCore.invoke).toHaveBeenCalledTimes(2);
    expect(result.succeeded).toBe(1);
    expect(result.total).toBe(2);
    expect(result.failed).toEqual([
      {
        projectId: "p2",
        projectName: "Missing",
        error: "Folder does not exist: D:\\Code\\Missing",
      },
    ]);
    expect(result.message).toContain("Opened 1 of 2 projects (1 failed: Missing)");
  });

  it("applies group IDE override when specified", async () => {
    vi.mocked(tauriCore.isTauri).mockReturnValue(true);
    vi.mocked(tauriCore.invoke).mockResolvedValue("Opened in Cursor");

    const result = await openGroupInIde(
      [{ id: "p1", name: "API", path: "D:\\Code\\API", defaultIde: "vscode" }],
      "vscode",
      [],
      "cursor",
    );

    expect(tauriCore.invoke).toHaveBeenCalledWith("open_in_ide", {
      path: "D:\\Code\\API",
      ideId: "cursor",
    });
    expect(result.failed).toHaveLength(0);
    expect(result.message).toBe("Opened 1 of 1 project in Cursor.");
  });

  it("launches group projects sequentially so macOS does not coalesce concurrent launches", async () => {
    vi.mocked(tauriCore.isTauri).mockReturnValue(true);

    const events: string[] = [];
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    vi.mocked(tauriCore.invoke)
      .mockImplementationOnce(async (_cmd, payload) => {
        events.push(`start:${(payload as { path: string }).path}`);
        await firstGate;
        events.push(`end:${(payload as { path: string }).path}`);
        return "Opened in VS Code";
      })
      .mockImplementationOnce(async (_cmd, payload) => {
        events.push(`start:${(payload as { path: string }).path}`);
        return "Opened in VS Code";
      });

    const pending = openGroupInIde(
      [
        { id: "p1", name: "Frontend", path: "/Users/dev/frontend" },
        { id: "p2", name: "Backend", path: "/Users/dev/backend" },
      ],
      "vscode",
      [],
    );

    // Wait a microtask and confirm second project has not started before first settles.
    await Promise.resolve();
    expect(events).toEqual(["start:/Users/dev/frontend"]);

    releaseFirst();
    const result = await pending;

    expect(events).toEqual([
      "start:/Users/dev/frontend",
      "end:/Users/dev/frontend",
      "start:/Users/dev/backend",
    ]);
    expect(result.succeeded).toBe(2);
    expect(result.failed).toHaveLength(0);
  });
});
