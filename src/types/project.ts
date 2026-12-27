/**
 * Built-in code editor / IDE identifiers supported out of the box.
 */
export type BuiltInIdeId = "vscode" | "cursor" | "webstorm" | "intellij" | "zed";

/**
 * Supported code editor / IDE identifiers.
 * Accepts built-in presets as well as user-defined custom IDE IDs (e.g. `custom-windsurf`).
 */
export type IdeId = BuiltInIdeId | (string & {});

/**
 * User-defined custom IDE configuration persisted in `workspace.json`.
 */
export interface CustomIdeDefinition {
  /** Stable identifier prefixed with `custom-` (e.g. `custom-windsurf`). */
  id: string;
  /** Human-readable display name shown in the UI (e.g., `Windsurf`). */
  name: string;
  /** Executable name on PATH or absolute path (e.g., `windsurf`, `subl`). */
  command: string;
  /** Optional macOS `.app` bundle name used as an `open -a` fallback. */
  macosAppName?: string;
}

/**
 * Payload used when registering a new custom IDE.
 */
export interface NewCustomIdeInput {
  /** Human-readable editor name. */
  name: string;
  /** CLI command name or absolute path to executable. */
  command: string;
  /** Optional macOS `.app` fallback name. */
  macosAppName?: string;
}

/**
 * Partial update payload for editing an existing custom IDE.
 */
export type CustomIdeUpdate = Partial<
  Pick<CustomIdeDefinition, "name" | "command" | "macosAppName">
>;

/**
 * Metadata describing a supported IDE and the CLI executable used to launch it.
 */
export interface IdeDefinition {
  /** Stable identifier used in state and persisted configuration. */
  id: IdeId;
  /** Human-readable display name shown in the UI. */
  name: string;
  /** Default CLI command executed by the Tauri backend (e.g., `code <path>`). */
  command: string;
  /** Short description for settings and tooltips. */
  description: string;
  /** True when registered by the user as a custom IDE. */
  isCustom?: boolean;
  /** Optional macOS `.app` bundle name for custom IDEs. */
  macosAppName?: string;
}

/**
 * Recognized Git hosting providers for repository quick links and brand icons.
 */
export type GitProvider =
  | "github"
  | "gitlab"
  | "bitbucket"
  | "azure"
  | "codeberg"
  | "git";

/**
 * Category of a web link attached to a project folder.
 */
export type ProjectLinkKind = "git" | "custom";

/**
 * A validated external web link associated with a project folder
 * (auto-detected Git repository remotes or user-added custom links).
 */
export interface ProjectLink {
  /** Stable identifier for the link entry. */
  id: string;
  /** Human-readable display label (e.g., "GitHub", "GitLab", "Docs"). */
  label: string;
  /** Validated `http://` or `https://` URL. */
  url: string;
  /** Distinguishes auto-detected Git remotes from manual custom links. */
  kind: ProjectLinkKind;
  /** Optional Git host provider identifier used for rendering brand icons. */
  provider?: GitProvider;
  /** Optional Git remote name (e.g., "origin", "upstream"). */
  remoteName?: string;
}

/**
 * Represents a developer project folder tracked by OpenIn.
 */
export interface Project {
  /** Unique stable identifier for the project. */
  id: string;
  /** Display name for the project (defaults to the folder's basename). */
  name: string;
  /** Absolute filesystem path to the project directory. */
  path: string;
  /**
   * Optional per-folder IDE override.
   * When omitted (`undefined`), the project inherits the global `defaultIde`.
   */
  defaultIde?: IdeId;
  /** Whether the project is pinned to the top of the sidebar. */
  pinned?: boolean;
  /** Optional validated web links associated with this folder (e.g., detected Git remotes). */
  links?: ProjectLink[];
}

/**
 * Payload used when adding a new project folder to the workspace store.
 */
export interface NewProjectInput {
  /** Optional custom name; derived from the folder path if omitted or blank. */
  name?: string;
  /** Absolute filesystem path to the project folder. */
  path: string;
  /** Optional per-folder IDE override. */
  defaultIde?: IdeId;
  /** Optional pre-populated project links. */
  links?: ProjectLink[];
}

/**
 * Partial update payload for modifying an existing project.
 * Passing `{ defaultIde: undefined }` explicitly clears a per-folder override
 * so the project falls back to the global default IDE.
 */
export type ProjectUpdate = Partial<
  Pick<Project, "name" | "path" | "defaultIde" | "pinned" | "links">
>;

/**
 * A named collection of project folders that can be launched simultaneously ("Open All").
 */
export interface ProjectGroup {
  /** Unique stable identifier for the workspace group. */
  id: string;
  /** Human-readable display name (e.g., "Full-Stack App", "Payments Platform"). */
  name: string;
  /** Ordered list of member `Project.id` references belonging to this group. */
  projectIds: string[];
  /**
   * Optional group-level IDE override applied when launching the group.
   * When omitted (`undefined`), each member folder launches in its own resolved IDE.
   */
  defaultIde?: IdeId;
}

/**
 * Payload used when creating a new workspace group.
 */
export interface NewProjectGroupInput {
  /** Display name for the group. */
  name: string;
  /** Initial member project IDs (defaults to empty). */
  projectIds?: string[];
  /** Optional group-level IDE override. */
  defaultIde?: IdeId;
}

/**
 * Partial update payload for modifying an existing workspace group.
 * Passing `{ defaultIde: undefined }` reverts to launching each folder in its own editor.
 */
export type ProjectGroupUpdate = Partial<
  Pick<ProjectGroup, "name" | "projectIds" | "defaultIde">
>;
