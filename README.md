<p align="center">
  <img src="docs/assets/logo-master.png" alt="OpenIn Logo" width="96" height="96" />
</p>

# OpenIn

A lightweight, cross-platform desktop workspace manager built with **Tauri v2**, **React**, **TypeScript**, **Tailwind CSS v4**, and **shadcn/ui**. Organize your developer project folders in a clean GitHub Desktop-inspired interface and launch any project directly in your preferred code editor.

![OpenIn App Preview](docs/assets/app-preview.png)

## Features

- **Built-In & Custom IDE Support:** Includes presets for **VS Code**, **Cursor**, **WebStorm**, **IntelliJ IDEA**, and **Zed**, plus **Custom IDEs** (e.g., Windsurf, PyCharm, Sublime Text, Neovim) with live **Test Command** PATH verification and an OS-aware CLI discovery helper.
- **Global Default & Per-Folder Overrides:** Set your preferred Default IDE globally in the sidebar footer, or override the editor on a per-folder basis.
- **Drag-and-Drop, Native Picker & Add by Path:** Drag any folder directly into OpenIn, use the native OS **Add Folder** picker, or paste/type a directory path directly via **Add by Path** (automatically stripping surrounding quotes). Non-folder files and missing paths are rejected via Rust `Path::is_dir()` validation.
- **Workspace Groups (Launch Macros):** Group multi-repo projects together and launch every folder simultaneously in one click (**Open All**), using either each folder's configured editor or a group-level IDE override. Add existing or new folders directly into any group via drag-and-drop, the group's `...` overflow menu, or `GroupDetails`.
- **Git Repository Auto-Detection & Custom Project Links:** Automatically detects Git remotes directly from `<folder>/.git/config` (never scanning nested or parent directories) for **GitHub**, **GitLab**, **Bitbucket**, **Azure DevOps**, **Codeberg**, and self-hosted Git servers — showing a single provider-icon button (or dropdown for multi-remote repos) beside the **Folder Path**. Attach custom web links (Docs, Staging, Production, Jira, Figma) via `...` → **Add Link...** with zero extra UI clutter when a folder has no links.
- **Pin, Rename & Quick File Manager Access:** Open any selected project directly in **File Explorer / Finder / File Manager** with a one-click button right beside the **Folder Path**, or use the `...` overflow menu on every project to **Copy Path**, **Pin / Unpin**, **Rename** inline (without modifying folder paths on disk), or **Remove** (protected by a confirmation dialog).
- **Persistent Local Workspace:** Your project list, pinned status, per-folder editor overrides, custom IDEs, and global Default IDE are saved locally via Tauri's `plugin-store` (`workspace.json`) and restored automatically on startup.
- **Built-In MCP Server (AI Client Integration):** Run OpenIn headlessly as a local `stdio` Model Context Protocol server (`--mcp`) so AI assistants like **Antigravity**, **Claude Desktop**, **Claude Code**, **Cursor**, and **Windsurf** can list and launch your saved projects, Workspace Groups, and OS file manager using natural language. Includes an in-app **MCP Setup** dialog with one-click config copy.
- **Portable JSON Backup & Restore:** Export your entire workspace configuration (`openin-backup-YYYY-MM-DD.json`) and restore it on the same or a new machine using **Merge** (deduplicated) or **Replace** mode from the sidebar footer.
- **Native Light, Dark & System Theming:** Follows your OS color scheme by default with live updates and manual override support.

## How OpenIn Works

```mermaid
flowchart TD
    A["User drags folder into OpenIn window"] --> B["Tauri Webview onDragDropEvent"]
    B --> C["Rust command: filter_directory_paths"]
    C -->|"Path::is_dir() == false"| D["Reject file & show alert banner"]
    C -->|"Path::is_dir() == true"| E["Add & deduplicate in Zustand store"]
    E --> F["Persist workspace.json via tauri-plugin-store"]
    E --> G["Select project in Sidebar"]
    G --> H["Click Open in Editor"]
    H --> I["Resolve per-folder override or Global Default IDE"]
    I --> J["Rust command: open_in_ide"]
    J --> K["Spawn detached IDE process (VS Code / Cursor / JetBrains / Zed)"]
```

## Supported IDEs

| Editor | CLI Command | macOS Fallback |
| --- | --- | --- |
| **VS Code** *(default)* | `code` | `open -a "Visual Studio Code"` |
| **Cursor** | `cursor` | `open -a "Cursor"` |
| **WebStorm** | `webstorm` | `open -a "WebStorm"` |
| **IntelliJ IDEA** | `idea` | `open -a "IntelliJ IDEA"` |
| **Zed** | `zed` | `open -a "Zed"` |
| **Custom IDEs** | Any validated CLI / path | Optional macOS `.app` name |

> **Tip:** Open **Manage Custom IDEs...** from either the Global Default IDE menu or the Per-Folder Editor menu to add any editor, verify it with **Test Command**, or use the built-in **"Need help finding the command?"** helper. Make sure your chosen editor's CLI (for example, `code` for VS Code) is available on your system `PATH`.

## MCP Server (AI Client Integration)

OpenIn ships with a built-in, zero-dependency local **Model Context Protocol (MCP)** server (`--mcp`) over `stdio`. Connect it to **Antigravity**, **Claude Desktop**, **Claude Code**, **Cursor**, or **Windsurf** and ask in natural language:

- *"List my projects in OpenIn"*
- *"Open Frontend in VS Code"*
- *"Open Backend in IntelliJ"*
- *"Open my Fullstack group"*
- *"Show Frontend in File Explorer"*

### Quick Setup
1. Click the **MCP Server Setup** (plug icon) button in OpenIn's sidebar footer.
2. Click **Copy JSON** (auto-populated with your installed OpenIn executable path) and paste it into your AI client's MCP config (for example, `~/.gemini/config/mcp_config.json` in Antigravity or `claude_desktop_config.json` in Claude Desktop):
   ```json
   {
     "mcpServers": {
       "openin": {
         "command": "C:\\Program Files\\OpenIn\\OpenIn.exe",
         "args": ["--mcp"]
       }
     }
   }
   ```
   Or click **Copy Command** to register OpenIn in **Claude Code** via CLI:
   ```bash
   claude mcp add openin -- "/Applications/OpenIn.app/Contents/MacOS/OpenIn" --mcp
   ```

### Available MCP Tools
| Tool | Description |
| --- | --- |
| `list_projects` | List or search saved project folders and their resolved default IDE |
| `list_groups` | List saved Workspace Groups and their member folders |
| `list_ides` | List built-in and saved Custom IDEs plus the Global Default IDE |
| `open_project` | Resolve a saved project by name/ID and open it in its default or requested IDE |
| `open_group` | Launch all folders in a Workspace Group simultaneously |
| `open_in_file_manager` | Open a saved project folder in File Explorer, Finder, or File Manager |

## Installation

Download the latest installer for your operating system from the [GitHub Releases](https://github.com/AnmolVerma404/OpenIn/releases) page:

- **Windows:** `.exe` (NSIS installer, recommended) or `.msi`
- **macOS:** `.dmg` (`aarch64` for Apple Silicon M1–M4, `x64` for Intel)
- **Linux:** `.deb`, `.rpm`, or `.AppImage`

### First-Run Notice (Unsigned Open-Source Builds)

OpenIn is a free, open-source project and is **not yet signed or notarized** with paid Apple Developer ID or Windows code-signing certificates. Because of this, your OS may show a security prompt the first time you open it:

- **macOS (Apple Silicon & Intel):**
  If macOS displays *"OpenIn is damaged and can't be opened. You should move it to the Trash"*, the file is **not** damaged—macOS Gatekeeper flags unsigned apps downloaded from browsers.
  1. Click **Cancel** on the dialog and drag `OpenIn.app` into `/Applications` (or `~/Applications` if you don't have admin privileges).
  2. Open **Terminal** and clear the browser download quarantine flag for `OpenIn.app` only (this does **not** disable Gatekeeper or affect any other app):
     ```bash
     xattr -dr com.apple.quarantine /Applications/OpenIn.app
     ```
  3. Launch **OpenIn** normally.

- **Windows:**
  If Windows SmartScreen displays *"Windows protected your PC"*, click **More info** → **Run anyway** to proceed with installation.

## Tech Stack

- **Desktop Runtime & Backend:** [Tauri v2](https://v2.tauri.app/) (Rust) + `tauri-plugin-store`
- **Frontend:** React 19, TypeScript, Vite, Zustand
- **Styling & UI:** Tailwind CSS v4, shadcn/ui (Base UI), Lucide Icons
- **Testing:** Vitest, React Testing Library, Rust `cargo test`
- **CI/CD:** GitHub Actions (automated PR tests + cross-platform tag releases)

## Local Development

### Prerequisites
- [Node.js](https://nodejs.org/) (v20+)
- [Rust & Cargo](https://rustup.rs/)
- OS-specific [Tauri v2 prerequisites](https://v2.tauri.app/start/prerequisites/) (MSVC C++ Build Tools on Windows, Xcode CLT on macOS, WebKitGTK on Linux)

### Commands

```bash
# Install dependencies
npm install

# Run frontend in browser (Vite dev server)
npm run dev

# Run native Tauri desktop app in dev mode (uses isolated workspace.dev.json with generic demo data)
npm run tauri dev

# Run frontend unit & integration tests
npm test

# Run Rust backend unit tests
cargo test --manifest-path src-tauri/Cargo.toml

# Build production frontend bundle
npm run build

# Build native desktop installer for your current OS
npm run tauri build
```

## Contributing

Contributions, bug reports, and feature requests are welcome! Please open an issue first to discuss any major changes, update [`CHANGELOG.md`](./CHANGELOG.md) under `## [Unreleased]` (and `README.md` for user-facing changes), and ensure `npm test`, `npm run build`, and `cargo test --manifest-path src-tauri/Cargo.toml` pass before submitting a Pull Request.

## License

This project is licensed under the [MIT License](./LICENSE).
