import { invoke, isTauri } from "@tauri-apps/api/core";

export type McpPlatform = "windows" | "macos" | "linux";

export interface McpServerConfig {
  serverName: string;
  command: string;
  args: string[];
  platform: McpPlatform;
  /** True when showing a synthetic OS placeholder outside the Tauri desktop runtime. */
  isPreviewFallback?: boolean;
}

export interface McpToolSummary {
  name: string;
  description: string;
}

/**
 * Tools exposed by OpenIn's local stdio MCP server (`--mcp`).
 */
export const MCP_TOOLS_SUMMARY: readonly McpToolSummary[] = [
  {
    name: "list_projects",
    description: "List or search saved project folders and their resolved IDEs.",
  },
  {
    name: "list_groups",
    description: "List saved Workspace Groups and their member folders.",
  },
  {
    name: "list_ides",
    description: "List built-in and Custom IDEs plus the Global Default IDE.",
  },
  {
    name: "open_project",
    description: "Launch a saved project in its default or requested IDE.",
  },
  {
    name: "open_group",
    description: "Launch all folders in a Workspace Group simultaneously.",
  },
  {
    name: "open_in_file_manager",
    description: "Open a saved project in File Explorer, Finder, or File Manager.",
  },
] as const;

/**
 * Example natural-language prompts users can try in Antigravity, Claude, or Cursor.
 */
export const MCP_EXAMPLE_PROMPTS: readonly string[] = [
  "List my projects in OpenIn",
  "Open Frontend in VS Code",
  "Open Backend in IntelliJ",
  "Open my Fullstack group",
] as const;

/**
 * Detect the browser's OS platform for preview fallback paths.
 */
export function detectBrowserPlatform(): McpPlatform {
  if (typeof navigator === "undefined") {
    return "linux";
  }

  const hint =
    `${navigator.platform ?? ""} ${navigator.userAgent ?? ""}`.toLowerCase();
  if (hint.includes("win")) {
    return "windows";
  }
  if (hint.includes("mac")) {
    return "macos";
  }
  return "linux";
}

/**
 * Return a generic OS-appropriate placeholder MCP configuration for browser preview.
 */
export function getFallbackMcpConfig(
  platform: McpPlatform = detectBrowserPlatform(),
): McpServerConfig {
  const command =
    platform === "windows"
      ? "C:\\Program Files\\OpenIn\\OpenIn.exe"
      : platform === "macos"
        ? "/Applications/OpenIn.app/Contents/MacOS/OpenIn"
        : "/usr/bin/openin";

  return {
    serverName: "openin",
    command,
    args: ["--mcp"],
    platform,
    isPreviewFallback: true,
  };
}

/**
 * Fetch the auto-detected MCP server config from the Tauri Rust backend,
 * falling back to a generic OS placeholder when running in browser preview.
 */
export async function fetchMcpServerConfig(): Promise<McpServerConfig> {
  if (!isTauri()) {
    return getFallbackMcpConfig();
  }

  try {
    const raw = await invoke<{
      serverName: string;
      command: string;
      args: string[];
      platform: string;
    }>("get_mcp_server_config");

    const platform: McpPlatform =
      raw.platform === "windows" ||
      raw.platform === "macos" ||
      raw.platform === "linux"
        ? raw.platform
        : detectBrowserPlatform();

    return {
      serverName: raw.serverName || "openin",
      command: raw.command,
      args: raw.args?.length ? raw.args : ["--mcp"],
      platform,
      isPreviewFallback: false,
    };
  } catch {
    return getFallbackMcpConfig();
  }
}

/**
 * Format the standard `mcpServers` JSON snippet compatible with
 * Antigravity (`mcp_config.json`), Claude Desktop, Cursor, and Windsurf.
 */
export function formatMcpJsonSnippet(config: McpServerConfig): string {
  return JSON.stringify(
    {
      mcpServers: {
        [config.serverName]: {
          command: config.command,
          args: config.args,
        },
      },
    },
    null,
    2,
  );
}

/**
 * Format the one-line Claude Code CLI command to register OpenIn as a stdio MCP server.
 */
export function formatClaudeCodeCommand(config: McpServerConfig): string {
  const escapedCommand = config.command.replace(/"/g, '\\"');
  const argsSuffix = config.args.join(" ");
  return `claude mcp add ${config.serverName} -- "${escapedCommand}" ${argsSuffix}`.trim();
}
