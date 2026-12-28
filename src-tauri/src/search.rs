//! Searches the text of a workspace's Markdown files.

use std::{fs, path::Path};

use serde::Serialize;

use crate::tree::{MAX_FILES, list_markdown_files};

/// Caps that keep a broad query in a large folder from flooding the UI.
const MAX_MATCHES: usize = 1000;
const MAX_MATCHES_PER_FILE: usize = 50;
/// Larger files are skipped; Markdown that size is almost always generated.
const MAX_FILE_BYTES: u64 = 5 * 1024 * 1024;
/// Characters of context kept around a match.
const CONTEXT_BEFORE: usize = 40;
const CONTEXT_AFTER: usize = 120;

#[derive(Serialize, Default)]
pub struct SearchResults {
    pub files: Vec<FileMatches>,
    /// True when the caps cut the results short.
    pub truncated: bool,
}

#[derive(Serialize)]
pub struct FileMatches {
    pub path: String,
    pub name: String,
    pub matches: Vec<LineMatch>,
}

/// The line is split around the first match, so the UI can highlight it
/// without dealing with byte offsets.
#[derive(Serialize, Debug, PartialEq)]
pub struct LineMatch {
    /// 1-based.
    pub line: usize,
    pub before: String,
    pub matched: String,
    pub after: String,
}

pub fn search(root: &Path, query: &str, case_sensitive: bool) -> SearchResults {
    let mut results = SearchResults::default();
    if query.trim().is_empty() {
        return results;
    }
    let mut total = 0;
    for path in list_markdown_files(root, MAX_FILES).0 {
        if fs::metadata(&path).map_or(true, |m| m.len() > MAX_FILE_BYTES) {
            continue;
        }
        let Ok(bytes) = fs::read(&path) else { continue };
        let text = String::from_utf8_lossy(&bytes);

        let mut matches = Vec::new();
        for (index, line) in text.lines().enumerate() {
            let Some(found) = find_match(line, query, case_sensitive) else { continue };
            if matches.len() == MAX_MATCHES_PER_FILE || total == MAX_MATCHES {
                results.truncated = true;
                break;
            }
            matches.push(split_line(index + 1, line, found));
            total += 1;
        }
        if !matches.is_empty() {
            results.files.push(FileMatches {
                path: path.to_string_lossy().into_owned(),
                name: path.file_name().unwrap_or_default().to_string_lossy().into_owned(),
                matches,
            });
        }
        if total == MAX_MATCHES {
            results.truncated = true;
            break;
        }
    }
    results
}

/// Returns the byte range of the first match. Ignoring case compares
/// lowercased characters, so it works beyond ASCII (`É` matches `é`).
fn find_match(line: &str, needle: &str, case_sensitive: bool) -> Option<(usize, usize)> {
    if case_sensitive {
        return line.find(needle).map(|start| (start, start + needle.len()));
    }
    let needle: Vec<char> = needle.chars().flat_map(char::to_lowercase).collect();
    for (start, _) in line.char_indices() {
        let mut wanted = needle.iter().peekable();
        let mut end = start;
        for (offset, c) in line[start..].char_indices() {
            if wanted.peek().is_none() {
                break;
            }
            if !c.to_lowercase().all(|lower| wanted.next() == Some(&lower)) {
                break;
            }
            end = start + offset + c.len_utf8();
        }
        if wanted.peek().is_none() && end > start {
            return Some((start, end));
        }
    }
    None
}

fn split_line(line: usize, text: &str, (start, end): (usize, usize)) -> LineMatch {
    let before = &text[..start];
    let after = &text[end..];
    let before_chars = before.chars().count();
    let before = if before_chars > CONTEXT_BEFORE {
        format!("…{}", before.chars().skip(before_chars - CONTEXT_BEFORE).collect::<String>())
    } else {
        before.trim_start().to_owned()
    };
    let after = if after.chars().count() > CONTEXT_AFTER {
        format!("{}…", after.chars().take(CONTEXT_AFTER).collect::<String>())
    } else {
        after.to_owned()
    };
    LineMatch {
        line,
        before,
        matched: text[start..end].to_owned(),
        after,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_util::{temp_folder, touch};

    #[test]
    fn matches_ignoring_case_beyond_ascii() {
        assert_eq!(find_match("Café au lait", "CAFÉ", false), Some((0, 5)));
        assert_eq!(find_match("Une RÉSUMÉ", "résumé", false), Some((4, 12)));
        assert_eq!(find_match("abc", "B", true), None);
        assert_eq!(find_match("abc", "b", true), Some((1, 2)));
        assert_eq!(find_match("ab", "abc", false), None);
    }

    #[test]
    fn splits_the_line_around_the_match_with_limited_context() {
        let long = format!("{}needle{}", "x".repeat(100), "y".repeat(200));
        let found = find_match(&long, "needle", false).unwrap();
        let split = split_line(3, &long, found);
        assert_eq!(split.matched, "needle");
        assert_eq!(split.before.chars().count(), CONTEXT_BEFORE + 1);
        assert!(split.before.starts_with('…') && split.after.ends_with('…'));
        assert_eq!(split_line(1, "  hi there", (2, 4)).before, "");
    }

    #[test]
    fn searches_markdown_files_with_line_numbers() {
        let root = temp_folder("search");
        std::fs::write(root.join("a.md"), "# Title\nfind ME here\nnothing\nme again").unwrap();
        touch(&root, "b.md");
        std::fs::write(root.join("c.txt"), "find me").unwrap();

        let results = search(&root, "me", false);
        assert_eq!(results.files.len(), 1);
        let lines: Vec<usize> = results.files[0].matches.iter().map(|m| m.line).collect();
        assert_eq!(lines, [2, 4]);
        assert!(!results.truncated);
        assert!(search(&root, "  ", false).files.is_empty());
    }
}
