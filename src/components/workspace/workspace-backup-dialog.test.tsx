import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as backupIo from "@/lib/backup-io";
import { serializeWorkspaceBackup } from "@/lib/workspace-backup";
import { useProjectStore } from "@/store/use-project-store";
import { WorkspaceBackupDialog } from "./workspace-backup-dialog";

describe("WorkspaceBackupDialog", () => {
  beforeEach(() => {
    useProjectStore.getState().reset();
    vi.restoreAllMocks();
  });

  it("exports the current workspace and displays confirmation feedback", async () => {
    const user = userEvent.setup();
    useProjectStore.getState().addProject({
      name: "OpenIn",
      path: "D:\\Code\\OpenIn",
    });
    useProjectStore.getState().addCustomIde({
      name: "Windsurf",
      command: "windsurf",
    });

    const exportSpy = vi
      .spyOn(backupIo, "exportWorkspaceToFile")
      .mockResolvedValue("D:\\Backups\\openin-backup-2026-12-05.json");

    render(<WorkspaceBackupDialog open={true} onOpenChange={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: /export workspace/i }));

    expect(exportSpy).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Exported 1 project and 1 custom IDE",
    );
  });

  it("imports a backup in Merge mode by default and Replace mode when selected", async () => {
    const user = userEvent.setup();
    useProjectStore.getState().addProject({
      name: "Existing",
      path: "D:\\Code\\Existing",
    });

    const backupJson = serializeWorkspaceBackup({
      defaultIde: "cursor",
      customIdes: [{ id: "custom-subl", name: "Sublime", command: "subl" }],
      projects: [
        { id: "b1", name: "NewRepo", path: "D:\\Code\\NewRepo", pinned: true },
      ],
    });

    vi.spyOn(backupIo, "importWorkspaceFromFile").mockResolvedValue({
      fileName: "openin-backup.json",
      content: backupJson,
    });

    render(<WorkspaceBackupDialog open={true} onOpenChange={vi.fn()} />);

    // Default Merge mode keeps Existing and adds NewRepo + Sublime
    await user.click(screen.getByRole("button", { name: /import backup/i }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Imported 1 project and 1 custom IDE.",
    );
    expect(useProjectStore.getState().projects).toHaveLength(2);
    expect(useProjectStore.getState().customIdes).toHaveLength(1);

    // Switch to Replace mode -> overwrites workspace with backup only
    await user.click(screen.getByRole("radio", { name: /replace/i }));
    await user.click(screen.getByRole("button", { name: /import backup/i }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Replaced workspace with 1 project and 1 custom IDE.",
    );
    expect(useProjectStore.getState().projects).toHaveLength(1);
    expect(useProjectStore.getState().defaultIde).toBe("cursor");
  });

  it("rejects malformed JSON without corrupting existing workspace state", async () => {
    const user = userEvent.setup();
    useProjectStore.getState().addProject({
      name: "SafeRepo",
      path: "D:\\Code\\SafeRepo",
    });

    vi.spyOn(backupIo, "importWorkspaceFromFile").mockResolvedValue({
      fileName: "broken.json",
      content: "{invalid json",
    });

    render(<WorkspaceBackupDialog open={true} onOpenChange={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: /import backup/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /invalid json file/i,
    );
    expect(useProjectStore.getState().projects).toHaveLength(1);
    expect(useProjectStore.getState().projects[0].name).toBe("SafeRepo");
  });
});
