/// <reference types="node" />
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT_DIR = path.resolve(import.meta.dirname, "../..");

describe("GitHub Actions workflows", () => {
  it("configures release.yml for tag-triggered cross-platform Tauri builds", () => {
    const releasePath = path.join(ROOT_DIR, ".github/workflows/release.yml");
    const content = fs.readFileSync(releasePath, "utf8");

    // Triggers on release tags
    expect(content).toContain('tags:\n      - "v*"');
    expect(content).toContain("contents: write");

    // Builds for Windows, macOS (macos-latest for Apple Silicon & Intel), and Linux
    expect(content).toContain("platform: macos-latest");
    expect(content).toContain("aarch64-apple-darwin");
    expect(content).toContain("x86_64-apple-darwin");
    expect(content).toContain("platform: windows-latest");
    expect(content).toContain("platform: ubuntu-22.04");

    // Uses official Tauri GitHub Action and runs tests before release
    expect(content).toContain("tauri-apps/tauri-action@v0");
    expect(content).toContain("npm test");
    expect(content).toContain("cargo test --manifest-path src-tauri/Cargo.toml");
  });

  it("configures ci.yml to run frontend and Rust tests on pull requests", () => {
    const ciPath = path.join(ROOT_DIR, ".github/workflows/ci.yml");
    const content = fs.readFileSync(ciPath, "utf8");

    expect(content).toContain("pull_request:");
    expect(content).toContain("npm test");
    expect(content).toContain("npm run build");
    expect(content).toContain("cargo test --manifest-path src-tauri/Cargo.toml");
    expect(content).toContain("changelog-check:");
    expect(content).toContain("CHANGELOG.md");
  });

  it("uses a unique non-.app Tauri bundle identifier for cross-platform releases", () => {
    const tauriConfPath = path.join(ROOT_DIR, "src-tauri/tauri.conf.json");
    const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, "utf8")) as {
      productName: string;
      identifier: string;
    };

    expect(tauriConf.productName).toBe("OpenIn");
    expect(tauriConf.identifier).toBe("com.av404.openin");
    expect(tauriConf.identifier.endsWith(".app")).toBe(false);
  });

  it("ships all required custom Tauri bundle icon assets and master brand logo", () => {
    const tauriConfPath = path.join(ROOT_DIR, "src-tauri/tauri.conf.json");
    const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, "utf8")) as {
      bundle: { icon: string[] };
    };

    for (const iconRelPath of tauriConf.bundle.icon) {
      const fullPath = path.join(ROOT_DIR, "src-tauri", iconRelPath);
      expect(fs.existsSync(fullPath)).toBe(true);
      expect(fs.statSync(fullPath).size).toBeGreaterThan(0);
    }

    expect(fs.existsSync(path.join(ROOT_DIR, "docs/assets/logo.svg"))).toBe(true);
    expect(fs.existsSync(path.join(ROOT_DIR, "docs/assets/logo-master.png"))).toBe(true);
    expect(fs.existsSync(path.join(ROOT_DIR, "public/favicon.svg"))).toBe(true);
  });
});
