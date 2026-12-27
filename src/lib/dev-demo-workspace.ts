import { DEFAULT_GLOBAL_IDE } from "@/constants/ides";
import { detectUserOs, type SupportedOs } from "@/lib/ide-discovery";
import type { PersistedWorkspace } from "@/lib/workspace-storage";

/**
 * Build a clean, generic synthetic demo workspace for local development (`npm run dev` /
 * `npm run tauri dev`) so contributors never modify or leak their real production folders.
 */
export function createDevDemoWorkspace(
  os: SupportedOs = detectUserOs(),
): PersistedWorkspace {
  const basePath = os === "Windows" ? "C:\\Projects" : "/Users/dev/Projects";
  const sep = os === "Windows" ? "\\" : "/";

  return {
    defaultIde: DEFAULT_GLOBAL_IDE,
    customIdes: [],
    projects: [
      {
        id: "demo-folder-1",
        name: "Folder 1",
        path: `${basePath}${sep}Folder 1`,
        pinned: true,
        links: [
          {
            id: "git-origin",
            label: "GitHub",
            url: "https://github.com/example/folder-1",
            kind: "git",
            provider: "github",
            remoteName: "origin",
          },
          {
            id: "link-docs",
            label: "Docs",
            url: "https://docs.example.com/folder-1",
            kind: "custom",
          },
        ],
      },
      {
        id: "demo-folder-2",
        name: "Folder 2",
        path: `${basePath}${sep}Folder 2`,
        links: [
          {
            id: "git-origin",
            label: "GitHub",
            url: "https://github.com/example/folder-2",
            kind: "git",
            provider: "github",
            remoteName: "origin",
          },
          {
            id: "git-upstream",
            label: "GitLab",
            url: "https://gitlab.com/example/folder-2",
            kind: "git",
            provider: "gitlab",
            remoteName: "upstream",
          },
        ],
      },
      {
        id: "demo-folder-3",
        name: "Folder 3",
        path: `${basePath}${sep}Folder 3`,
      },
      {
        id: "demo-folder-4",
        name: "Folder 4",
        path: `${basePath}${sep}Folder 4`,
      },
    ],
    groups: [
      {
        id: "demo-group-1",
        name: "Test Group 1",
        projectIds: ["demo-folder-1", "demo-folder-2", "demo-folder-3"],
      },
    ],
  };
}
