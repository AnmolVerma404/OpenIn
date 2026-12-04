import { describe, expect, it } from "vitest";
import type { CustomIdeDefinition } from "@/types/project";
import {
  DEFAULT_GLOBAL_IDE,
  SUPPORTED_IDES,
  extractFolderName,
  generateCustomIdeId,
  getAllIdes,
  getIdeById,
  normalizeProjectPath,
  resolveProjectIde,
  validateIdeCommandInput,
} from "./ides";

const CUSTOM_IDES: CustomIdeDefinition[] = [
  {
    id: "custom-windsurf",
    name: "Windsurf",
    command: "windsurf",
    macosAppName: "Windsurf",
  },
  {
    id: "custom-sublime",
    name: "Sublime Text",
    command: "subl",
  },
];

describe("IDE registry and path helpers", () => {
  it("looks up supported IDEs by id and defaults to VS Code", () => {
    expect(DEFAULT_GLOBAL_IDE).toBe("vscode");
    expect(SUPPORTED_IDES.length).toBeGreaterThanOrEqual(4);
    expect(getIdeById("vscode").command).toBe("code");
    expect(getIdeById("cursor").name).toBe("Cursor");
    expect(getIdeById("webstorm").command).toBe("webstorm");
  });

  it("looks up custom IDEs and falls back to VS Code when missing", () => {
    expect(getAllIdes(CUSTOM_IDES)).toHaveLength(
      SUPPORTED_IDES.length + CUSTOM_IDES.length,
    );
    expect(getIdeById("custom-windsurf", CUSTOM_IDES)).toMatchObject({
      id: "custom-windsurf",
      name: "Windsurf",
      command: "windsurf",
      isCustom: true,
      macosAppName: "Windsurf",
    });
    expect(getIdeById("custom-deleted", CUSTOM_IDES).id).toBe("vscode");
  });

  it("resolves per-folder IDE override or falls back to global default", () => {
    expect(resolveProjectIde({ defaultIde: undefined }, "vscode")).toBe("vscode");
    expect(resolveProjectIde({ defaultIde: undefined }, "cursor")).toBe("cursor");
    expect(resolveProjectIde({ defaultIde: "webstorm" }, "vscode")).toBe("webstorm");
    expect(
      resolveProjectIde({ defaultIde: "custom-deleted" }, "cursor", CUSTOM_IDES),
    ).toBe("cursor");
    expect(
      resolveProjectIde(
        { defaultIde: "custom-deleted" },
        "custom-also-deleted",
        CUSTOM_IDES,
      ),
    ).toBe("vscode");
  });

  it("generates unique custom IDE identifiers", () => {
    expect(generateCustomIdeId("Windsurf")).toBe("custom-windsurf");
    expect(generateCustomIdeId("Sublime Text 4")).toBe("custom-sublime-text-4");
    expect(generateCustomIdeId("Windsurf", ["custom-windsurf"])).toBe(
      "custom-windsurf-2",
    );
    expect(
      generateCustomIdeId("Windsurf", ["custom-windsurf", "custom-windsurf-2"]),
    ).toBe("custom-windsurf-3");
  });

  it("validates custom IDE CLI commands and rejects shell metacharacters", () => {
    expect(validateIdeCommandInput("windsurf")).toBeNull();
    expect(
      validateIdeCommandInput("C:\\Program Files\\Sublime Text\\subl.exe"),
    ).toBeNull();
    expect(
      validateIdeCommandInput('"C:\\Program Files\\Sublime Text\\subl.exe"'),
    ).toBeNull();
    expect(validateIdeCommandInput("   ")).toMatch(/cannot be empty/i);
    expect(validateIdeCommandInput('""')).toMatch(/cannot be empty/i);
    expect(validateIdeCommandInput('subl"bad')).toMatch(/quote/i);
    expect(validateIdeCommandInput("code; rm -rf /")).toMatch(/shell/i);
    expect(validateIdeCommandInput("subl && whoami")).toMatch(/shell/i);
    expect(validateIdeCommandInput("subl | calc")).toMatch(/shell/i);
    expect(validateIdeCommandInput("$(whoami)")).toMatch(/shell/i);
  });

  it("normalizes trailing slashes and whitespace across POSIX and Windows paths", () => {
    expect(normalizeProjectPath("  /Users/dev/app///  ")).toBe("/Users/dev/app");
    expect(normalizeProjectPath("D:\\Code\\OpenIn\\")).toBe("D:\\Code\\OpenIn");
    expect(normalizeProjectPath("/")).toBe("/");
    expect(normalizeProjectPath("C:\\")).toBe("C:\\");
    expect(normalizeProjectPath("   ")).toBe("");
  });

  it("extracts folder names from Windows and POSIX paths", () => {
    expect(extractFolderName("/Users/dev/workspace/openin")).toBe("openin");
    expect(extractFolderName("/Users/dev/workspace/openin/")).toBe("openin");
    expect(extractFolderName("D:\\Code\\Personal_Projects\\OpenIn\\")).toBe(
      "OpenIn",
    );
    expect(extractFolderName("   ")).toBe("Untitled Project");
  });
});
