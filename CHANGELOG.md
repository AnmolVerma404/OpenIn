# Changelog

All notable changes to **OpenIn** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.8.0] - 2026-12-27

### Added
- **Custom Project Web Links (#68):**
  - Added a **Manage Links** dialog (`ManageProjectLinksDialog`) accessible via `...` → **Add Link... / Manage Links...** in `ProjectDetails` so users can add, edit, open, and remove multiple validated `http://` / `https://` links (Docs, Staging, Production, Jira, Figma, etc.) per project folder.
  - Renders a compact clickable **Links** pill row in `ProjectDetails` only when custom links exist (zero extra clutter when empty), while keeping auto-detected Git remotes separate and persisting everything in `workspace.json` and portable JSON backups.
- **Git Repository Auto-Detection & Quick Open Button (#67):**
  - Added Rust `detect_git_remotes` command (`src-tauri/src/git.rs`) that reads only the target folder's direct `.git/config` (and `.git` worktree/submodule pointers) without traversing parent or nested directories, normalizing SSH and HTTPS remotes for GitHub, GitLab, Bitbucket, Azure DevOps, Codeberg, and self-hosted Git servers.
  - Added extensible `links?: ProjectLink[]` persistence in `workspace.json` and portable JSON Backup & Restore, auto-detecting Git remotes when adding new folders and supporting on-demand scanning via **Detect Git Repository** in `ProjectDetails`'s `...` overflow menu.
  - Added provider-branded SVG icons (`GitProviderIcon`) and an adaptive `GitRemoteButton` beside the **Folder Path** in `ProjectDetails` only (hidden when 0 remotes, single button for 1 remote, dropdown for multiple remotes).
- **Remember Last Active Selection (#66):**
  - Persisted the last selected project folder or Workspace Group (`lastSelection`) in `workspace.json` (`workspace.dev.json` in dev mode) so reopening OpenIn restores your exact active view instead of resetting to the first folder.
  - Added graceful fallback to the first available project if the previously selected item was removed.

## [0.7.0] - 2026-12-20

### Added
- **Isolated Dev Workspace Storage & Generic Demo Seed (#62):**
  - Isolated local development (`npm run dev` and `npm run tauri dev`) to use `workspace.dev.json` (`openin-workspace-dev` in browser preview) so local testing and screenshots never touch or expose the installed app's production `workspace.json`.
  - Automatically seeds clean generic demo data (`Test Group 1` with `Folder 1`, `Folder 2`, `Folder 3`, plus standalone `Folder 4`) on first dev launch, adds a dev-only `DEV` indicator and **Reset Demo** button in the sidebar, and adds `.dev-workspace/` to `.gitignore`.
- **Add Folder Action in Workspace Group Menu (#60):**
  - Added an **Add Folder** option directly inside each Workspace Group's `...` overflow menu (`GroupActionsMenu`) so users can add saved projects or browse for new folders from disk directly into a group without opening `GroupDetails` first.
  - Automatically expands the target group in the sidebar when a folder is added.
- **Quick Open in File Explorer / Finder Button (#57):**
  - Added a dedicated OS-aware icon button (*Open in File Explorer*, *Reveal in Finder*, or *Open in File Manager*) directly beside the **Folder Path** container in `ProjectDetails` for one-click access without opening the `...` overflow menu.

### Fixed
- **macOS Workspace Group Window Merging (#56):**
  - Fixed Workspace Group launching on macOS so each member folder opens in its own dedicated VS Code / Cursor window instead of merging all folders into a single multi-root window.
  - Extended macOS executable resolution in `src-tauri/src/launcher.rs` to check standard CLI directories (`/opt/homebrew/bin`, `/usr/local/bin`, `~/.local/bin`) and bundled `.app` CLIs (such as `/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code` and `/Applications/Cursor.app/Contents/Resources/app/bin/cursor`), passed `--new-window` for VS Code and Cursor launches, and changed `openGroupInIde()` to launch group folders sequentially.

## [0.6.0] - 2026-12-13

### Added
- **In-App MCP Setup Dialog (#49):**
  - Added Rust `get_mcp_server_config` command (`std::env::current_exe()`) to auto-detect the installed OpenIn executable path and platform.
  - Added an **MCP Server Setup** dialog in the sidebar footer with one-click **Copy JSON** (for Antigravity, Claude Desktop, Cursor, and Windsurf), one-click **Copy Command** (for Claude Code CLI), available tool overview, and example prompts.
  - Documented MCP setup and available tools in `README.md`.
- **Local Stdio MCP Server (`--mcp`) (#50):**
  - Added a built-in Model Context Protocol (MCP) JSON-RPC 2.0 server (`src-tauri/src/mcp.rs`) accessible by running OpenIn with `--mcp` (and optional `--workspace <path>`), requiring zero external runtimes.
  - Exposed 6 read + launch MCP tools (`list_projects`, `list_groups`, `list_ides`, `open_project`, `open_group`, and `open_in_file_manager`) that read `workspace.json` fresh on each request and launch via OpenIn's validated Rust launcher.
- **Rust Workspace Reader & Smart Resolver for MCP (#48):**
  - Added `src-tauri/src/workspace.rs` to read and sanitize OpenIn's persisted `workspace.json` directly from the OS app data directory (`com.av404.openin/workspace.json`).
  - Implemented deterministic case-insensitive resolution for projects, Workspace Groups, built-in IDEs, IDE aliases (e.g., `VS Code`, `code`, `IntelliJ`, `idea`), saved Custom IDEs, and JetBrains disambiguation.

## [0.5.0] - 2026-12-12

### Added
- **Delete Confirmation Dialogs (#45):**
  - Added a reusable confirmation modal (`ConfirmDeleteDialog`) before every destructive delete/remove action (removing a project folder, deleting a Workspace Group, or deleting a Custom IDE) to prevent accidental removals.
- **Add Folder by Path (#41):**
  - Added an **Add Folder by Path** dialog accessible from both the sidebar `Projects` header and the welcome screen, allowing users to paste or type a folder path directly (with optional custom display name).
  - Automatically strips surrounding quotes from Windows Explorer *"Copy as path"* strings and validates directories natively via Rust `validate_directory_path` (`Path::is_dir()`).

### Fixed
- **Windows Launch for Folders with Spaces & CLI Error Surfacing (#40):**
  - Fixed Windows `.cmd`/`.bat` IDE launching (e.g., VS Code's `code.cmd`) when both the editor CLI path and the project folder path contain spaces (such as `C:\Projects\My App\Frontend`) by using `cmd /D /S /C` with proper outer quoting.
  - Added immediate launch exit-status and `stderr` verification so failed IDE launches surface clear error messages in the UI instead of falsely reporting success.

## [0.4.0] - 2026-12-05

### Added
- **Workspace Groups / Launch Macros (#32):**
  - Added `ProjectGroup` support so you can group related project folders (e.g., Frontend + API + Shared Libs) and launch all of them simultaneously with a single **Open All** click.
  - Added a **Groups** section in the sidebar with a **Create Workspace Group** modal and a dedicated **Group Details** view for managing member folders, setting a group-level launch editor override (or opening each folder in its own editor), renaming, and deleting groups.
  - Persisted `groups` in `workspace.json` and included them in portable JSON Backup & Restore (`schemaVersion: 1`) with automatic member cleanup when projects are removed.
- **Overflow Action Menu & Open in File Explorer / Finder (#31):**
  - Added cross-platform `open_in_file_manager` Rust command (with `Path::is_dir()` validation) and OS-aware labels (*Open in File Explorer*, *Reveal in Finder*, *Open in File Manager*).
  - Consolidated secondary project actions in `ProjectSidebar` and `ProjectDetails` into a clean `...` overflow menu (*Open in File Explorer / Reveal in Finder*, *Copy Path*, *Pin / Unpin*, *Rename*, and *Remove*).
- **Custom OpenIn App Logo & Cross-Platform Icons (#30):**
  - Designed the custom "Launch Folder" OpenIn brand mark (`docs/assets/logo.svg` and `docs/assets/logo-master.png`).
  - Generated native Windows (`.ico` + MSIX Square logos), macOS (`.icns`), and Linux (`.png`) platform icon assets under `src-tauri/icons/`.
  - Integrated the custom `<OpenInLogo />` brand mark into the sidebar header, browser favicon (`public/favicon.svg`), and `README.md`.

## [0.3.0] - 2026-12-05

### Added
- **Workspace Backup & Restore (#22):**
  - Export and import your full OpenIn workspace (`projects`, `pinned` status, per-folder editor overrides, `defaultIde`, and `customIdes`) as a versioned portable JSON file (`openin-backup-YYYY-MM-DD.json`, `schemaVersion: 1`).
  - Added native OS Save/Open file dialogs backed by safe Rust `.json`-only file commands (`export_workspace_file` and `import_workspace_file`) with a 5 MB size guard.
  - Supports **Merge** (default: preserves existing entries and deduplicates by normalized folder path) and **Replace** modes, with clear confirmation and error feedback in the **Backup & Restore** dialog in the sidebar footer.
- **Custom IDEs & Smart CLI Discovery (#21):**
  - Register, edit, and delete custom code editors (e.g., Windsurf, PyCharm, Sublime Text, Neovim) persisted in `workspace.json` and selectable as either the Global Default IDE or a per-folder override.
  - Added Rust `check_ide_command` command and live **Test Command** button to verify executables on `PATH` or by absolute path while rejecting empty commands and shell metacharacters.
  - Added an OS-aware **"Need help finding the command?"** helper card with one-click **Copy Prompt** and **Search Web** actions.
  - Automatic fallback to the Global Default IDE / VS Code if a previously selected custom IDE is deleted.
- **CI Changelog Check:** Pull requests targeting `main` now verify that `CHANGELOG.md` is updated (can be bypassed with the `skip-changelog` label for internal chores).

## [0.2.0] - 2026-11-29

### Added
- Native OS folder picker dialog via the **Add Folder** button (#24).
- Inline project display name renaming in both the details pane and sidebar without modifying filesystem paths (#25).
- Pinning favorite project folders to a dedicated **Pinned** section at the top of the sidebar (#26).
- MIT License and first-run installation instructions for unsigned macOS and Windows builds (#23).

## [0.1.0] - 2026-11-29

### Added
- Initial cross-platform desktop release built with Tauri v2 (Rust), React 19, TypeScript, Tailwind CSS v4, shadcn/ui (Base UI), and Zustand.
- Built-in multi-IDE support for VS Code, Cursor, WebStorm, IntelliJ IDEA, and Zed with Global Default IDE and per-folder overrides.
- Global folder-only drag-and-drop validated via Rust `Path::is_dir()`.
- Persistent local workspace storage (`workspace.json`) via `tauri-plugin-store`.
- Native Light, Dark, and System theming.
- Automated GitHub Actions CI and cross-platform release builds for Windows, macOS (Apple Silicon & Intel), and Linux.

[Unreleased]: https://github.com/AnmolVerma404/OpenIn/compare/v0.8.0...HEAD
[0.8.0]: https://github.com/AnmolVerma404/OpenIn/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/AnmolVerma404/OpenIn/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/AnmolVerma404/OpenIn/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/AnmolVerma404/OpenIn/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/AnmolVerma404/OpenIn/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/AnmolVerma404/OpenIn/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/AnmolVerma404/OpenIn/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/AnmolVerma404/OpenIn/releases/tag/v0.1.0
