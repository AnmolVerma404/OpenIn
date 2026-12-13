import { describe, expect, it, vi, beforeEach } from "vitest";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  fetchMcpServerConfig,
  formatClaudeCodeCommand,
  formatMcpJsonSnippet,
  getFallbackMcpConfig,
} from "./mcp-config";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
  isTauri: vi.fn(),
}));

describe("mcp-config", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns OS-appropriate generic fallback paths in browser preview", async () => {
    vi.mocked(isTauri).mockReturnValue(false);

    const win = getFallbackMcpConfig("windows");
    expect(win.command).toBe("C:\\Program Files\\OpenIn\\OpenIn.exe");
    expect(win.args).toEqual(["--mcp"]);
    expect(win.isPreviewFallback).toBe(true);

    const mac = getFallbackMcpConfig("macos");
    expect(mac.command).toBe("/Applications/OpenIn.app/Contents/MacOS/OpenIn");

    const linux = getFallbackMcpConfig("linux");
    expect(linux.command).toBe("/usr/bin/openin");

    const fetched = await fetchMcpServerConfig();
    expect(fetched.isPreviewFallback).toBe(true);
    expect(invoke).not.toHaveBeenCalled();
  });

  it("fetches auto-detected executable path from Tauri backend", async () => {
    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(invoke).mockResolvedValueOnce({
      serverName: "openin",
      command: "C:\\Program Files\\OpenIn\\OpenIn.exe",
      args: ["--mcp"],
      platform: "windows",
    });

    const config = await fetchMcpServerConfig();
    expect(invoke).toHaveBeenCalledWith("get_mcp_server_config");
    expect(config).toEqual({
      serverName: "openin",
      command: "C:\\Program Files\\OpenIn\\OpenIn.exe",
      args: ["--mcp"],
      platform: "windows",
      isPreviewFallback: false,
    });
  });

  it("formats valid JSON and Claude Code CLI snippets with proper escaping", () => {
    const config = getFallbackMcpConfig("windows");
    const jsonSnippet = formatMcpJsonSnippet(config);
    const parsed = JSON.parse(jsonSnippet) as {
      mcpServers: { openin: { command: string; args: string[] } };
    };

    expect(parsed.mcpServers.openin.command).toBe(
      "C:\\Program Files\\OpenIn\\OpenIn.exe",
    );
    expect(parsed.mcpServers.openin.args).toEqual(["--mcp"]);

    expect(formatClaudeCodeCommand(config)).toBe(
      'claude mcp add openin -- "C:\\Program Files\\OpenIn\\OpenIn.exe" --mcp',
    );
  });
});
