import { normalizeProjectPath } from "@/constants/ides";
import type { NewProjectInput, Project } from "@/types/project";

/**
 * Convert a `file://` URI (e.g. from OS drag-and-drop `text/uri-list`) into a
 * clean local filesystem path for Windows or POSIX.
 */
export function parseFileUriToPath(uri: string): string | null {
  const trimmed = uri.trim();
  if (!trimmed || !trimmed.toLowerCase().startsWith("file://")) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    let pathname = decodeURIComponent(parsed.pathname);

    // Windows drive paths in file URIs look like "/C:/Users/dev/project"
    if (/^\/[a-zA-Z]:\//.test(pathname)) {
      pathname = pathname.slice(1).replace(/\//g, "\\");
    } else if (parsed.hostname && parsed.hostname !== "localhost") {
      // UNC network share: file://server/share/folder -> \\server\share\folder
      pathname = `\\\\${parsed.hostname}${pathname.replace(/\//g, "\\")}`;
    }

    const normalized = normalizeProjectPath(pathname);
    return normalized || null;
  } catch {
    return null;
  }
}

/**
 * Check whether a plain-text string looks like a local filesystem path.
 */
function looksLikeFilesystemPath(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) {
    return false;
  }
  return (
    trimmed.startsWith("/") ||
    trimmed.startsWith("~/") ||
    /^[a-zA-Z]:[\\/]/.test(trimmed) ||
    trimmed.startsWith("\\\\")
  );
}

/**
 * Extract candidate folder paths from a browser `DataTransfer` payload.
 * Checks `text/uri-list`, dropped `File` objects (including Electron/Tauri `.path`
 * extensions when available), and `text/plain` filesystem paths.
 */
export function extractPathsFromDataTransfer(
  dataTransfer: DataTransfer | null | undefined,
): string[] {
  if (!dataTransfer) {
    return [];
  }

  const collected: string[] = [];

  // 1. Parse `text/uri-list` (standard OS drag-and-drop MIME type)
  if (typeof dataTransfer.getData === "function") {
    const uriList = dataTransfer.getData("text/uri-list");
    if (uriList) {
      for (const line of uriList.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) {
          continue;
        }
        const parsed = parseFileUriToPath(trimmed);
        if (parsed) {
          collected.push(parsed);
        }
      }
    }
  }

  // 2. Inspect dropped File objects when no URI list paths were found
  if (collected.length === 0 && dataTransfer.files && dataTransfer.files.length > 0) {
    for (const file of Array.from(dataTransfer.files)) {
      const fileWithPath = file as File & { path?: string };
      if (typeof fileWithPath.path === "string" && fileWithPath.path.trim()) {
        const normalized = normalizeProjectPath(fileWithPath.path);
        if (normalized) {
          collected.push(normalized);
        }
      } else if (file.name.trim()) {
        // Browser security sandboxes hide full paths; fall back to folder/file name in web preview.
        const normalized = normalizeProjectPath(file.name);
        if (normalized) {
          collected.push(normalized);
        }
      }
    }
  }

  // 3. Fallback to `text/plain` when it contains filesystem path lines
  if (collected.length === 0 && typeof dataTransfer.getData === "function") {
    const plainText = dataTransfer.getData("text/plain");
    if (plainText) {
      for (const line of plainText.split(/\r?\n/)) {
        if (looksLikeFilesystemPath(line)) {
          const normalized = normalizeProjectPath(line);
          if (normalized) {
            collected.push(normalized);
          }
        }
      }
    }
  }

  // Deduplicate while preserving order
  const seen = new Set<string>();
  return collected.filter((item) => {
    const key = item.toLowerCase();
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

/**
 * Normalize and add dropped folder paths into the workspace store.
 * Returns the list of added (or matched existing) projects.
 */
export function processDroppedPaths(
  paths: readonly string[],
  addProject: (input: NewProjectInput) => Project,
): Project[] {
  const results: Project[] = [];

  for (const rawPath of paths) {
    const normalized = normalizeProjectPath(rawPath);
    if (!normalized) {
      continue;
    }
    results.push(addProject({ path: normalized }));
  }

  return results;
}
