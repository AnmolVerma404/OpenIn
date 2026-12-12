import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as launcher from "@/lib/tauri-launcher";
import * as discovery from "@/lib/ide-discovery";
import { useProjectStore } from "@/store/use-project-store";
import { ManageCustomIdesDialog } from "./manage-custom-ides-dialog";

describe("ManageCustomIdesDialog", () => {
  beforeEach(() => {
    useProjectStore.getState().reset();
    vi.restoreAllMocks();
  });

  it("allows adding, editing, and deleting a custom IDE", async () => {
    const user = userEvent.setup();
    render(<ManageCustomIdesDialog open={true} onOpenChange={vi.fn()} />);

    await user.type(screen.getByLabelText("Editor Name"), "Windsurf");
    await user.type(screen.getByLabelText("CLI Command"), "windsurf");
    await user.type(screen.getByLabelText(/macOS App Name/i), "Windsurf");
    await user.click(screen.getByRole("button", { name: /add custom ide/i }));

    expect(useProjectStore.getState().customIdes).toHaveLength(1);
    expect(screen.getByText("Windsurf")).toBeInTheDocument();
    expect(screen.getByText("windsurf")).toBeInTheDocument();

    // Edit the saved custom IDE
    await user.click(screen.getByRole("button", { name: "Edit Windsurf" }));
    const nameInput = screen.getByLabelText("Editor Name");
    await user.clear(nameInput);
    await user.type(nameInput, "Windsurf Beta");
    await user.click(screen.getByRole("button", { name: /save changes/i }));

    expect(useProjectStore.getState().customIdes[0].name).toBe("Windsurf Beta");
    expect(screen.getByText("Windsurf Beta")).toBeInTheDocument();

    // Delete the custom IDE with confirmation
    await user.click(screen.getByRole("button", { name: "Delete Windsurf Beta" }));
    await user.click(await screen.findByRole("button", { name: /delete ide/i }));
    expect(useProjectStore.getState().customIdes).toHaveLength(0);
  });

  it("tests the CLI command and displays live success or error status", async () => {
    const user = userEvent.setup();
    const testSpy = vi
      .spyOn(launcher, "testIdeCommand")
      .mockResolvedValueOnce({
        ok: true,
        message: "Found: C:\\Program Files\\Windsurf\\windsurf.cmd",
      })
      .mockResolvedValueOnce({
        ok: false,
        message: "Could not find 'badcmd' in your system PATH.",
      });

    render(<ManageCustomIdesDialog open={true} onOpenChange={vi.fn()} />);

    const commandInput = screen.getByLabelText("CLI Command");
    await user.type(commandInput, "windsurf");
    await user.click(screen.getByRole("button", { name: /test command/i }));

    expect(testSpy).toHaveBeenCalledWith("windsurf");
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Found: C:\\Program Files\\Windsurf\\windsurf.cmd",
    );

    await user.clear(commandInput);
    await user.type(commandInput, "badcmd");
    await user.click(screen.getByRole("button", { name: /test command/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not find 'badcmd' in your system PATH.",
    );
  });

  it("updates the discovery helper prompt dynamically, copies it, and opens web search", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    const openUrlSpy = vi
      .spyOn(discovery, "openExternalUrl")
      .mockResolvedValue(undefined);

    render(<ManageCustomIdesDialog open={true} onOpenChange={vi.fn()} />);

    await user.type(screen.getByLabelText("Editor Name"), "PyCharm");

    const promptEl = screen.getByTestId("cli-discovery-prompt");
    expect(promptEl.textContent).toContain(
      "What is the terminal CLI command to open a folder in PyCharm on ",
    );

    await user.click(screen.getByRole("button", { name: /copy prompt/i }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(promptEl.textContent);
    });

    await user.click(screen.getByRole("button", { name: /search web/i }));
    expect(openUrlSpy).toHaveBeenCalledWith(
      expect.stringContaining("PyCharm%20CLI%20command%20open%20folder"),
    );
  });
});
