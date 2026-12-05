import { describe, expect, it } from "vitest";
import {
  WORKSPACE_BACKUP_SCHEMA_VERSION,
  applyWorkspaceBackup,
  formatImportSummaryMessage,
  getDefaultBackupFilename,
  parseWorkspaceBackup,
  serializeWorkspaceBackup,
  type WorkspaceBackupState,
} from "./workspace-backup";

const SAMPLE_STATE: WorkspaceBackupState = {
  defaultIde: "custom-windsurf",
  customIdes: [
    {
      id: "custom-windsurf",
      name: "Windsurf",
      command: "windsurf",
      macosAppName: "Windsurf",
    },
  ],
  projects: [
    {
      id: "p1",
      name: "Payments API",
      path: "D:\\Code\\payments-api\\",
      defaultIde: "cursor",
      pinned: true,
    },
    {
      id: "p2",
      name: "OpenIn",
      path: "/Users/dev/openin/",
      defaultIde: "custom-windsurf",
    },
  ],
};

describe("workspace-backup", () => {
  it("formats a date-stamped default backup filename", () => {
    const filename = getDefaultBackupFilename(new Date(2026, 11, 5));
    expect(filename).toBe("openin-backup-2026-12-05.json");
  });

  it("serializes and parses a valid workspace backup round-trip", () => {
    const json = serializeWorkspaceBackup(
      SAMPLE_STATE,
      new Date("2026-12-05T10:00:00.000Z"),
    );
    const parsed = parseWorkspaceBackup(json);

    expect(parsed).toEqual({
      schemaVersion: WORKSPACE_BACKUP_SCHEMA_VERSION,
      exportedAt: "2026-12-05T10:00:00.000Z",
      defaultIde: "custom-windsurf",
      customIdes: [
        {
          id: "custom-windsurf",
          name: "Windsurf",
          command: "windsurf",
          macosAppName: "Windsurf",
        },
      ],
      projects: [
        {
          id: "p1",
          name: "Payments API",
          path: "D:\\Code\\payments-api",
          defaultIde: "cursor",
          pinned: true,
        },
        {
          id: "p2",
          name: "OpenIn",
          path: "/Users/dev/openin",
          defaultIde: "custom-windsurf",
        },
      ],
    });
  });

  it("rejects malformed JSON and incompatible schemas with clear errors", () => {
    expect(() => parseWorkspaceBackup("{broken json")).toThrow(
      /invalid json file/i,
    );
    expect(() => parseWorkspaceBackup("[]")).toThrow(/expected a json object/i);
    expect(() => parseWorkspaceBackup(JSON.stringify({ projects: [] }))).toThrow(
      /schemaVersion/i,
    );
    expect(() =>
      parseWorkspaceBackup(JSON.stringify({ schemaVersion: 99, projects: [] })),
    ).toThrow(/unsupported backup schema version \(99\)/i);
    expect(() =>
      parseWorkspaceBackup(
        JSON.stringify({ schemaVersion: 1, projects: "not-an-array" }),
      ),
    ).toThrow(/'projects' must be an array/i);
    expect(() =>
      parseWorkspaceBackup(
        JSON.stringify({
          schemaVersion: 1,
          projects: [],
          customIdes: "invalid",
        }),
      ),
    ).toThrow(/'customIdes' must be an array/i);
  });

  it("sanitizes unsafe custom IDEs, invalid IDE references, and duplicate paths on parse", () => {
    const raw = JSON.stringify({
      schemaVersion: 1,
      defaultIde: "custom-evil",
      customIdes: [
        { id: "custom-subl", name: "Sublime", command: "subl" },
        { id: "custom-evil", name: "Evil", command: "subl; rm -rf /" },
        { id: "vscode", name: "Shadow", command: "code" },
      ],
      projects: [
        { id: "p1", name: "App", path: "/srv/app/", defaultIde: "custom-subl" },
        { id: "p2", name: "App Dup", path: "/srv/app", defaultIde: "vscode" },
        { id: "p3", name: "Bad IDE", path: "/srv/other", defaultIde: "missing" },
        { id: "", name: "Invalid", path: "/srv/bad" },
      ],
    });

    const parsed = parseWorkspaceBackup(raw);
    expect(parsed.defaultIde).toBe("vscode");
    expect(parsed.customIdes).toEqual([
      { id: "custom-subl", name: "Sublime", command: "subl" },
    ]);
    expect(parsed.projects).toEqual([
      { id: "p1", name: "App", path: "/srv/app", defaultIde: "custom-subl" },
      { id: "p3", name: "Bad IDE", path: "/srv/other" },
    ]);
  });

  it("merges backups without duplicating existing projects or custom IDEs", () => {
    const current: WorkspaceBackupState = {
      defaultIde: "cursor",
      customIdes: [{ id: "custom-subl", name: "Sublime", command: "subl" }],
      projects: [
        { id: "existing-1", name: "Payments", path: "D:\\Code\\payments-api" },
      ],
    };

    const backup = parseWorkspaceBackup(serializeWorkspaceBackup(SAMPLE_STATE));
    const { nextState, summary } = applyWorkspaceBackup(
      current,
      backup,
      "merge",
    );

    expect(nextState.defaultIde).toBe("cursor");
    expect(nextState.customIdes).toHaveLength(2);
    expect(nextState.projects).toHaveLength(2);
    expect(summary).toEqual({
      mode: "merge",
      projectsAdded: 1,
      projectsSkipped: 1,
      totalProjects: 2,
      customIdesAdded: 1,
      customIdesSkipped: 0,
      totalCustomIdes: 2,
    });
    expect(formatImportSummaryMessage(summary)).toBe(
      "Imported 1 project and 1 custom IDE (1 duplicate folder skipped).",
    );
  });

  it("replaces workspace completely in replace mode", () => {
    const current: WorkspaceBackupState = {
      defaultIde: "vscode",
      customIdes: [],
      projects: [{ id: "old", name: "OldRepo", path: "/old/repo" }],
    };

    const backup = parseWorkspaceBackup(serializeWorkspaceBackup(SAMPLE_STATE));
    const { nextState, summary } = applyWorkspaceBackup(
      current,
      backup,
      "replace",
    );

    expect(nextState.defaultIde).toBe("custom-windsurf");
    expect(nextState.customIdes).toHaveLength(1);
    expect(nextState.projects.map((p) => p.name)).toEqual([
      "Payments API",
      "OpenIn",
    ]);
    expect(summary.projectsAdded).toBe(2);
    expect(formatImportSummaryMessage(summary)).toBe(
      "Replaced workspace with 2 projects and 1 custom IDE.",
    );
  });
});
