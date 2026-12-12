import { afterEach, describe, expect, it, vi } from "vitest";
import * as tauriCore from "@tauri-apps/api/core";
import * as tauriDialog from "@tauri-apps/plugin-dialog";
import {
  cleanFolderPathInput,
  pickProjectFolders,
  validateProjectFolderPath,
} from "./folder-picker";

vi.mock("@tauri-apps/api/core", () => ({
  isTauri: vi.fn(() => false),
  invoke: vi.fn(),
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

describe("cleanFolderPathInput and validateProjectFolderPath", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("strips matching outer quotes and normalizes trailing separators", () => {
    expect(cleanFolderPathInput('  "C:\\Projects\\My App\\Frontend\\"  ')).toBe(
      "C:\\Projects\\My App\\Frontend",
    );
    expect(cleanFolderPathInput("'/Users/dev/app/'")).toBe("/Users/dev/app");
    expect(cleanFolderPathInput('""')).toBe("");
  });

  it("validates via Rust validate_directory_path inside Tauri and rejects empty paths", async () => {
    await expect(validateProjectFolderPath("   ")).rejects.toThrow(
      /enter a folder path/i,
    );

    vi.mocked(tauriCore.isTauri).mockReturnValue(false);
    expect(await validateProjectFolderPath('"D:\\Code\\App\\"')).toBe(
      "D:\\Code\\App",
    );

    vi.mocked(tauriCore.isTauri).mockReturnValue(true);
    vi.mocked(tauriCore.invoke).mockResolvedValueOnce(
      "C:\\Projects\\My App\\Frontend",
    );
    expect(
      await validateProjectFolderPath('"C:\\Projects\\My App\\Frontend"'),
    ).toBe("C:\\Projects\\My App\\Frontend");
    expect(tauriCore.invoke).toHaveBeenCalledWith("validate_directory_path", {
      path: "C:\\Projects\\My App\\Frontend",
    });

    vi.mocked(tauriCore.invoke).mockRejectedValueOnce(
      "Path is not a directory: D:\\file.txt",
    );
    await expect(validateProjectFolderPath("D:\\file.txt")).rejects.toThrow(
      "Path is not a directory: D:\\file.txt",
    );
  });
});
