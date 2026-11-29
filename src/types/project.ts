/**
 * Supported code editor / IDE identifiers.
 * Designed to be extensible across editors from day one while defaulting to VS Code.
 */
export type IdeId = "vscode" | "cursor" | "webstorm" | "intellij" | "zed";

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
}

/**
 * Partial update payload for modifying an existing project.
 * Passing `{ defaultIde: undefined }` explicitly clears a per-folder override
 * so the project falls back to the global default IDE.
 */
export type ProjectUpdate = Partial<
  Pick<Project, "name" | "path" | "defaultIde" | "pinned">
>;
