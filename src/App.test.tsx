import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { mockMatchMedia } from "@/test/setup";
import App from "./App";

describe("App", () => {
  it("renders the desktop layout skeleton with sidebar and main pane", () => {
    mockMatchMedia(false);
    render(<App />);

    expect(
      screen.getByRole("complementary", { name: /project sidebar/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("main", { name: /workspace details/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: /welcome to openin/i }),
    ).toBeInTheDocument();
  });

  it("toggles between light, dark, and system themes via the theme menu", async () => {
    mockMatchMedia(false);
    const user = userEvent.setup();
    render(<App />);

    // Defaults to system (resolved to light under our mock)
    expect(document.documentElement).toHaveClass("light");

    // Open theme menu and switch to Dark
    await user.click(screen.getByRole("button", { name: /toggle theme/i }));
    await user.click(await screen.findByRole("menuitem", { name: /dark/i }));

    expect(document.documentElement).toHaveClass("dark");
    expect(screen.getByText(/theme: dark/i)).toBeInTheDocument();

    // Open theme menu and switch to Light
    await user.click(screen.getByRole("button", { name: /toggle theme/i }));
    await user.click(await screen.findByRole("menuitem", { name: /light/i }));

    expect(document.documentElement).toHaveClass("light");
    expect(screen.getByText(/theme: light/i)).toBeInTheDocument();

    // Switch back to System
    await user.click(screen.getByRole("button", { name: /toggle theme/i }));
    await user.click(await screen.findByRole("menuitem", { name: /system/i }));

    expect(screen.getByText(/theme: system \(light\)/i)).toBeInTheDocument();
  });
});
