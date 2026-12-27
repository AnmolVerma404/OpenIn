import { beforeEach, describe, expect, it, vi } from "vitest";
import { invoke, isTauri } from "@tauri-apps/api/core";
import {
  detectGitRemotes,
  mapDetectedRemotesToLinks,
  mergeCustomLinks,
  mergeDetectedGitLinks,
  normalizeCustomLinkUrl,
  sanitizeProjectLinks,
  validateWebUrl,
} from "./git-remotes";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(),
  isTauri: vi.fn(),
}));

describe("git-remotes", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("validates only safe http and https URLs", () => {
    expect(validateWebUrl("https://github.com/org/repo")).toBe(
      "https://github.com/org/repo",
    );
    expect(validateWebUrl("http://git.local/team/app")).toBe(
      "http://git.local/team/app",
    );
    expect(validateWebUrl("javascript:alert(1)")).toBeNull();
    expect(validateWebUrl("file:///etc/passwd")).toBeNull();
    expect(validateWebUrl("not-a-url")).toBeNull();
    expect(validateWebUrl("")).toBeNull();
  });

  it("sanitizes and deduplicates persisted project links", () => {
    const sanitized = sanitizeProjectLinks([
      {
        id: "git-origin",
        label: "GitHub",
        url: "https://github.com/org/app",
        kind: "git",
        provider: "github",
        remoteName: "origin",
      },
      {
        id: "git-dup",
        label: "Duplicate",
        url: "HTTPS://GITHUB.COM/ORG/APP",
        kind: "git",
        provider: "github",
      },
      {
        id: "bad-scheme",
        label: "Evil",
        url: "javascript:alert(1)",
        kind: "custom",
      },
      {
        id: "custom-docs",
        label: "Docs",
        url: "https://docs.example.com",
        kind: "custom",
      },
    ]);

    expect(sanitized).toEqual([
      {
        id: "git-origin",
        label: "GitHub",
        url: "https://github.com/org/app",
        kind: "git",
        provider: "github",
        remoteName: "origin",
      },
      {
        id: "custom-docs",
        label: "Docs",
        url: "https://docs.example.com",
        kind: "custom",
      },
    ]);
  });

  it("invokes Rust detect_git_remotes inside Tauri, returns preview in browser, and surfaces errors", async () => {
    vi.mocked(isTauri).mockReturnValue(false);
    expect(await detectGitRemotes("/Users/dev/app")).toEqual({
      mode: "preview",
      links: [],
    });
    expect(invoke).not.toHaveBeenCalled();

    vi.mocked(isTauri).mockReturnValue(true);
    vi.mocked(invoke).mockResolvedValueOnce([
      {
        remoteName: "origin",
        url: "https://gitlab.com/team/app",
        provider: "gitlab",
        label: "GitLab",
      },
    ]);

    const detected = await detectGitRemotes("/Users/dev/app");
    expect(invoke).toHaveBeenCalledWith("detect_git_remotes", {
      path: "/Users/dev/app",
    });
    expect(detected).toEqual({
      mode: "scanned",
      links: [
        {
          id: "git-origin",
          label: "GitLab",
          url: "https://gitlab.com/team/app",
          kind: "git",
          provider: "gitlab",
          remoteName: "origin",
        },
      ],
    });

    vi.mocked(invoke).mockRejectedValueOnce(
      "Folder does not exist on disk: /Users/dev/missing",
    );
    await expect(detectGitRemotes("/Users/dev/missing")).rejects.toThrow(
      "Folder does not exist on disk: /Users/dev/missing",
    );
  });

  it("replaces stale git links while preserving existing custom links", () => {
    const existing = [
      {
        id: "git-origin",
        label: "GitHub",
        url: "https://github.com/old/repo",
        kind: "git" as const,
        provider: "github" as const,
        remoteName: "origin",
      },
      {
        id: "custom-1",
        label: "Docs",
        url: "https://docs.example.com",
        kind: "custom" as const,
      },
    ];

    const freshlyDetected = mapDetectedRemotesToLinks([
      {
        remoteName: "origin",
        url: "https://bitbucket.org/team/repo",
        provider: "bitbucket",
        label: "Bitbucket",
      },
    ]);

    const merged = mergeDetectedGitLinks(existing, freshlyDetected);
    expect(merged).toEqual([
      {
        id: "git-origin",
        label: "Bitbucket",
        url: "https://bitbucket.org/team/repo",
        kind: "git",
        provider: "bitbucket",
        remoteName: "origin",
      },
      {
        id: "custom-1",
        label: "Docs",
        url: "https://docs.example.com",
        kind: "custom",
      },
    ]);
  });

  it("normalizes custom link URLs and merges custom links without affecting Git links", () => {
    expect(normalizeCustomLinkUrl("docs.example.com/guide")).toBe(
      "https://docs.example.com/guide",
    );
    expect(normalizeCustomLinkUrl("http://localhost:3000")).toBe(
      "http://localhost:3000",
    );
    expect(normalizeCustomLinkUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeCustomLinkUrl("not a url")).toBeNull();
    expect(normalizeCustomLinkUrl("singleword")).toBeNull();

    const merged = mergeCustomLinks(
      [
        {
          id: "git-origin",
          label: "GitHub",
          url: "https://github.com/org/repo",
          kind: "git",
          provider: "github",
          remoteName: "origin",
        },
      ],
      [
        {
          id: "link-1",
          label: "Staging",
          url: "https://staging.example.com",
          kind: "custom",
        },
        {
          id: "link-dup-git",
          label: "Dup",
          url: "https://github.com/org/repo",
          kind: "custom",
        },
      ],
    );

    expect(merged).toHaveLength(2);
    expect(merged[0].kind).toBe("git");
    expect(merged[1].label).toBe("Staging");
  });
});
