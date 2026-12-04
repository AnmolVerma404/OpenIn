import { afterEach, describe, expect, it, vi } from "vitest";
import * as tauriCore from "@tauri-apps/api/core";
import * as opener from "@tauri-apps/plugin-opener";
import {
  buildIdeCliDiscoveryPrompt,
  buildIdeCliSearchUrl,
  detectUserOs,
  openExternalUrl,
} from "./ide-discovery";

vi.mock("@tauri-apps/api/core", () => ({
  isTauri: vi.fn(() => false),
}));

vi.mock("@tauri-apps/plugin-opener", () => ({
  openUrl: vi.fn(),
}));

describe("ide-discovery helpers", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("detects Windows, macOS, and Linux from navigator metadata", () => {
    expect(
      detectUserOs({ platform: "Win32", userAgent: "Mozilla/5.0 (Windows NT 10.0)" }),
    ).toBe("Windows");
    expect(
      detectUserOs({ platform: "MacIntel", userAgent: "Mozilla/5.0 (Macintosh)" }),
    ).toBe("macOS");
    expect(
      detectUserOs({ platform: "Linux x86_64", userAgent: "Mozilla/5.0 (X11; Linux)" }),
    ).toBe("Linux");
  });

  it("builds an OS-aware CLI discovery prompt using the entered IDE name", () => {
    expect(buildIdeCliDiscoveryPrompt("Windsurf", "Windows")).toBe(
      "What is the terminal CLI command to open a folder in Windsurf on Windows? Please provide the exact command name and steps to enable it in PATH.",
    );
    expect(buildIdeCliDiscoveryPrompt("   ", "macOS")).toBe(
      "What is the terminal CLI command to open a folder in my code editor on macOS? Please provide the exact command name and steps to enable it in PATH.",
    );
  });

  it("builds an encoded search URL for the editor and OS", () => {
    const url = buildIdeCliSearchUrl("Sublime Text", "Linux");
    expect(url).toBe(
      "https://www.google.com/search?q=Sublime%20Text%20CLI%20command%20open%20folder%20Linux%20PATH",
    );
  });

  it("opens URLs via Tauri opener inside desktop runtime and window.open in browser", async () => {
    vi.mocked(tauriCore.isTauri).mockReturnValue(true);
    await openExternalUrl("https://example.com");
    expect(opener.openUrl).toHaveBeenCalledWith("https://example.com");

    vi.mocked(tauriCore.isTauri).mockReturnValue(false);
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    await openExternalUrl("https://example.org");
    expect(openSpy).toHaveBeenCalledWith(
      "https://example.org",
      "_blank",
      "noopener,noreferrer",
    );
    openSpy.mockRestore();
  });
});
