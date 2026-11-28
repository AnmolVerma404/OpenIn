import type { Project } from "@/types/project";

/**
 * Initial mock workspace projects used during frontend development (Phases 2–3)
 * before persistent filesystem storage is wired up in Phase 4.
 */
export const MOCK_PROJECTS: readonly Project[] = [
  {
    id: "proj-openin",
    name: "OpenIn",
    path: "/Users/dev/workspace/openin",
    // Inherits the global default IDE (VS Code by default)
  },
  {
    id: "proj-api-gateway",
    name: "api-gateway",
    path: "/Users/dev/workspace/api-gateway",
    defaultIde: "cursor",
  },
  {
    id: "proj-design-system",
    name: "design-system",
    path: "/Users/dev/workspace/design-system",
    defaultIde: "webstorm",
  },
  {
    id: "proj-rust-cli",
    name: "rust-cli-tools",
    path: "D:\\Code\\Personal_Projects\\rust-cli-tools",
  },
];
