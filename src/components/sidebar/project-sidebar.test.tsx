import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@/components/theme/theme-provider";
import * as folderPicker from "@/lib/folder-picker";
import { MOCK_PROJECTS } from "@/test/fixtures/mock-projects";
import { useProjectStore } from "@/store/use-project-store";
import { ProjectSidebar } from "./project-sidebar";

function renderSidebar() {
  return render(
    <ThemeProvider>
      <ProjectSidebar />
    </ThemeProvider>,
  );
}

describe("ProjectSidebar", () => {
  beforeEach(() => {
    useProjectStore.getState().reset();
    useProjectStore.getState().setProjects([...MOCK_PROJECTS]);
  });

  it("renders all projects from the store and selects a project on click", async () => {
    const user = userEvent.setup();
    renderSidebar();

    for (const project of MOCK_PROJECTS) {
      expect(
        screen.getByRole("button", { name: new RegExp(`^${project.name}`, "i") }),
      ).toBeInTheDocument();
    }

    const secondProject = MOCK_PROJECTS[1];
    await user.click(
      screen.getByRole("button", {
        name: new RegExp(`^${secondProject.name}`, "i"),
      }),
    );

    expect(useProjectStore.getState().selectedProjectId).toBe(secondProject.id);
  });

  it("confirms before removing a project via the overflow menu and shows empty state when empty", async () => {
    const user = userEvent.setup();
    useProjectStore.getState().setProjects([MOCK_PROJECTS[0]]);
    renderSidebar();

    // First attempt: cancel confirmation -> project remains
    await user.click(
      screen.getByRole("button", {
        name: `More actions for ${MOCK_PROJECTS[0].name}`,
      }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /^remove$/i }));
    await user.click(await screen.findByRole("button", { name: /^cancel$/i }));
    expect(useProjectStore.getState().projects).toHaveLength(1);

    // Second attempt: confirm removal -> project removed
    await user.click(
      screen.getByRole("button", {
        name: `More actions for ${MOCK_PROJECTS[0].name}`,
      }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /^remove$/i }));
    await user.click(await screen.findByRole("button", { name: /^remove$/i }));

    expect(useProjectStore.getState().projects).toHaveLength(0);
    expect(screen.getByText(/no projects yet/i)).toBeInTheDocument();
  });

  it("updates the global default IDE from the sidebar footer selector", async () => {
    const user = userEvent.setup();
    renderSidebar();

    await user.click(
      screen.getByRole("button", { name: /select default ide/i }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /cursor/i }));

    expect(useProjectStore.getState().defaultIde).toBe("cursor");
  });

  it("adds folders returned by the native folder picker from the sidebar header", async () => {
    const user = userEvent.setup();
    const pickSpy = vi
      .spyOn(folderPicker, "pickProjectFolders")
      .mockResolvedValue(["D:\\Code\\PickedRepo"]);

    renderSidebar();

    await user.click(
      screen.getByRole("button", { name: /add project folder/i }),
    );

    expect(pickSpy).toHaveBeenCalledTimes(1);
    expect(
      useProjectStore
        .getState()
        .projects.some((p) => p.path === "D:\\Code\\PickedRepo"),
    ).toBe(true);

    pickSpy.mockRestore();
  });

  it("renames a project inline from the sidebar overflow menu", async () => {
    const user = userEvent.setup();
    renderSidebar();

    const target = MOCK_PROJECTS[1];
    await user.click(
      screen.getByRole("button", { name: `More actions for ${target.name}` }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /^rename$/i }));

    const input = screen.getByRole("textbox", {
      name: `Edit name for ${target.name}`,
    });
    await user.clear(input);
    await user.type(input, "Gateway Service{Enter}");

    const updated = useProjectStore
      .getState()
      .projects.find((p) => p.id === target.id);
    expect(updated?.name).toBe("Gateway Service");
    expect(updated?.path).toBe(target.path);
  });

  it("pins a project into a dedicated Pinned section and unpins it via overflow menu", async () => {
    const user = userEvent.setup();
    renderSidebar();

    const target = MOCK_PROJECTS[2];
    expect(
      screen.queryByRole("region", { name: /pinned projects/i }),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: `More actions for ${target.name}` }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /^pin$/i }));

    const pinnedSection = screen.getByRole("region", {
      name: /pinned projects/i,
    });
    expect(pinnedSection).toHaveTextContent(target.name);

    await user.click(
      screen.getByRole("button", { name: `More actions for ${target.name}` }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /^unpin$/i }));
    expect(
      screen.queryByRole("region", { name: /pinned projects/i }),
    ).not.toBeInTheDocument();
  });

  it("renames and deletes a workspace group from the sidebar overflow menu", async () => {
    const user = userEvent.setup();
    useProjectStore.getState().addGroup({
      name: "Core Apps",
      projectIds: [MOCK_PROJECTS[0].id],
    });
    renderSidebar();

    await user.click(
      screen.getByRole("button", { name: "More actions for group Core Apps" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /^rename$/i }));

    const input = screen.getByRole("textbox", {
      name: "Edit name for group Core Apps",
    });
    await user.clear(input);
    await user.type(input, "Web Suite{Enter}");
    expect(useProjectStore.getState().groups[0].name).toBe("Web Suite");

    await user.click(
      screen.getByRole("button", { name: "More actions for group Web Suite" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: /delete group/i }),
    );
    await user.click(
      await screen.findByRole("button", { name: /delete group/i }),
    );
    expect(useProjectStore.getState().groups).toHaveLength(0);
  });

  it("renders groups as collapsible tree branches and allows sharing a project across groups", async () => {
    const user = userEvent.setup();
    const sharedProject = MOCK_PROJECTS[0];
    const standaloneProject = MOCK_PROJECTS[2];

    useProjectStore.getState().addGroup({
      name: "Group 1",
      projectIds: [sharedProject.id],
    });
    useProjectStore.getState().addGroup({
      name: "Group 2",
      projectIds: [sharedProject.id, MOCK_PROJECTS[1].id],
    });

    renderSidebar();

    // Shared project appears nested inside both groups, while ungrouped project remains at root
    const group1List = screen.getByRole("list", { name: "Group 1 folders" });
    const group2List = screen.getByRole("list", { name: "Group 2 folders" });
    expect(group1List).toHaveTextContent(sharedProject.name);
    expect(group2List).toHaveTextContent(sharedProject.name);
    expect(screen.getByText(standaloneProject.name)).toBeInTheDocument();

    // Collapsing Group 1 hides its nested folders without affecting Group 2
    await user.click(screen.getByRole("button", { name: "Collapse Group 1" }));
    expect(
      screen.queryByRole("list", { name: "Group 1 folders" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("list", { name: "Group 2 folders" }),
    ).toBeInTheDocument();
  });

  it("adds a folder to a group directly from the group overflow menu and expands it", async () => {
    const user = userEvent.setup();
    const initialProject = MOCK_PROJECTS[0];
    const projectToAdd = MOCK_PROJECTS[1];

    useProjectStore.getState().addGroup({
      name: "Frontend Stack",
      projectIds: [initialProject.id],
    });

    renderSidebar();

    // Collapse the group first to verify adding a folder auto-expands it
    await user.click(
      screen.getByRole("button", { name: "Collapse Frontend Stack" }),
    );
    expect(
      screen.queryByRole("list", { name: "Frontend Stack folders" }),
    ).not.toBeInTheDocument();

    // Open the group's three-dot overflow menu and click Add Folder
    await user.click(
      screen.getByRole("button", {
        name: "More actions for group Frontend Stack",
      }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: /add folder/i }),
    );

    await user.click(
      await screen.findByRole("button", {
        name: `Add ${projectToAdd.name} to Frontend Stack`,
      }),
    );
    await user.click(screen.getByRole("button", { name: /^done$/i }));

    expect(
      useProjectStore.getState().groups[0].projectIds,
    ).toEqual([initialProject.id, projectToAdd.id]);
    expect(
      screen.getByRole("list", { name: "Frontend Stack folders" }),
    ).toHaveTextContent(projectToAdd.name);
  });
});
