import { afterEach, describe, expect, it, vi } from "vitest";
import * as tauriCore from "@tauri-apps/api/core";
import { openProjectInIde } from "./tauri-launcher";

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

  it("invokes the Rust open_in_ide command when running inside Tauri", async () => {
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
