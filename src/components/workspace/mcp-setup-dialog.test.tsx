import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { McpSetupDialog } from "./mcp-setup-dialog";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
  isTauri: vi.fn(),
}));

describe("McpSetupDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: vi.fn().mockResolvedValue(undefined),
      },
      configurable: true,
    });
  });

  it("renders auto-detected Tauri config and copies JSON and CLI snippets", async () => {
    const user = userEvent.setup();
    const writeTextSpy = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue(undefined);
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(invoke).mockResolvedValueOnce({
      serverName: "openin",
      command: "/Applications/OpenIn.app/Contents/MacOS/OpenIn",
      args: ["--mcp"],
      platform: "macos",
    });

    render(<McpSetupDialog open onOpenChange={vi.fn()} />);

    await waitFor(() => {
      expect(
        screen.getAllByText(
          /\/Applications\/OpenIn\.app\/Contents\/MacOS\/OpenIn/,
        ).length,
      ).toBe(2);
    });

    expect(screen.queryByText(/browser preview/i)).not.toBeInTheDocument();
    expect(screen.getByText("list_projects")).toBeInTheDocument();
    expect(screen.getByText("open_project")).toBeInTheDocument();
    expect(screen.getByText("open_group")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /copy json/i }));
    expect(writeTextSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        '"command": "/Applications/OpenIn.app/Contents/MacOS/OpenIn"',
      ),
    );
    expect(screen.getByText(/copied json/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /copy command/i }));
    expect(writeTextSpy).toHaveBeenCalledWith(
      'claude mcp add openin -- "/Applications/OpenIn.app/Contents/MacOS/OpenIn" --mcp',
    );
    expect(screen.getByText(/copied command/i)).toBeInTheDocument();
  });

  it("shows preview fallback note when running outside Tauri", async () => {
    vi.mocked(isTauri).mockReturnValue(false);

    render(<McpSetupDialog open onOpenChange={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText(/browser preview/i)).toBeInTheDocument();
    });
    expect(invoke).not.toHaveBeenCalled();
  });
});
