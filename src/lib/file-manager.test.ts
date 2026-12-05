import { afterEach, describe, expect, it, vi } from "vitest";
import * as tauriCore from "@tauri-apps/api/core";
import {
  getFileManagerActionLabel,
  openFolderInFileManager,
} from "./file-manager";

vi.mock("@tauri-apps/api/core", () => ({
  isTauri: vi.fn(() => false),
  invoke: vi.fn(),
}));

describe("file-manager helper", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns OS-specific labels for Windows, macOS, and Linux", () => {
    expect(getFileManagerActionLabel("Windows")).toBe("Open in File Explorer");
    expect(getFileManagerActionLabel("macOS")).toBe("Reveal in Finder");
    expect(getFileManagerActionLabel("Linux")).toBe("Open in File Manager");
  });

  it("returns preview feedback outside the Tauri desktop runtime", async () => {
    vi.mocked(tauriCore.isTauri).mockReturnValue(false);

    const result = await openFolderInFileManager("D:\\Code\\OpenIn");
    expect(result.mode).toBe("preview");
    expect(result.message).toContain("D:\\Code\\OpenIn");
    expect(tauriCore.invoke).not.toHaveBeenCalled();
  });

  it("invokes Rust open_in_file_manager inside Tauri and surfaces errors", async () => {
    vi.mocked(tauriCore.isTauri).mockReturnValue(true);
    vi.mocked(tauriCore.invoke).mockResolvedValueOnce("Opened in File Explorer");

    const ok = await openFolderInFileManager("D:\\Code\\OpenIn");
    expect(tauriCore.invoke).toHaveBeenCalledWith("open_in_file_manager", {
      path: "D:\\Code\\OpenIn",
    });
    expect(ok).toEqual({
      mode: "opened",
      message: "Opened in File Explorer",
    });

    vi.mocked(tauriCore.invoke).mockRejectedValueOnce(
      "Folder does not exist: D:\\Missing",
    );
    await expect(openFolderInFileManager("D:\\Missing")).rejects.toThrow(
      "Folder does not exist: D:\\Missing",
    );
  });
});
