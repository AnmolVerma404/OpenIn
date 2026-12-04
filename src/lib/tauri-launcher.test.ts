import { afterEach, describe, expect, it, vi } from "vitest";
import * as tauriCore from "@tauri-apps/api/core";
import { openProjectInIde, testIdeCommand } from "./tauri-launcher";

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
