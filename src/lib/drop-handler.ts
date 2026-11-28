import { normalizeProjectPath } from "@/constants/ides";
import type { NewProjectInput, Project } from "@/types/project";

export interface DropExtractionResult {
  /** Valid folder paths extracted from the drop payload. */
  paths: string[];
  /** Number of dropped entries explicitly identified as non-folder files and skipped. */
  rejectedCount: number;
}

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
 * Inspect `DataTransferItemList` (when available in browser drag-and-drop) to detect
 * whether dropped entries are directories or regular files via `webkitGetAsEntry()`.
 */
function inspectDataTransferItems(dataTransfer: DataTransfer): {
  hasEntries: boolean;
  directoryNames: Set<string>;
  rejectedFileCount: number;
} {
  const directoryNames = new Set<string>();
  let hasEntries = false;
  let rejectedFileCount = 0;

  if (!dataTransfer.items || dataTransfer.items.length === 0) {
    return { hasEntries, directoryNames, rejectedFileCount };
  }

  for (const item of Array.from(dataTransfer.items)) {
    const itemWithEntry = item as DataTransferItem & {
      webkitGetAsEntry?: () => { isDirectory: boolean; name?: string } | null;
    };
    if (typeof itemWithEntry.webkitGetAsEntry !== "function") {
      continue;
    }

    const entry = itemWithEntry.webkitGetAsEntry();
    if (!entry) {
      continue;
    }

    hasEntries = true;
    if (entry.isDirectory) {
      if (entry.name) {
        directoryNames.add(entry.name.toLowerCase());
      }
    } else {
      rejectedFileCount += 1;
    }
  }

  return { hasEntries, directoryNames, rejectedFileCount };
}

/**
 * Extract candidate folder paths and rejected file count from a browser `DataTransfer`.
 * Skips any entry identified as a regular file via `webkitGetAsEntry()`.
 */
export function extractDropCandidates(
  dataTransfer: DataTransfer | null | undefined,
): DropExtractionResult {
  if (!dataTransfer) {
    return { paths: [], rejectedCount: 0 };
  }

  const { hasEntries, directoryNames, rejectedFileCount } =
    inspectDataTransferItems(dataTransfer);

  // If browser entries were inspected and none were directories, reject everything.
  if (hasEntries && directoryNames.size === 0 && rejectedFileCount > 0) {
    return { paths: [], rejectedCount: rejectedFileCount };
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
      if (
        hasEntries &&
        directoryNames.size > 0 &&
        !directoryNames.has(file.name.toLowerCase())
      ) {
        continue;
      }

      const fileWithPath = file as File & { path?: string };
      if (typeof fileWithPath.path === "string" && fileWithPath.path.trim()) {
        const normalized = normalizeProjectPath(fileWithPath.path);
        if (normalized) {
          collected.push(normalized);
        }
      } else if (file.name.trim()) {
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
  const uniquePaths = collected.filter((item) => {
    const key = item.toLowerCase();
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });

  return {
    paths: uniquePaths,
    rejectedCount: rejectedFileCount,
  };
}

/**
 * Convenience helper returning only the valid extracted folder paths.
 */
export function extractPathsFromDataTransfer(
  dataTransfer: DataTransfer | null | undefined,
): string[] {
  return extractDropCandidates(dataTransfer).paths;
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
