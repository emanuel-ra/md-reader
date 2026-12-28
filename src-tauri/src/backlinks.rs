//! Finds the notes that link to a given note. Resolves links the same way
//! the UI does (`src/features/document/links.ts`):
//!
//! - Wikilinks by name anywhere in the folder, preferring the linking note's
//!   folder, then the shortest path.
//! - Markdown links relative to the linking note, or from the root for `/path`,
//!   adding `.md` when there is no extension.

use std::{
    collections::HashMap,
    fs,
    path::{Component, Path, PathBuf},
};

use serde::Serialize;

use crate::{
    document::is_markdown,
    tree::{MAX_FILES, list_markdown_files},
};

const MAX_FILE_BYTES: u64 = 5 * 1024 * 1024;
const MAX_SNIPPET_CHARS: usize = 160;

#[derive(Serialize, Debug)]
pub struct Backlink {
    pub path: String,
    pub name: String,
    /// 1-based line of the link.
    pub line: usize,
    pub text: String,
}

#[derive(Debug, PartialEq)]
enum Link {
    Wiki(String),
    Markdown(String),
}

pub fn find_backlinks(root: &Path, target: &Path) -> Vec<Backlink> {
    let files = list_markdown_files(root, MAX_FILES).0;
    let index = name_index(&files);
    let mut backlinks = Vec::new();

    for source in &files {
        if source == target || fs::metadata(source).map_or(true, |m| m.len() > MAX_FILE_BYTES) {
            continue;
        }
        let Ok(bytes) = fs::read(source) else { continue };
        let text = String::from_utf8_lossy(&bytes);
        let lines: Vec<&str> = text.lines().collect();

        for (line, link) in extract_links(&text) {
            let resolved = match &link {
                Link::Wiki(raw) => resolve_wikilink(raw, source, root, &index),
                Link::Markdown(href) => resolve_markdown_link(href, source, root),
            };
            if resolved.as_deref() == Some(target) {
                backlinks.push(Backlink {
                    path: source.to_string_lossy().into_owned(),
                    name: source.file_name().unwrap_or_default().to_string_lossy().into_owned(),
                    line,
                    text: snippet(lines.get(line - 1).copied().unwrap_or_default()),
                });
            }
        }
    }
    backlinks
}

/// Lowercase file name without the Markdown extension, to the files with that name.
fn name_index(files: &[PathBuf]) -> HashMap<String, Vec<PathBuf>> {
    let mut index: HashMap<String, Vec<PathBuf>> = HashMap::new();
    for file in files {
        let stem = file.file_stem().unwrap_or_default().to_string_lossy().to_lowercase();
        index.entry(stem).or_default().push(file.clone());
    }
    index
}

/// Returns `(line, link)` pairs, skipping code blocks and inline code, which
/// the UI never renders as links.
fn extract_links(text: &str) -> Vec<(usize, Link)> {
    let mut links = Vec::new();
    let mut fence: Option<&str> = None;
    for (index, line) in text.lines().enumerate() {
        let trimmed = line.trim_start();
        let marker = ["```", "~~~"].into_iter().find(|m| trimmed.starts_with(m));
        match (fence, marker) {
            (None, Some(m)) => {
                fence = Some(m);
                continue;
            }
            (Some(open), Some(m)) if open == m => {
                fence = None;
                continue;
            }
            (Some(_), _) => continue,
            _ => {}
        }

        let line = &without_inline_code(line);
        let mut rest = line.as_str();
        while let Some(start) = rest.find("[[") {
            let after = &rest[start + 2..];
            let Some(end) = after.find("]]") else { break };
            let inner = &after[..end];
            if !inner.is_empty() && !inner.contains('[') {
                links.push((index + 1, Link::Wiki(inner.to_owned())));
            }
            rest = &after[end + 2..];
        }

        let mut rest = line.as_str();
        while let Some(start) = rest.find("](") {
            let after = &rest[start + 2..];
            let href = if let Some(inner) = after.strip_prefix('<') {
                inner.split('>').next().unwrap_or_default()
            } else {
                after.split([')', ' ', '\t']).next().unwrap_or_default()
            };
            if !href.is_empty() {
                links.push((index + 1, Link::Markdown(href.to_owned())));
            }
            rest = after;
        }
    }
    links
}

/// Blanks out `code` spans. A span opens with a run of backticks and closes
/// with a run of the same length; an unclosed run is ordinary text.
fn without_inline_code(line: &str) -> String {
    let mut result = String::with_capacity(line.len());
    let mut rest = line;
    while let Some(start) = rest.find('`') {
        let run = rest[start..].len() - rest[start..].trim_start_matches('`').len();
        let after = &rest[start + run..];
        let closing = (0..after.len()).filter(|&i| after.is_char_boundary(i)).find(|&i| {
            let tail = &after[i..];
            let length = tail.len() - tail.trim_start_matches('`').len();
            length == run && (i == 0 || !after[..i].ends_with('`'))
        });
        match closing {
            Some(end) => {
                result.push_str(&rest[..start]);
                rest = &after[end + run..];
            }
            None => {
                result.push_str(&rest[..start + run]);
                rest = after;
            }
        }
    }
    result.push_str(rest);
    result
}

fn resolve_wikilink(raw: &str, source: &Path, root: &Path, index: &HashMap<String, Vec<PathBuf>>) -> Option<PathBuf> {
    let target = raw.split('|').next()?.split('#').next()?.trim().replace('\\', "/");
    if target.is_empty() {
        return None;
    }
    let wanted = strip_markdown_extension(&target).to_lowercase();
    let name = wanted.rsplit('/').next()?;
    let candidates: Vec<&PathBuf> = index
        .get(name)?
        .iter()
        .filter(|path| {
            if !wanted.contains('/') {
                return true;
            }
            let relative = path.strip_prefix(root).unwrap_or(path).to_string_lossy().replace('\\', "/");
            let relative = strip_markdown_extension(&relative).to_lowercase();
            relative == wanted || relative.ends_with(&format!("/{wanted}"))
        })
        .collect();

    candidates
        .iter()
        .find(|path| path.parent() == source.parent())
        .or_else(|| candidates.iter().min_by_key(|path| path.as_os_str().len()))
        .map(|path| path.to_path_buf())
}

fn resolve_markdown_link(href: &str, source: &Path, root: &Path) -> Option<PathBuf> {
    let has_scheme = href
        .split_once(':')
        .is_some_and(|(scheme, _)| !scheme.is_empty() && scheme.chars().all(|c| c.is_ascii_alphanumeric() || "+.-".contains(c)));
    if has_scheme || href.starts_with('#') || href.starts_with("//") {
        return None;
    }
    let path = percent_decode(href.split(['#', '?']).next()?);
    let (base, relative) = match path.strip_prefix('/') {
        Some(from_root) => (root, from_root),
        None => (source.parent()?, path.as_str()),
    };
    let mut resolved = normalize(&base.join(relative));
    if resolved.extension().is_none() {
        resolved.set_extension("md");
    }
    is_markdown(&resolved).then_some(resolved)
}

/// Resolves `.` and `..` without touching the disk.
fn normalize(path: &Path) -> PathBuf {
    let mut normalized = PathBuf::new();
    for component in path.components() {
        match component {
            Component::CurDir => {}
            Component::ParentDir => {
                normalized.pop();
            }
            other => normalized.push(other),
        }
    }
    normalized
}

fn strip_markdown_extension(name: &str) -> &str {
    match name.rsplit_once('.') {
        Some((stem, _)) if is_markdown(Path::new(name)) => stem,
        _ => name,
    }
}

/// Decodes `%20` and other escapes. Invalid escapes are kept as written.
fn percent_decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut decoded = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        let hex = bytes.get(i + 1..i + 3).and_then(|h| std::str::from_utf8(h).ok());
        match (bytes[i], hex.and_then(|h| u8::from_str_radix(h, 16).ok())) {
            (b'%', Some(byte)) => {
                decoded.push(byte);
                i += 3;
            }
            (byte, _) => {
                decoded.push(byte);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&decoded).into_owned()
}

fn snippet(line: &str) -> String {
    let line = line.trim();
    if line.chars().count() > MAX_SNIPPET_CHARS {
        format!("{}…", line.chars().take(MAX_SNIPPET_CHARS).collect::<String>())
    } else {
        line.to_owned()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_util::temp_folder;

    #[test]
    fn extracts_links_outside_code_fences() {
        let text = "See [[Note|alias]] and [x](a.md#top).\n```\n[[Ignored]]\n```\n![[img.png]] [y](<my file.md>)";
        assert_eq!(
            extract_links(text),
            [
                (1, Link::Wiki("Note|alias".into())),
                (1, Link::Markdown("a.md#top".into())),
                (5, Link::Wiki("img.png".into())),
                (5, Link::Markdown("my file.md".into())),
            ]
        );
    }

    #[test]
    fn skips_links_in_inline_code() {
        assert_eq!(without_inline_code("a `[[X]]` b"), "a  b");
        assert_eq!(without_inline_code("``code with ` tick`` [[Y]]"), " [[Y]]");
        assert_eq!(without_inline_code("unclosed ` [[Z]]"), "unclosed ` [[Z]]");
        assert_eq!(without_inline_code("é `ü` ñ"), "é  ñ");
        let links = extract_links("Use `[[Note]]` or `[x](a.md)` to link. See [[Real]].");
        assert_eq!(links, [(1, Link::Wiki("Real".into()))]);
    }

    #[test]
    fn resolves_markdown_links_like_the_ui() {
        let root = Path::new("/v");
        let source = Path::new("/v/notes/a.md");
        let resolve = |href| resolve_markdown_link(href, source, root);
        assert_eq!(resolve("../guide/setup.md#x"), Some(PathBuf::from("/v/guide/setup.md")));
        assert_eq!(resolve("my%20note"), Some(PathBuf::from("/v/notes/my note.md")));
        assert_eq!(resolve("/index.md"), Some(PathBuf::from("/v/index.md")));
        assert_eq!(resolve("https://x.com/a.md"), None);
        assert_eq!(resolve("image.png"), None);
        assert_eq!(resolve("#heading"), None);
    }

    #[test]
    fn finds_backlinks_from_wikilinks_and_markdown_links() {
        let root = temp_folder("backlinks");
        let write = |name: &str, text: &str| {
            let path = root.join(name);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, text).unwrap();
        };
        write("guide/Setup.md", "# Setup\n[[Setup]] links to itself");
        write("archive/Setup.md", "# Old setup");
        write("guide/intro.md", "Read [[setup#Install]] first.");
        write("home.md", "Intro\n\nSee [setup](guide/Setup.md) and [[guide/Setup|here]].");
        write("archive/notes.md", "[[Setup]] means the archived one here.");
        write("code.md", "```\n[[Setup]]\n```\nInline: `[[Setup]]`");

        let target = root.join("guide/Setup.md");
        let found: Vec<(String, usize)> = find_backlinks(&root, &target)
            .into_iter()
            .map(|b| (b.name, b.line))
            .collect();
        assert_eq!(found.len(), 3, "{found:?}");
        assert!(found.contains(&("intro.md".into(), 1)));
        assert_eq!(found.iter().filter(|(name, line)| name == "home.md" && *line == 3).count(), 2);
    }
}
