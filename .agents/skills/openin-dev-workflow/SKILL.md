---
name: openin-dev-workflow
description: End-to-end developer workflow for OpenIn when working on any new feature, bug fix, or chore—covering GitHub issue creation via gh CLI, branching, implementation with unit tests, verification, atomic GPG-signed commit commands, and Pull Request creation. Use whenever starting a new feature, bug fix, or chore in the OpenIn repository.
---

# OpenIn Developer Workflow

Follow this step-by-step lifecycle whenever working on any individual feature, bug fix, or chore in **OpenIn**.

## Step 1: Ensure a GitHub Issue Exists
1. Check open issues first:
   ```powershell
   gh issue list --state open
   ```
2. If no issue exists for the task, create one before writing any code:
   ```powershell
   gh issue create --title "<type>: <concise summary>" --label "<enhancement|bug>" --body "<summary + acceptance criteria>"
   ```
3. Record the issue number (e.g., `#11`) so the Pull Request can link it with `Closes #<number>`.

## Step 2: Branch from Latest `main`
1. Make sure `main` is up to date and create a dedicated branch:
   ```powershell
   git checkout main
   git pull origin main
   git checkout -b <feat|fix|chore>/<short-kebab-name>
   ```

## Step 3: Implement Modularly with Tests
1. Keep code modular, typed, well-commented, and aligned with the project's installed stack skills (`tauri-v2`, `shadcn`, `tailwind-4-docs`, `vitest`, `vercel-react-best-practices`).
2. Add or update tests for every change:
   - Frontend logic & UI: **Vitest + React Testing Library** (`*.test.ts` / `*.test.tsx`).
   - Rust backend (`src-tauri/`): **Rust unit tests** (`#[cfg(test)]`).
3. **Update Documentation & Changelog (Required before Verification):**
   - Always update `CHANGELOG.md` under `## [Unreleased]` describing what was added, changed, or fixed (linking the issue number, e.g., `(#21)`). On release version-bump PRs, move `## [Unreleased]` items into the new `## [x.y.z] - YYYY-MM-DD` section and update the compare links at the bottom. (CI enforces `CHANGELOG.md` updates on pull requests unless the `skip-changelog` label is applied for pure internal chores.)
   - Update `README.md` whenever user-facing features, supported IDEs, shortcuts, CLI commands, or setup steps change.

## Step 4: Verify Locally Before Handing Off
Run all relevant checks before asking the user to review:
```powershell
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml   # whenever src-tauri/ changed
```
All tests and builds must pass with zero errors.

## Step 5: Hand Off for User Verification & GPG-Signed Commits
**Never run `git commit` or `git push` automatically** unless the user explicitly asks in that turn (commits use the user's GPG key via Pinentry).

Instead, provide:
1. **Summary of what changed** (with clickable file links).
2. **Testing steps** (automated commands + manual verification steps in `npm run dev` / `npm run tauri dev`).
3. **Atomic `git add` + `git commit -S` commands** grouped logically by concern:
   - Commit subjects and descriptions MUST contain **only letters, numbers, and spaces** (no special characters like `:`, `-`, `/`, `.`, `(`, `)`, quotes, etc.).

## Step 6: Create the Pull Request After User Verifies & Pushes
Once the user confirms testing is complete and pushes the branch to `origin`:
1. Create the PR via `gh pr create --base main --head <branch>`:
   - Link the issue in the description with `Closes #<number>`.
   - Include **Summary**, **What Changed**, and **Verification** checklist.
   - Include a `## Demo` placeholder section at the bottom for UI or user-facing PRs (omit for pure CI/config chores).
2. Share the PR URL and stop until the user merges and requests the next task.
