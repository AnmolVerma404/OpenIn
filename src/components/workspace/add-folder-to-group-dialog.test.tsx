import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as folderPicker from "@/lib/folder-picker";
import { MOCK_PROJECTS } from "@/test/fixtures/mock-projects";
import { useProjectStore } from "@/store/use-project-store";
import { AddFolderToGroupDialog } from "./add-folder-to-group-dialog";

describe("AddFolderToGroupDialog", () => {
  beforeEach(() => {
    useProjectStore.getState().reset();
    useProjectStore.getState().setProjects([...MOCK_PROJECTS]);
  });

  it("adds existing saved projects and browsed folders from disk into the group", async () => {
    const user = userEvent.setup();
    const onFolderAdded = vi.fn();
    const pickSpy = vi
      .spyOn(folderPicker, "pickProjectFolders")
      .mockResolvedValue(["/Users/dev/new-service"]);

    const group = useProjectStore.getState().addGroup({
      name: "Fullstack",
      projectIds: [MOCK_PROJECTS[0].id],
    });
    useProjectStore.getState().selectGroup(group.id);

    render(
      <AddFolderToGroupDialog
        groupId={group.id}
        onOpenChange={vi.fn()}
        onFolderAdded={onFolderAdded}
      />,
    );

    // Already-included project is not listed; remaining projects are offered
    expect(
      screen.queryByRole("button", {
        name: `Add ${MOCK_PROJECTS[0].name} to Fullstack`,
      }),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: `Add ${MOCK_PROJECTS[1].name} to Fullstack`,
      }),
    );

    expect(
      useProjectStore.getState().groups[0].projectIds,
    ).toContain(MOCK_PROJECTS[1].id);
    expect(onFolderAdded).toHaveBeenCalledWith(group.id);

    // Browse a brand-new folder from disk directly into the group
    await user.click(
      screen.getByRole("button", { name: /browse folder from disk/i }),
    );

    expect(pickSpy).toHaveBeenCalledTimes(1);
    const createdProject = useProjectStore
      .getState()
      .projects.find((p) => p.path === "/Users/dev/new-service");
    expect(createdProject).toBeDefined();
    expect(useProjectStore.getState().groups[0].projectIds).toContain(
      createdProject!.id,
    );
    // Preserves active group selection when browsing from GroupDetails
    expect(useProjectStore.getState().selectedGroupId).toBe(group.id);

    pickSpy.mockRestore();
  });

  it("shows a helpful empty state when all saved projects are already in the group", () => {
    const group = useProjectStore.getState().addGroup({
      name: "Everything",
      projectIds: MOCK_PROJECTS.map((p) => p.id),
    });

    render(<AddFolderToGroupDialog groupId={group.id} onOpenChange={vi.fn()} />);

    expect(
      screen.getByText(/all saved projects are already in this group/i),
    ).toBeInTheDocument();
  });
});
