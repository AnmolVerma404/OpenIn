import { describe, expect, it, vi } from "vitest";
import {
  extractDropCandidates,
  extractPathsFromDataTransfer,
  parseFileUriToPath,
  processDroppedPaths,
} from "./drop-handler";
import type { Project } from "@/types/project";

function createMockDataTransfer(options: {
  uriList?: string;
  plainText?: string;
  files?: Array<{ name: string; path?: string }>;
  items?: Array<{ isDirectory: boolean; name: string }>;
}): DataTransfer {
  return {
    files: (options.files ?? []) as unknown as FileList,
    items: (options.items ?? []).map((entry) => ({
      webkitGetAsEntry: () => entry,
    })) as unknown as DataTransferItemList,
    getData: (type: string) => {
      if (type === "text/uri-list") return options.uriList ?? "";
      if (type === "text/plain") return options.plainText ?? "";
      return "";
    },
  } as unknown as DataTransfer;
}

describe("drop-handler", () => {
  it("parses POSIX and Windows file URIs with percent-encoding", () => {
    expect(parseFileUriToPath("file:///Users/dev/my%20project/")).toBe(
      "/Users/dev/my project",
    );
    expect(parseFileUriToPath("file:///D:/Code/OpenIn/")).toBe(
      "D:\\Code\\OpenIn",
    );
    expect(parseFileUriToPath("https://example.com")).toBeNull();
    expect(parseFileUriToPath("")).toBeNull();
  });

  it("extracts paths from text/uri-list ignoring comments and duplicates", () => {
    const dt = createMockDataTransfer({
      uriList: [
        "# comment line",
        "file:///Users/dev/alpha",
        "file:///Users/dev/beta/",
        "file:///Users/dev/alpha",
      ].join("\n"),
    });

    expect(extractPathsFromDataTransfer(dt)).toEqual([
      "/Users/dev/alpha",
      "/Users/dev/beta",
    ]);
  });

  it("extracts paths from dropped File objects when uri-list is absent", () => {
    const dt = createMockDataTransfer({
      files: [{ name: "openin", path: "D:\\Code\\OpenIn\\" }],
    });

    expect(extractPathsFromDataTransfer(dt)).toEqual(["D:\\Code\\OpenIn"]);
  });

  it("falls back to text/plain when lines look like filesystem paths", () => {
    const dt = createMockDataTransfer({
      plainText: "not a path\n/Users/dev/repo\nD:\\Projects\\Demo\\",
    });

    expect(extractPathsFromDataTransfer(dt)).toEqual([
      "/Users/dev/repo",
      "D:\\Projects\\Demo",
    ]);
  });

  it("processes dropped paths via addProject and skips blank entries", () => {
    const addProject = vi.fn(
      ({ path }): Project => ({ id: path, name: path, path }),
    );

    const added = processDroppedPaths(
      ["  ", "/Users/dev/one/", "D:\\Two\\"],
      addProject,
    );

    expect(addProject).toHaveBeenCalledTimes(2);
    expect(addProject).toHaveBeenNthCalledWith(1, { path: "/Users/dev/one" });
    expect(addProject).toHaveBeenNthCalledWith(2, { path: "D:\\Two" });
    expect(added).toHaveLength(2);
  });

  it("rejects non-directory file entries when webkitGetAsEntry reports a file", () => {
    const dt = createMockDataTransfer({
      files: [
        { name: "README.md", path: "D:\\Code\\README.md" },
        { name: "OpenIn", path: "D:\\Code\\OpenIn" },
      ],
      items: [
        { name: "README.md", isDirectory: false },
        { name: "OpenIn", isDirectory: true },
      ],
    });

    expect(extractDropCandidates(dt)).toEqual({
      paths: ["D:\\Code\\OpenIn"],
      rejectedCount: 1,
    });
  });
});
