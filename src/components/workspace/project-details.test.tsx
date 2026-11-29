import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { ThemeProvider } from "@/components/theme/theme-provider";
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

  it("renders welcome empty state when no project is selected", () => {
    useProjectStore.getState().selectProject(null);
    renderDetails();

    expect(
      screen.getByRole("heading", { name: /welcome to openin/i }),
    ).toBeInTheDocument();
  });
});
