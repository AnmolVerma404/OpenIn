import type { Project } from "@/types/project";

/**
 * Sample workspace fixtures used strictly in unit and integration tests.
 * Never imported into production application code.
 */
export const MOCK_PROJECTS: readonly Project[] = [
  {
    id: "proj-openin",
    name: "OpenIn",
    path: "/Users/dev/workspace/openin",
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
