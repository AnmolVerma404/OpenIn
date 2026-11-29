import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { mockMatchMedia } from "@/test/setup";
import { useProjectStore } from "@/store/use-project-store";
import App from "./App";

describe("App", () => {
  beforeEach(() => {
    useProjectStore.getState().reset();
  });

  it("renders an empty onboarding workspace on a fresh install", () => {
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
    expect(screen.getByText(/no projects yet/i)).toBeInTheDocument();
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

  it("adds and selects a dropped folder via global window drag-and-drop", () => {
    mockMatchMedia(false);
    render(<App />);

    fireEvent.dragEnter(window);
    expect(
      screen.getByText(/drop folder to add to openin/i),
    ).toBeInTheDocument();

    fireEvent.drop(window, {
      dataTransfer: {
        files: [],
        getData: (type: string) =>
          type === "text/uri-list" ? "file:///D:/Code/DroppedApp/" : "",
      },
    });

    expect(
      screen.queryByText(/drop folder to add to openin/i),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "DroppedApp" }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("project-path")).toHaveTextContent(
      "D:\\Code\\DroppedApp",
    );
  });

  it("ignores dropped files and displays a folder-only alert banner", () => {
    mockMatchMedia(false);
    render(<App />);

    const initialCount = useProjectStore.getState().projects.length;

    fireEvent.drop(window, {
      dataTransfer: {
        files: [{ name: "notes.txt", path: "D:\\Code\\notes.txt" }],
        items: [{ webkitGetAsEntry: () => ({ isDirectory: false, name: "notes.txt" }) }],
        getData: () => "",
      },
    });

    expect(useProjectStore.getState().projects).toHaveLength(initialCount);
    expect(screen.getByRole("alert")).toHaveTextContent(
      /only folders can be added to openin/i,
    );
  });
});
