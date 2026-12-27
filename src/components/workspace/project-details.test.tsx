import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@/components/theme/theme-provider";
import * as fileManager from "@/lib/file-manager";
import * as folderPicker from "@/lib/folder-picker";
import * as gitRemotes from "@/lib/git-remotes";
import * as ideDiscovery from "@/lib/ide-discovery";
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

  it("renders no Git button when none detected, a single button for 1 remote, and a dropdown for multiple remotes", async () => {
    const user = userEvent.setup();
    const openUrlSpy = vi
      .spyOn(ideDiscovery, "openExternalUrl")
      .mockResolvedValue(undefined);
    const detectSpy = vi
      .spyOn(gitRemotes, "detectGitRemotes")
      .mockResolvedValue({
        mode: "scanned",
        links: [
          {
            id: "git-origin",
            label: "GitHub",
            url: "https://github.com/example/core",
            kind: "git",
            provider: "github",
            remoteName: "origin",
          },
        ],
      });

    renderDetails();

    // 0 remotes -> zero Git repository button clutter
    expect(
      screen.queryByRole("button", { name: /repository/i }),
    ).not.toBeInTheDocument();

    // Scan on demand via the details overflow menu
    const first = MOCK_PROJECTS[0];
    await user.click(
      screen.getByRole("button", { name: `More actions for ${first.name}` }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: /detect git repository/i }),
    );

    expect(detectSpy).toHaveBeenCalledWith(first.path);
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Detected GitHub repository.",
    );

    // Refreshing again when the remote has not changed shows an up-to-date message
    await user.click(
      screen.getByRole("button", { name: `More actions for ${first.name}` }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: /refresh git remotes/i }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Git repository is already up to date (GitHub repository).",
    );

    // Missing folder error surfaces an alert without clearing existing Git links
    detectSpy.mockRejectedValueOnce(
      new Error("Folder does not exist on disk: C:\\Projects\\Missing"),
    );
    await user.click(
      screen.getByRole("button", { name: `More actions for ${first.name}` }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: /refresh git remotes/i }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Folder does not exist on disk",
    );

    // 1 remote -> single quick-open button with provider label still preserved
    const singleRepoBtn = screen.getByRole("button", {
      name: /open github repository/i,
    });
    await user.click(singleRepoBtn);
    expect(openUrlSpy).toHaveBeenCalledWith("https://github.com/example/core");

    // 2+ remotes -> dropdown menu with both remotes
    act(() => {
      useProjectStore.getState().updateProject(first.id, {
        links: [
          {
            id: "git-origin",
            label: "GitHub",
            url: "https://github.com/example/core",
            kind: "git",
            provider: "github",
            remoteName: "origin",
          },
          {
            id: "git-upstream",
            label: "GitLab",
            url: "https://gitlab.com/example/upstream",
            kind: "git",
            provider: "gitlab",
            remoteName: "upstream",
          },
        ],
      });
    });

    const multiBtn = screen.getByRole("button", {
      name: /open git repository \(2 remotes\)/i,
    });
    await user.click(multiBtn);
    await user.click(
      await screen.findByRole("menuitem", { name: /gitlab \(upstream\)/i }),
    );
    expect(openUrlSpy).toHaveBeenCalledWith(
      "https://gitlab.com/example/upstream",
    );

    openUrlSpy.mockRestore();
    detectSpy.mockRestore();
  });

  it("hides custom Links section when empty and renders clickable pills after adding via overflow menu", async () => {
    const user = userEvent.setup();
    const openUrlSpy = vi
      .spyOn(ideDiscovery, "openExternalUrl")
      .mockResolvedValue(undefined);

    renderDetails();

    // 0 custom links -> zero extra Links UI clutter
    expect(screen.queryByText(/^links$/i)).not.toBeInTheDocument();

    const first = MOCK_PROJECTS[0];
    await user.click(
      screen.getByRole("button", { name: `More actions for ${first.name}` }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: /add link/i }),
    );

    await user.type(screen.getByLabelText(/^label$/i), "Staging");
    await user.type(
      screen.getByLabelText(/^url$/i),
      "https://staging.example.com",
    );
    await user.click(screen.getByRole("button", { name: /add link/i }));
    await user.click(screen.getByRole("button", { name: /^done$/i }));

    expect(screen.getByText(/^links$/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /staging/i }));
    expect(openUrlSpy).toHaveBeenCalledWith("https://staging.example.com");

    openUrlSpy.mockRestore();
  });
});
