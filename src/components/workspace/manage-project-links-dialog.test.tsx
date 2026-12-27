import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MOCK_PROJECTS } from "@/test/fixtures/mock-projects";
import { useProjectStore } from "@/store/use-project-store";
import { ManageProjectLinksDialog } from "./manage-project-links-dialog";

function DialogHarness({ projectId }: { projectId: string }) {
  const project = useProjectStore((state) =>
    state.projects.find((item) => item.id === projectId),
  );
  if (!project) {
    return null;
  }
  return (
    <ManageProjectLinksDialog
      project={project}
      open
      onOpenChange={vi.fn()}
    />
  );
}

describe("ManageProjectLinksDialog", () => {
  beforeEach(() => {
    useProjectStore.getState().reset();
    useProjectStore.getState().setProjects([
      {
        ...MOCK_PROJECTS[0],
        links: [
          {
            id: "git-origin",
            label: "GitHub",
            url: "https://github.com/example/openin",
            kind: "git",
            provider: "github",
            remoteName: "origin",
          },
        ],
      },
    ]);
  });

  it("adds, edits, and deletes custom links while preserving Git repo links and rejecting unsafe URLs", async () => {
    const user = userEvent.setup();
    const projectId = MOCK_PROJECTS[0].id;

    render(<DialogHarness projectId={projectId} />);

    // Rejects unsafe URL protocol
    await user.type(screen.getByLabelText(/^label$/i), "Evil");
    await user.type(screen.getByLabelText(/^url$/i), "javascript:alert(1)");
    await user.click(screen.getByRole("button", { name: /add link/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/valid http/i);

    // Adds valid custom link (bare domain auto-normalized to https://)
    await user.clear(screen.getByLabelText(/^label$/i));
    await user.type(screen.getByLabelText(/^label$/i), "Docs");
    await user.clear(screen.getByLabelText(/^url$/i));
    await user.type(screen.getByLabelText(/^url$/i), "docs.example.com/api");
    await user.click(screen.getByRole("button", { name: /add link/i }));

    expect(screen.getByText("Docs")).toBeInTheDocument();
    expect(screen.getByText("https://docs.example.com/api")).toBeInTheDocument();

    // Preserves the auto-detected GitHub link in the store
    let storedLinks = useProjectStore.getState().projects[0].links ?? [];
    expect(storedLinks).toHaveLength(2);
    expect(storedLinks[0].kind).toBe("git");
    expect(storedLinks[1]).toMatchObject({
      label: "Docs",
      url: "https://docs.example.com/api",
      kind: "custom",
    });

    // Edit existing custom link
    await user.click(screen.getByRole("button", { name: "Edit Docs" }));
    await user.clear(screen.getByLabelText(/^label$/i));
    await user.type(screen.getByLabelText(/^label$/i), "API Docs");
    await user.click(screen.getByRole("button", { name: /save link/i }));

    expect(screen.getByText("API Docs")).toBeInTheDocument();

    // Delete custom link -> Git link remains safely preserved
    await user.click(screen.getByRole("button", { name: "Remove API Docs" }));
    storedLinks = useProjectStore.getState().projects[0].links ?? [];
    expect(storedLinks).toHaveLength(1);
    expect(storedLinks[0].kind).toBe("git");
  });
});
