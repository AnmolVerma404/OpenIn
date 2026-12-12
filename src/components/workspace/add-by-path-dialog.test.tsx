import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as folderPicker from "@/lib/folder-picker";
import { useProjectStore } from "@/store/use-project-store";
import { AddByPathDialog } from "./add-by-path-dialog";

describe("AddByPathDialog", () => {
  beforeEach(() => {
    useProjectStore.getState().reset();
    vi.restoreAllMocks();
  });

  it("adds a folder from a quoted path with spaces and optional display name", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    const validateSpy = vi
      .spyOn(folderPicker, "validateProjectFolderPath")
      .mockResolvedValue("C:\\Projects\\My App\\Frontend");

    render(<AddByPathDialog open={true} onOpenChange={onOpenChange} />);

    await user.type(
      screen.getByLabelText("Folder Path"),
      '"C:\\Projects\\My App\\Frontend"',
    );
    await user.type(screen.getByLabelText(/display name/i), "Frontend App");
    await user.click(screen.getByRole("button", { name: /add folder/i }));

    expect(validateSpy).toHaveBeenCalledWith('"C:\\Projects\\My App\\Frontend"');
    const projects = useProjectStore.getState().projects;
    expect(projects).toHaveLength(1);
    expect(projects[0]).toMatchObject({
      name: "Frontend App",
      path: "C:\\Projects\\My App\\Frontend",
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("shows an inline validation error when path validation fails", async () => {
    const user = userEvent.setup();
    const onOpenChange = vi.fn();
    vi.spyOn(folderPicker, "validateProjectFolderPath").mockRejectedValue(
      new Error("Folder does not exist: D:\\Missing"),
    );

    render(<AddByPathDialog open={true} onOpenChange={onOpenChange} />);

    await user.type(screen.getByLabelText("Folder Path"), "D:\\Missing");
    await user.click(screen.getByRole("button", { name: /add folder/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Folder does not exist: D:\\Missing",
    );
    expect(useProjectStore.getState().projects).toHaveLength(0);
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});
