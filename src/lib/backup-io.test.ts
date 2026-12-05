import { afterEach, describe, expect, it, vi } from "vitest";
import * as tauriCore from "@tauri-apps/api/core";
import * as dialog from "@tauri-apps/plugin-dialog";
import { exportWorkspaceToFile, importWorkspaceFromFile } from "./backup-io";

vi.mock("@tauri-apps/api/core", () => ({
  isTauri: vi.fn(() => true),
  invoke: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(),
  save: vi.fn(),
}));

describe("backup-io (Tauri runtime)", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("exports backup via native save dialog and Rust export_workspace_file command", async () => {
    vi.mocked(tauriCore.isTauri).mockReturnValue(true);
    vi.mocked(dialog.save).mockResolvedValue("D:\\Backups\\openin-backup.json");
    vi.mocked(tauriCore.invoke).mockResolvedValue(undefined);

    const saved = await exportWorkspaceToFile('{"schemaVersion":1}', "openin-backup.json");

    expect(dialog.save).toHaveBeenCalledWith(
      expect.objectContaining({ defaultPath: "openin-backup.json" }),
    );
    expect(tauriCore.invoke).toHaveBeenCalledWith("export_workspace_file", {
      path: "D:\\Backups\\openin-backup.json",
      contents: '{"schemaVersion":1}',
    });
    expect(saved).toBe("D:\\Backups\\openin-backup.json");
  });

  it("returns null when the user cancels the export or import dialog", async () => {
    vi.mocked(tauriCore.isTauri).mockReturnValue(true);
    vi.mocked(dialog.save).mockResolvedValue(null);
    vi.mocked(dialog.open).mockResolvedValue(null);

    expect(await exportWorkspaceToFile("{}")).toBeNull();
    expect(await importWorkspaceFromFile()).toBeNull();
    expect(tauriCore.invoke).not.toHaveBeenCalled();
  });

  it("imports backup via native open dialog and Rust import_workspace_file command", async () => {
    vi.mocked(tauriCore.isTauri).mockReturnValue(true);
    vi.mocked(dialog.open).mockResolvedValue("D:\\Backups\\openin-backup-2026-12-05.json");
    vi.mocked(tauriCore.invoke).mockResolvedValue('{"schemaVersion":1,"projects":[]}');

    const loaded = await importWorkspaceFromFile();

    expect(tauriCore.invoke).toHaveBeenCalledWith("import_workspace_file", {
      path: "D:\\Backups\\openin-backup-2026-12-05.json",
    });
    expect(loaded).toEqual({
      fileName: "openin-backup-2026-12-05.json",
      content: '{"schemaVersion":1,"projects":[]}',
    });
  });
});
