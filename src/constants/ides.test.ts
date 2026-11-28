import { describe, expect, it } from "vitest";
import {
  DEFAULT_GLOBAL_IDE,
  SUPPORTED_IDES,
  extractFolderName,
  getIdeById,
  normalizeProjectPath,
  resolveProjectIde,
} from "./ides";

describe("IDE registry and path helpers", () => {
  it("looks up supported IDEs by id and defaults to VS Code", () => {
    expect(DEFAULT_GLOBAL_IDE).toBe("vscode");
    expect(SUPPORTED_IDES.length).toBeGreaterThanOrEqual(4);
    expect(getIdeById("vscode").command).toBe("code");
    expect(getIdeById("cursor").name).toBe("Cursor");
    expect(getIdeById("webstorm").command).toBe("webstorm");
  });

  it("resolves per-folder IDE override or falls back to global default", () => {
    expect(resolveProjectIde({ defaultIde: undefined }, "vscode")).toBe("vscode");
    expect(resolveProjectIde({ defaultIde: undefined }, "cursor")).toBe("cursor");
    expect(resolveProjectIde({ defaultIde: "webstorm" }, "vscode")).toBe("webstorm");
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
