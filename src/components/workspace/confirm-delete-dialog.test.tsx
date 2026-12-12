import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDeleteDialog } from "./confirm-delete-dialog";

describe("ConfirmDeleteDialog", () => {
  it("cancels without calling onConfirm when Cancel is clicked", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <ConfirmDeleteDialog
        open={true}
        onOpenChange={onOpenChange}
        title='Remove "Demo App"?'
        description="Your files on disk will not be deleted."
        confirmLabel="Remove"
        onConfirm={onConfirm}
      />,
    );

    await user.click(screen.getByRole("button", { name: /^cancel$/i }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("calls onConfirm and closes when the destructive confirm button is clicked", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onOpenChange = vi.fn();

    render(
      <ConfirmDeleteDialog
        open={true}
        onOpenChange={onOpenChange}
        title='Delete group "Core Stack"?'
        description="Your project folders will remain safely in OpenIn."
        confirmLabel="Delete Group"
        onConfirm={onConfirm}
      />,
    );

    await user.click(screen.getByRole("button", { name: /delete group/i }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
