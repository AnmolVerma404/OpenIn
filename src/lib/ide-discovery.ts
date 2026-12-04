import { isTauri } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";

export type SupportedOs = "Windows" | "macOS" | "Linux";

/**
 * Detect the user's operating system from `navigator` metadata for OS-aware CLI discovery guidance.
 */
export function detectUserOs(
  nav: Pick<Navigator, "platform" | "userAgent"> | undefined = typeof navigator !==
  "undefined"
    ? navigator
    : undefined,
): SupportedOs {
  const source = `${nav?.platform ?? ""} ${nav?.userAgent ?? ""}`.toLowerCase();

  if (source.includes("win")) {
    return "Windows";
  }
  if (source.includes("mac") || source.includes("darwin")) {
    return "macOS";
  }
  return "Linux";
}

/**
 * Generate a ready-to-paste prompt for discovering how to launch a folder
 * in a custom IDE from the terminal on the user's OS.
 */
export function buildIdeCliDiscoveryPrompt(
  ideName: string,
  os: SupportedOs,
): string {
  const trimmedName = ideName.trim() || "my code editor";
  return `What is the terminal CLI command to open a folder in ${trimmedName} on ${os}? Please provide the exact command name and steps to enable it in PATH.`;
}

/**
 * Build a web search URL for discovering an editor's CLI command on the user's OS.
 */
export function buildIdeCliSearchUrl(
  ideName: string,
  os: SupportedOs,
): string {
  const trimmedName = ideName.trim() || "code editor";
  const query = `${trimmedName} CLI command open folder ${os} PATH`;
  return `https://www.google.com/search?q=${encodeURIComponent(query)}`;
}

/**
 * Open an external URL in the user's default browser using Tauri's opener plugin,
 * or `window.open` when running in browser preview mode.
 */
export async function openExternalUrl(url: string): Promise<void> {
  if (isTauri()) {
    await openUrl(url);
    return;
  }

  if (typeof window !== "undefined") {
    window.open(url, "_blank", "noopener,noreferrer");
  }
}
