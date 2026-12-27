import { invoke, isTauri } from "@tauri-apps/api/core";
import type {
  GitProvider,
  Project,
  ProjectLink,
  ProjectLinkKind,
} from "@/types/project";

export interface DetectedGitRemote {
  remoteName: string;
  url: string;
  provider: string;
  label: string;
}

const VALID_GIT_PROVIDERS = new Set<GitProvider>([
  "github",
  "gitlab",
  "bitbucket",
  "azure",
  "codeberg",
  "git",
]);

/**
 * Normalize an arbitrary provider string into a known `GitProvider`.
 */
export function normalizeGitProvider(raw: unknown): GitProvider {
  if (
    typeof raw === "string" &&
    VALID_GIT_PROVIDERS.has(raw as GitProvider)
  ) {
    return raw as GitProvider;
  }
  return "git";
}

/**
 * Validate that a URL uses `http:` or `https:` and return its trimmed string,
 * or `null` for invalid or unsafe schemes (`javascript:`, `file:`, etc.).
 */
export function validateWebUrl(raw: unknown): string | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return trimmed;
  } catch {
    return null;
  }
}

/**
 * Sanitize and deduplicate a persisted `Project.links` array, dropping invalid entries
 * and unsafe non-HTTP(S) URLs.
 */
export function sanitizeProjectLinks(rawLinks: unknown): ProjectLink[] {
  if (!Array.isArray(rawLinks)) {
    return [];
  }

  const seenIds = new Set<string>();
  const seenUrls = new Set<string>();
  const result: ProjectLink[] = [];

  for (const item of rawLinks) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }

    const candidate = item as Record<string, unknown>;
    const id = typeof candidate.id === "string" ? candidate.id.trim() : "";
    const label =
      typeof candidate.label === "string" ? candidate.label.trim() : "";
    const url = validateWebUrl(candidate.url);
    const kind: ProjectLinkKind =
      candidate.kind === "git" || candidate.kind === "custom"
        ? candidate.kind
        : "custom";

    if (!id || !label || !url) {
      continue;
    }

    const urlKey = url.toLowerCase();
    if (seenIds.has(id) || seenUrls.has(urlKey)) {
      continue;
    }
    seenIds.add(id);
    seenUrls.add(urlKey);

    const link: ProjectLink = { id, label, url, kind };
    if (kind === "git") {
      link.provider = normalizeGitProvider(candidate.provider);
      if (typeof candidate.remoteName === "string") {
        const remoteName = candidate.remoteName.trim();
        if (remoteName) {
          link.remoteName = remoteName;
        }
      }
    }

    result.push(link);
  }

  return result;
}

/**
 * Convert Rust `DetectedGitRemote` results into persisted `ProjectLink` entries.
 */
export function mapDetectedRemotesToLinks(
  remotes: readonly DetectedGitRemote[],
): ProjectLink[] {
  const mapped: ProjectLink[] = [];
  const seenUrls = new Set<string>();

  for (const remote of remotes) {
    const url = validateWebUrl(remote.url);
    if (!url || seenUrls.has(url.toLowerCase())) {
      continue;
    }
    seenUrls.add(url.toLowerCase());

    const remoteName = remote.remoteName.trim() || "origin";
    const provider = normalizeGitProvider(remote.provider);
    const label = remote.label.trim() || "Git Repo";

    mapped.push({
      id: `git-${remoteName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      label,
      url,
      kind: "git",
      provider,
      remoteName,
    });
  }

  return mapped;
}

export interface GitRemoteScanResult {
  mode: "scanned" | "preview";
  links: ProjectLink[];
}

/**
 * Detect Git remote repository URLs strictly for `folderPath` via Tauri's
 * `detect_git_remotes` Rust command. Returns `{ mode: "preview", links: [] }`
 * when running outside the Tauri desktop runtime, and throws readable Errors
 * when the folder does not exist on disk.
 */
export async function detectGitRemotes(
  folderPath: string,
): Promise<GitRemoteScanResult> {
  if (!isTauri()) {
    return { mode: "preview", links: [] };
  }

  try {
    const remotes = await invoke<DetectedGitRemote[]>("detect_git_remotes", {
      path: folderPath,
    });
    return {
      mode: "scanned",
      links: mapDetectedRemotesToLinks(remotes),
    };
  } catch (error) {
    const detail =
      typeof error === "string"
        ? error
        : error instanceof Error
          ? error.message
          : "Could not scan folder for Git remotes.";
    throw new Error(detail);
  }
}

/**
 * Replace any previously detected Git links on a project with freshly scanned ones
 * while preserving user-defined custom links untouched.
 */
export function mergeDetectedGitLinks(
  existingLinks: readonly ProjectLink[] | undefined,
  detectedGitLinks: readonly ProjectLink[],
): ProjectLink[] {
  const customLinks = (existingLinks ?? []).filter(
    (link) => link.kind !== "git",
  );
  const gitUrls = new Set(
    detectedGitLinks.map((link) => link.url.toLowerCase()),
  );
  const dedupedCustom = customLinks.filter(
    (link) => !gitUrls.has(link.url.toLowerCase()),
  );
  return [...detectedGitLinks, ...dedupedCustom];
}

/**
 * Return only the Git repository links attached to a project.
 */
export function getGitLinks(project: Pick<Project, "links">): ProjectLink[] {
  return (project.links ?? []).filter((link) => link.kind === "git");
}

/**
 * Return only user-defined custom web links attached to a project.
 */
export function getCustomLinks(project: Pick<Project, "links">): ProjectLink[] {
  return (project.links ?? []).filter((link) => link.kind === "custom");
}

/**
 * Normalize and validate a user-entered custom link URL.
 * Automatically prepends `https://` when a bare domain (e.g. `docs.example.com/api`)
 * is entered, and strictly allows only `http:` and `https:` protocols.
 */
export function normalizeCustomLinkUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed)) {
    return null;
  }

  const candidate = /^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(trimmed)
    ? trimmed
    : trimmed.includes(".")
      ? `https://${trimmed}`
      : trimmed;

  const validated = validateWebUrl(candidate);
  if (!validated) {
    return null;
  }

  try {
    const parsed = new URL(validated);
    if (!parsed.hostname || (!parsed.hostname.includes(".") && parsed.hostname !== "localhost")) {
      return null;
    }
    return validated;
  } catch {
    return null;
  }
}

/**
 * Generate a unique identifier for a new user-defined custom project link.
 */
export function generateCustomLinkId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `link-${crypto.randomUUID()}`;
  }
  return `link-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Replace user-defined custom links on a project while preserving any
 * auto-detected Git repository links untouched.
 */
export function mergeCustomLinks(
  existingLinks: readonly ProjectLink[] | undefined,
  nextCustomLinks: readonly ProjectLink[],
): ProjectLink[] {
  const gitLinks = (existingLinks ?? []).filter((link) => link.kind === "git");
  const seenUrls = new Set(gitLinks.map((link) => link.url.toLowerCase()));
  const dedupedCustom: ProjectLink[] = [];

  for (const link of nextCustomLinks) {
    const key = link.url.toLowerCase();
    if (seenUrls.has(key)) {
      continue;
    }
    seenUrls.add(key);
    dedupedCustom.push({
      id: link.id,
      label: link.label.trim(),
      url: link.url.trim(),
      kind: "custom",
    });
  }

  return [...gitLinks, ...dedupedCustom];
}
