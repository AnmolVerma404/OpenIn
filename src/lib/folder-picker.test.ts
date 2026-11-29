import { afterEach, describe, expect, it, vi } from "vitest";
import * as tauriCore from "@tauri-apps/api/core";
import * as tauriDialog from "@tauri-apps/plugin-dialog";
import { pickProjectFolders } from "./folder-picker";

vi.mock("@tauri-apps/api/core", () => ({
  isTauri: vi.fn(() => false),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(),
}));

describe("pickProjectFolders", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("returns an empty array when running outside Tauri", async () => {
    vi.mocked(tauriCore.isTauri).mockReturnValue(false);

    expect(await pickProjectFolders()).toEqual([]);
    expect(tauriDialog.open).not.toHaveBeenCalled();
  });

  it("returns an empty array when the user cancels the folder dialog", async () => {
    vi.mocked(tauriCore.isTauri).mockReturnValue(true);
    vi.mocked(tauriDialog.open).mockResolvedValue(null);

    expect(await pickProjectFolders()).toEqual([]);
    expect(tauriDialog.open).toHaveBeenCalledWith({
      title: "Select Project Folder",
      directory: true,
      multiple: true,
    });
  });

  it("normalizes single and multiple selected directory paths", async () => {
    vi.mocked(tauriCore.isTauri).mockReturnValue(true);
    vi.mocked(tauriDialog.open).mockResolvedValueOnce("D:\\Code\\Alpha\\");

    expect(await pickProjectFolders()).toEqual(["D:\\Code\\Alpha"]);

    vi.mocked(tauriDialog.open).mockResolvedValueOnce([
      "/Users/dev/one/",
      "   ",
      "D:\\Code\\Two\\",
    ]);

    expect(await pickProjectFolders()).toEqual([
      "/Users/dev/one",
      "D:\\Code\\Two",
    ]);
  });
});
