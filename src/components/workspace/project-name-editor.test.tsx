import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ProjectNameEditor } from "./project-name-editor";

describe("ProjectNameEditor", () => {
  it("renames a project inline on Enter without altering the path", async () => {
    const user = userEvent.setup();
    const onRename = vi.fn();

    render(
      <ProjectNameEditor
        name="xyz"
        path="D:\\Code\\xyz"
        onRename={onRename}
      />,
    );

    await user.click(screen.getByRole("button", { name: /rename project/i }));
    const input = screen.getByRole("textbox", {
      name: /project display name/i,
    });

    await user.clear(input);
    await user.type(input, "  Payments API  {Enter}");

    expect(onRename).toHaveBeenCalledWith("Payments API");
  });

  it("cancels inline rename when pressing Escape", async () => {
    const user = userEvent.setup();
    const onRename = vi.fn();

    render(
      <ProjectNameEditor
        name="xyz"
        path="D:\\Code\\xyz"
        onRename={onRename}
      />,
    );

    await user.click(screen.getByRole("button", { name: /rename project/i }));
    const input = screen.getByRole("textbox", {
      name: /project display name/i,
    });

    await user.clear(input);
    await user.type(input, "Temporary{Escape}");

    expect(onRename).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "xyz" })).toBeInTheDocument();
  });

  it("disables saving when the input is blank or whitespace only", async () => {
    const user = userEvent.setup();
    const onRename = vi.fn();

    render(
      <ProjectNameEditor
        name="xyz"
        path="D:\\Code\\xyz"
        onRename={onRename}
      />,
    );

    await user.click(screen.getByRole("button", { name: /rename project/i }));
    const input = screen.getByRole("textbox", {
      name: /project display name/i,
    });

    await user.clear(input);
    await user.type(input, "   ");

    expect(
      screen.getByRole("button", { name: /save project name/i }),
    ).toBeDisabled();
    expect(onRename).not.toHaveBeenCalled();
  });

  it("offers a reset button when a custom display name differs from the folder name", async () => {
    const user = userEvent.setup();
    const onRename = vi.fn();

    render(
      <ProjectNameEditor
        name="Payments API"
        path="D:\\Code\\xyz"
        onRename={onRename}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /reset to folder name/i }),
    );
    expect(onRename).toHaveBeenCalledWith("xyz");
  });
});
