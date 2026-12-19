import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@/components/theme/theme-provider";
import * as fileManager from "@/lib/file-manager";
import * as folderPicker from "@/lib/folder-picker";
import { MOCK_PROJECTS } from "@/test/fixtures/mock-projects";
import { useProjectStore } from "@/store/use-project-store";
import { ProjectDetails } from "./project-details";

function renderDetails() {
  return render(
    <ThemeProvider>
      <ProjectDetails />
    </ThemeProvider>,
  );
}

describe("ProjectDetails", () => {
  beforeEach(() => {
    useProjectStore.getState().reset();
    useProjectStore.getState().setProjects([...MOCK_PROJECTS]);
  });

  it("displays selected project path and prominent Open in VS Code button", async () => {
    const user = userEvent.setup();
    renderDetails();

    const first = MOCK_PROJECTS[0];
    expect(
      screen.getByRole("heading", { name: first.name }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("project-path")).toHaveTextContent(first.path);

    const openButton = screen.getByRole("button", {
      name: /open in vs code/i,
    });
    expect(openButton).toBeInTheDocument();

    await user.click(openButton);
    expect(await screen.findByRole("status")).toHaveTextContent(
      `code ${first.path}`,
    );
  });

  it("allows overriding the editor per folder and reverting to global default", async () => {
    const user = userEvent.setup();
    renderDetails();

    // Override first project to Cursor
    await user.click(
      screen.getByRole("button", { name: /change editor for this folder/i }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /^cursor$/i }));

    expect(
      screen.getByRole("button", { name: /open in cursor/i }),
    ).toBeInTheDocument();

    // Revert back to Global Default (VS Code)
    await user.click(
      screen.getByRole("button", { name: /change editor for this folder/i }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: /global default/i }),
    );

    expect(
      screen.getByRole("button", { name: /open in vs code/i }),
    ).toBeInTheDocument();
  });

  it("renders welcome empty state with Add Folder button when no project is selected", async () => {
    const user = userEvent.setup();
    const pickSpy = vi
      .spyOn(folderPicker, "pickProjectFolders")
      .mockResolvedValue(["/Users/dev/from-dialog"]);

    useProjectStore.getState().selectProject(null);
    renderDetails();

    expect(
      screen.getByRole("heading", { name: /welcome to openin/i }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /add folder/i }));

    expect(pickSpy).toHaveBeenCalledTimes(1);
    expect(
      useProjectStore
        .getState()
        .projects.some((p) => p.path === "/Users/dev/from-dialog"),
    ).toBe(true);

    pickSpy.mockRestore();
  });

  it("renames the selected project in the store while preserving its path", async () => {
    const user = userEvent.setup();
    renderDetails();

    const first = MOCK_PROJECTS[0];
    await user.click(screen.getByRole("button", { name: /rename project/i }));
    const input = screen.getByRole("textbox", {
      name: /project display name/i,
    });
    await user.clear(input);
    await user.type(input, "Core Workspace{Enter}");

    const updated = useProjectStore
      .getState()
      .projects.find((p) => p.id === first.id);
    expect(updated?.name).toBe("Core Workspace");
    expect(updated?.path).toBe(first.path);
  });

  it("pins, unpins, and opens in OS file manager via the details overflow menu", async () => {
    const user = userEvent.setup();
    const openFmSpy = vi
      .spyOn(fileManager, "openFolderInFileManager")
      .mockResolvedValue({
        mode: "opened",
        message: "Opened in File Explorer",
      });

    renderDetails();

    const first = MOCK_PROJECTS[0];
    await user.click(
      screen.getByRole("button", { name: `More actions for ${first.name}` }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /^pin$/i }));
    expect(
      useProjectStore.getState().projects.find((p) => p.id === first.id)?.pinned,
    ).toBe(true);

    await user.click(
      screen.getByRole("button", { name: `More actions for ${first.name}` }),
    );
    await user.click(await screen.findByRole("menuitem", { name: /^unpin$/i }));
    expect(
      useProjectStore.getState().projects.find((p) => p.id === first.id)?.pinned,
    ).toBeUndefined();

    await user.click(
      screen.getByRole("button", { name: `More actions for ${first.name}` }),
    );
    await user.click(
      await screen.findByRole("menuitem", {
        name: /open in file explorer|reveal in finder|open in file manager/i,
      }),
    );

    expect(openFmSpy).toHaveBeenCalledWith(first.path);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Opened in File Explorer",
    );

    openFmSpy.mockRestore();
  });

  it("opens the project folder directly from the quick file manager button next to Folder Path", async () => {
    const user = userEvent.setup();
    const openFmSpy = vi
      .spyOn(fileManager, "openFolderInFileManager")
      .mockResolvedValue({
        mode: "opened",
        message: "Revealed in Finder",
      });

    renderDetails();

    const first = MOCK_PROJECTS[0];
    const quickButton = screen.getByRole("button", {
      name: /open in file explorer|reveal in finder|open in file manager/i,
    });
    expect(quickButton).toHaveAttribute("title");

    await user.click(quickButton);

    expect(openFmSpy).toHaveBeenCalledWith(first.path);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Revealed in Finder",
    );

    openFmSpy.mockRestore();
  });
});
