use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;

/// A normalized web-accessible Git remote detected directly from a folder's `.git` metadata.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectedGitRemote {
    pub remote_name: String,
    pub url: String,
    pub provider: String,
    pub label: String,
}

/// Detect Git remote URLs strictly for `folder_path` itself (never walking up to parent
/// directories and never scanning nested subdirectories).
///
/// Supports standard `<folder>/.git/config` directories as well as `.git` pointer files
/// used by Git worktrees and submodules. Returns an empty list if the folder does not
/// exist, is not a directory, or is not a Git repository root.
pub fn detect_git_remotes(folder_path: &str) -> Result<Vec<DetectedGitRemote>, String> {
    let trimmed = folder_path.trim();
    if trimmed.is_empty() {
        return Err("Folder path cannot be empty.".to_string());
    }

    let root = Path::new(trimmed);
    if !root.exists() {
        return Err(format!("Folder does not exist on disk: {trimmed}"));
    }
    if !root.is_dir() {
        return Err(format!("Path is not a directory: {trimmed}"));
    }

    let Some(config_path) = resolve_direct_git_config_path(root) else {
        return Ok(Vec::new());
    };

    let Ok(contents) = fs::read_to_string(&config_path) else {
        return Ok(Vec::new());
    };

    Ok(parse_git_config_remotes(&contents))
}

/// Resolve `<root>/.git/config` strictly for `root` without walking parent or child directories.
fn resolve_direct_git_config_path(root: &Path) -> Option<PathBuf> {
    let dot_git = root.join(".git");
    if dot_git.is_dir() {
        let cfg = dot_git.join("config");
        return cfg.is_file().then_some(cfg);
    }

    if dot_git.is_file() {
        let content = fs::read_to_string(&dot_git).ok()?;
        let gitdir_raw = content
            .lines()
            .find_map(|line| line.trim().strip_prefix("gitdir:"))?
            .trim();
        if gitdir_raw.is_empty() {
            return None;
        }

        let gitdir = {
            let candidate = PathBuf::from(gitdir_raw);
            if candidate.is_absolute() {
                candidate
            } else {
                root.join(candidate)
            }
        };

        // For Git worktrees, remotes live in `<commondir>/config` when `commondir` is present.
        let commondir_file = gitdir.join("commondir");
        if commondir_file.is_file()
            && let Ok(common_raw) = fs::read_to_string(&commondir_file)
        {
            let trimmed_common = common_raw.trim();
            if !trimmed_common.is_empty() {
                let common_path = {
                    let candidate = PathBuf::from(trimmed_common);
                    if candidate.is_absolute() {
                        candidate
                    } else {
                        gitdir.join(candidate)
                    }
                };
                let common_cfg = common_path.join("config");
                if common_cfg.is_file() {
                    return Some(common_cfg);
                }
            }
        }

        let direct_cfg = gitdir.join("config");
        return direct_cfg.is_file().then_some(direct_cfg);
    }

    None
}

/// Parse `[remote "<name>"]` sections from `.git/config` contents into normalized,
/// deduplicated `DetectedGitRemote` entries (`origin` prioritized first).
pub fn parse_git_config_remotes(config_contents: &str) -> Vec<DetectedGitRemote> {
    let mut current_remote: Option<String> = None;
    let mut raw_remotes: Vec<(String, String)> = Vec::new();
    let mut seen_remote_names = HashSet::new();

    for raw_line in config_contents.lines() {
        let line = raw_line.trim();
        if line.is_empty() || line.starts_with('#') || line.starts_with(';') {
            continue;
        }

        if line.starts_with('[') && line.ends_with(']') {
            current_remote = parse_remote_section_name(line);
            continue;
        }

        let Some(ref remote_name) = current_remote else {
            continue;
        };

        if let Some((key, value)) = line.split_once('=')
            && key.trim().eq_ignore_ascii_case("url")
        {
            let clean_val = strip_inline_comment(value).trim().trim_matches('"');
            if !clean_val.is_empty() && seen_remote_names.insert(remote_name.clone()) {
                raw_remotes.push((remote_name.clone(), clean_val.to_string()));
            }
        }
    }

    // Prioritize `origin` first, then sort remaining remotes alphabetically.
    raw_remotes.sort_by(|(a, _), (b, _)| {
        let a_origin = a == "origin";
        let b_origin = b == "origin";
        b_origin.cmp(&a_origin).then_with(|| a.cmp(b))
    });

    let mut seen_urls = HashSet::new();
    let mut results = Vec::new();

    for (remote_name, raw_url) in raw_remotes {
        let Some(web_url) = normalize_git_remote_url(&raw_url) else {
            continue;
        };
        if !seen_urls.insert(web_url.to_lowercase()) {
            continue;
        }
        let (provider, label) = detect_git_provider(&web_url);
        results.push(DetectedGitRemote {
            remote_name,
            url: web_url,
            provider,
            label,
        });
    }

    results
}

fn parse_remote_section_name(header: &str) -> Option<String> {
    let inner = header.strip_prefix('[')?.strip_suffix(']')?.trim();
    let rest = inner.strip_prefix("remote")?.trim();
    let quoted = rest.strip_prefix('"')?.strip_suffix('"')?.trim();
    if quoted.is_empty() {
        None
    } else {
        Some(quoted.to_string())
    }
}

fn strip_inline_comment(value: &str) -> &str {
    // Strip unquoted `#` or `;` comments while keeping URL characters intact.
    for (idx, ch) in value.char_indices() {
        if (ch == '#' || ch == ';') && idx > 0 && value.as_bytes()[idx - 1].is_ascii_whitespace() {
            return &value[..idx];
        }
    }
    value
}

/// Normalize a Git remote URL (HTTPS, HTTP, SCP-style SSH, `ssh://`, or `git://`)
/// into a safe, browser-openable `http://` or `https://` repository URL.
/// Strips embedded credentials and trailing `.git` suffixes.
pub fn normalize_git_remote_url(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.chars().any(char::is_whitespace) {
        return None;
    }

    // 1. Standard HTTP(S) URLs
    if let Some(rest) = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"))
    {
        let scheme = if trimmed.starts_with("http://") {
            "http"
        } else {
            "https"
        };
        let (authority, path) = split_authority_and_path(rest)?;
        let host = strip_userinfo(authority);
        if !is_valid_host(host) {
            return None;
        }
        let clean_path = clean_repo_path(path);
        if clean_path.is_empty() {
            return None;
        }
        return Some(format!("{scheme}://{host}/{clean_path}"));
    }

    // 2. `ssh://` or `git://` URLs
    if let Some(rest) = trimmed
        .strip_prefix("ssh://")
        .or_else(|| trimmed.strip_prefix("git://"))
    {
        let (authority, path) = split_authority_and_path(rest)?;
        let host_with_port = strip_userinfo(authority);
        // Strip SSH port (e.g. `:22` or `:2222`) when converting to HTTPS web URL.
        let host = strip_port(host_with_port);
        if !is_valid_host(host) {
            return None;
        }
        return build_https_from_host_and_path(host, path);
    }

    // 3. Reject any other scheme (e.g. `file://`, `javascript:`, `ftp://`) or local paths.
    if trimmed.contains("://") || trimmed.starts_with('/') || trimmed.starts_with('\\') {
        return None;
    }

    // Reject Windows drive paths like `C:\repo` or `D:/repo`.
    let bytes = trimmed.as_bytes();
    if bytes.len() >= 2 && bytes[0].is_ascii_alphabetic() && bytes[1] == b':' {
        return None;
    }

    // 4. SCP-style SSH URL: `[user@]host:path` (e.g. `git@github.com:owner/repo.git`)
    let (host_part, path_part) = trimmed.split_once(':')?;
    let host = strip_userinfo(host_part);
    if !is_valid_host(host) || path_part.is_empty() {
        return None;
    }

    build_https_from_host_and_path(host, path_part)
}

fn build_https_from_host_and_path(host: &str, raw_path: &str) -> Option<String> {
    let clean_path = clean_repo_path(raw_path);
    if clean_path.is_empty() {
        return None;
    }

    // Azure DevOps SSH: `git@ssh.dev.azure.com:v3/<org>/<project>/<repo>`
    if host.eq_ignore_ascii_case("ssh.dev.azure.com") {
        let segments: Vec<&str> = clean_path.split('/').filter(|s| !s.is_empty()).collect();
        if segments.len() == 4 && segments[0].eq_ignore_ascii_case("v3") {
            return Some(format!(
                "https://dev.azure.com/{}/{}/_git/{}",
                segments[1], segments[2], segments[3]
            ));
        }
    }

    Some(format!("https://{host}/{clean_path}"))
}

fn split_authority_and_path(rest: &str) -> Option<(&str, &str)> {
    let (authority, path) = rest.split_once('/')?;
    if authority.is_empty() {
        return None;
    }
    Some((authority, path))
}

fn strip_userinfo(authority: &str) -> &str {
    authority
        .rsplit_once('@')
        .map(|(_, host)| host)
        .unwrap_or(authority)
}

fn strip_port(host_with_port: &str) -> &str {
    host_with_port
        .split_once(':')
        .map(|(host, _)| host)
        .unwrap_or(host_with_port)
}

fn is_valid_host(host: &str) -> bool {
    let bare = strip_port(host);
    !bare.is_empty()
        && bare.contains('.')
        && !bare.starts_with('.')
        && !bare.ends_with('.')
        && bare
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || ch == '.' || ch == '-')
}

fn clean_repo_path(raw_path: &str) -> String {
    let without_query = raw_path
        .split(['?', '#'])
        .next()
        .unwrap_or(raw_path)
        .trim_matches('/');

    let without_git = without_query
        .strip_suffix(".git")
        .or_else(|| without_query.strip_suffix(".GIT"))
        .unwrap_or(without_query)
        .trim_end_matches('/');

    without_git.to_string()
}

/// Classify a normalized `http://` or `https://` repository URL into a provider identifier
/// and user-friendly display label.
pub fn detect_git_provider(web_url: &str) -> (String, String) {
    let host = web_url
        .strip_prefix("https://")
        .or_else(|| web_url.strip_prefix("http://"))
        .and_then(|rest| rest.split('/').next())
        .map(strip_port)
        .unwrap_or("")
        .to_lowercase();

    if host == "github.com" || host.ends_with(".github.com") {
        return ("github".to_string(), "GitHub".to_string());
    }
    if host == "gitlab.com"
        || host.ends_with(".gitlab.com")
        || host.starts_with("gitlab.")
    {
        return ("gitlab".to_string(), "GitLab".to_string());
    }
    if host == "bitbucket.org"
        || host.ends_with(".bitbucket.org")
        || host.starts_with("bitbucket.")
    {
        return ("bitbucket".to_string(), "Bitbucket".to_string());
    }
    if host == "dev.azure.com" || host.ends_with(".visualstudio.com") {
        return ("azure".to_string(), "Azure DevOps".to_string());
    }
    if host == "codeberg.org" {
        return ("codeberg".to_string(), "Codeberg".to_string());
    }

    let label = if host.is_empty() {
        "Git Repo".to_string()
    } else {
        host
    };
    ("git".to_string(), label)
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::{
        detect_git_provider, detect_git_remotes, normalize_git_remote_url,
        parse_git_config_remotes,
    };

    #[test]
    fn normalizes_ssh_https_and_provider_remote_urls() {
        assert_eq!(
            normalize_git_remote_url("git@github.com:org/app.git").as_deref(),
            Some("https://github.com/org/app")
        );
        assert_eq!(
            normalize_git_remote_url("https://github.com/org/app.git").as_deref(),
            Some("https://github.com/org/app")
        );
        assert_eq!(
            normalize_git_remote_url("https://token@gitlab.com/team/sub/service.git").as_deref(),
            Some("https://gitlab.com/team/sub/service")
        );
        assert_eq!(
            normalize_git_remote_url("ssh://git@gitlab.company.com:2222/core/api.git").as_deref(),
            Some("https://gitlab.company.com/core/api")
        );
        assert_eq!(
            normalize_git_remote_url("git@bitbucket.org:workspace/repo.git").as_deref(),
            Some("https://bitbucket.org/workspace/repo")
        );
        assert_eq!(
            normalize_git_remote_url("git@ssh.dev.azure.com:v3/myorg/myproj/myrepo").as_deref(),
            Some("https://dev.azure.com/myorg/myproj/_git/myrepo")
        );
        assert_eq!(
            normalize_git_remote_url("git@codeberg.org:dev/tool.git").as_deref(),
            Some("https://codeberg.org/dev/tool")
        );
        assert_eq!(
            normalize_git_remote_url("https://git.internal.dev/infra/cli.git").as_deref(),
            Some("https://git.internal.dev/infra/cli")
        );

        // Unsafe or local paths must be rejected
        assert_eq!(normalize_git_remote_url("file:///srv/repo.git"), None);
        assert_eq!(normalize_git_remote_url("/srv/local/repo.git"), None);
        assert_eq!(normalize_git_remote_url("C:\\Projects\\bare.git"), None);
        assert_eq!(normalize_git_remote_url("javascript:alert(1)"), None);
    }

    #[test]
    fn detects_popular_and_self_hosted_git_providers() {
        assert_eq!(
            detect_git_provider("https://github.com/org/app"),
            ("github".to_string(), "GitHub".to_string())
        );
        assert_eq!(
            detect_git_provider("https://gitlab.company.com/team/app"),
            ("gitlab".to_string(), "GitLab".to_string())
        );
        assert_eq!(
            detect_git_provider("https://bitbucket.org/team/app"),
            ("bitbucket".to_string(), "Bitbucket".to_string())
        );
        assert_eq!(
            detect_git_provider("https://dev.azure.com/org/proj/_git/repo"),
            ("azure".to_string(), "Azure DevOps".to_string())
        );
        assert_eq!(
            detect_git_provider("https://codeberg.org/dev/app"),
            ("codeberg".to_string(), "Codeberg".to_string())
        );
        assert_eq!(
            detect_git_provider("https://git.example.org/team/app"),
            ("git".to_string(), "git.example.org".to_string())
        );
    }

    #[test]
    fn parses_remotes_prioritizing_origin_and_deduplicating_urls() {
        let config = r#"
[core]
    repositoryformatversion = 0
[remote "upstream"]
    url = git@gitlab.com:open/project.git
    fetch = +refs/heads/*:refs/remotes/upstream/*
[remote "origin"]
    url = git@github.com:org/project.git
[remote "mirror"]
    url = https://github.com/org/project.git
"#;

        let remotes = parse_git_config_remotes(config);
        assert_eq!(remotes.len(), 2);
        assert_eq!(remotes[0].remote_name, "origin");
        assert_eq!(remotes[0].provider, "github");
        assert_eq!(remotes[0].url, "https://github.com/org/project");
        assert_eq!(remotes[1].remote_name, "upstream");
        assert_eq!(remotes[1].provider, "gitlab");
        assert_eq!(remotes[1].url, "https://gitlab.com/open/project");
    }

    #[test]
    fn detects_direct_git_repo_and_ignores_nested_or_parent_repos() {
        let root = std::env::temp_dir().join("openin_git_detect_test");
        let _ = fs::remove_dir_all(&root);

        let repo_dir = root.join("repo");
        let nested_subdir = repo_dir.join("packages").join("web");
        let non_repo_parent = root.join("workspace");
        let child_repo = non_repo_parent.join("child_repo");

        fs::create_dir_all(repo_dir.join(".git")).unwrap();
        fs::create_dir_all(&nested_subdir).unwrap();
        fs::create_dir_all(child_repo.join(".git")).unwrap();

        fs::write(
            repo_dir.join(".git").join("config"),
            "[remote \"origin\"]\n\turl = git@github.com:org/main-app.git\n",
        )
        .unwrap();
        fs::write(
            child_repo.join(".git").join("config"),
            "[remote \"origin\"]\n\turl = git@gitlab.com:org/child.git\n",
        )
        .unwrap();

        // Direct repo root detects origin
        let direct = detect_git_remotes(&repo_dir.to_string_lossy()).unwrap();
        assert_eq!(direct.len(), 1);
        assert_eq!(direct[0].url, "https://github.com/org/main-app");

        // Subdirectory inside a repo does NOT walk up to parent `.git`
        assert!(
            detect_git_remotes(&nested_subdir.to_string_lossy())
                .unwrap()
                .is_empty()
        );

        // Parent directory containing a nested child repo does NOT scan children
        assert!(
            detect_git_remotes(&non_repo_parent.to_string_lossy())
                .unwrap()
                .is_empty()
        );

        // Git worktree `.git` pointer file resolves commondir config
        let worktree_dir = root.join("worktree-feature");
        let wt_meta = repo_dir.join(".git").join("worktrees").join("feature");
        fs::create_dir_all(&worktree_dir).unwrap();
        fs::create_dir_all(&wt_meta).unwrap();
        fs::write(wt_meta.join("commondir"), "../..\n").unwrap();
        fs::write(
            worktree_dir.join(".git"),
            format!("gitdir: {}\n", wt_meta.display()),
        )
        .unwrap();

        let wt_remotes = detect_git_remotes(&worktree_dir.to_string_lossy()).unwrap();
        assert_eq!(wt_remotes.len(), 1);
        assert_eq!(wt_remotes[0].url, "https://github.com/org/main-app");

        // Missing path returns an actionable error instead of silently returning empty
        let missing = root.join("does_not_exist");
        assert!(detect_git_remotes(&missing.to_string_lossy()).is_err());

        let _ = fs::remove_dir_all(&root);
    }
}
