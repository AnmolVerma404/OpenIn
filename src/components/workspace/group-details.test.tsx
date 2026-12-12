import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@/components/theme/theme-provider";
import * as launcher from "@/lib/tauri-launcher";
import { MOCK_PROJECTS } from "@/test/fixtures/mock-projects";
import { useProjectStore } from "@/store/use-project-store";
import { GroupDetails } from "./group-details";

function renderGroupDetails() {
  return render(
    <ThemeProvider>
      <GroupDetails />
    </ThemeProvider>,
  );
}

describe("GroupDetails", () => {
  beforeEach(() => {
    useProjectStore.getState().reset();
    useProjectStore.getState().setProjects([...MOCK_PROJECTS]);
    useProjectStore.getState().addGroup({
      name: "Core Platform",
      projectIds: [MOCK_PROJECTS[0].id, MOCK_PROJECTS[1].id],
    });
  });

  it("renders group members and launches all projects on Open All click", async () => {
    const user = userEvent.setup();
    const launchSpy = vi.spyOn(launcher, "openGroupInIde").mockResolvedValue({
      total: 2,
      succeeded: 2,
      failed: [],
      mode: "launched",
      message: "Opened 2 of 2 projects in their configured editors.",
    });

    renderGroupDetails();

    expect(
      screen.getByRole("heading", { name: "Core Platform" }),
    ).toBeInTheDocument();
    expect(screen.getByText(MOCK_PROJECTS[0].name)).toBeInTheDocument();
    expect(screen.getByText(MOCK_PROJECTS[1].name)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /open all \(2\)/i }));

    expect(launchSpy).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Opened 2 of 2 projects in their configured editors.",
    );

    launchSpy.mockRestore();
  });

  it("allows adding and removing member folders, changing editor, renaming, and deleting", async () => {
    const user = userEvent.setup();
    renderGroupDetails();

    // Add third project to group
    await user.click(
      screen.getByRole("button", { name: /add folder to group/i }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: MOCK_PROJECTS[2].name }),
    );
    expect(useProjectStore.getState().groups[0].projectIds).toHaveLength(3);

    // Remove first project from group
    await user.click(
      screen.getByRole("button", {
        name: `Remove ${MOCK_PROJECTS[0].name} from group`,
      }),
    );
    expect(useProjectStore.getState().groups[0].projectIds).toHaveLength(2);

    // Override launch editor to Cursor
    await user.click(
      screen.getByRole("button", { name: /change launch editor for this group/i }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /^cursor$/i }));
    expect(
      screen.getByRole("button", { name: /open all in cursor \(2\)/i }),
    ).toBeInTheDocument();

    // Rename group
    await user.click(screen.getByRole("button", { name: /rename group/i }));
    const input = screen.getByRole("textbox", { name: /group display name/i });
    await user.clear(input);
    await user.type(input, "Monorepo Suite{Enter}");
    expect(useProjectStore.getState().groups[0].name).toBe("Monorepo Suite");

    // Delete group via overflow menu with confirmation
    await user.click(
      screen.getByRole("button", {
        name: /more actions for group monorepo suite/i,
      }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: /delete group/i }),
    );
    await user.click(
      await screen.findByRole("button", { name: /delete group/i }),
    );
    expect(useProjectStore.getState().groups).toHaveLength(0);
  });
});
