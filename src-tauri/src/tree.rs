//! Lists the Markdown files of a workspace folder as a tree.

use std::{
    collections::BTreeMap,
    ffi::{OsStr, OsString},
    path::{Path, PathBuf},
};

use ignore::WalkBuilder;
use serde::Serialize;

use crate::document::is_markdown;

/// Stops the listing here, so opening a huge folder cannot freeze the app.
pub const MAX_FILES: usize = 5000;

#[derive(Serialize)]
pub struct Workspace {
    pub root: String,
    pub name: String,
    pub tree: Vec<TreeNode>,
    /// True when the folder has more than `MAX_FILES` Markdown files.
    pub truncated: bool,
}

/// A folder has `children`; a file does not.
#[derive(Serialize, Debug)]
pub struct TreeNode {
    pub name: String,
    pub path: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub children: Option<Vec<TreeNode>>,
}

/// Names skipped in the listing and in change events: hidden entries, such as
/// `.git` and `.obsidian`, and `node_modules`.
pub fn is_ignored_name(name: &OsStr) -> bool {
    name.as_encoded_bytes().first() == Some(&b'.') || name == OsStr::new("node_modules")
}

pub fn scan_workspace(root: &Path) -> Workspace {
    let (files, truncated) = list_markdown_files(root, MAX_FILES);
    Workspace {
        root: root.to_string_lossy().into_owned(),
        name: root
            .file_name()
            .unwrap_or(root.as_os_str())
            .to_string_lossy()
            .into_owned(),
        tree: build_tree(root, &files),
        truncated,
    }
}

/// Follows `.gitignore` even outside a Git repository, and never follows
/// symbolic links, which can point outside the folder or loop.
pub fn list_markdown_files(root: &Path, max: usize) -> (Vec<PathBuf>, bool) {
    let mut files = Vec::new();
    for path in walk_files(root).filter(|p| is_markdown(p)) {
        if files.len() == max {
            return (files, true);
        }
        files.push(path);
    }
    (files, false)
}

fn walk_files(root: &Path) -> impl Iterator<Item = PathBuf> {
    WalkBuilder::new(root)
        .follow_links(false)
        .require_git(false)
        .filter_entry(|entry| entry.depth() == 0 || !is_ignored_name(entry.file_name()))
        .build()
        .flatten()
        .filter(|entry| entry.file_type().is_some_and(|t| t.is_file()))
        .map(|entry| entry.into_path())
}

/// Finds a file by name, or by the end of its path (`attachments/photo.png`),
/// ignoring case, as Obsidian does for embeds. Prefers a file in `near`, then
/// the one closest to the root. Names that try to leave the folder match nothing.
pub fn find_by_name(root: &Path, name: &str, near: &Path, accept: impl Fn(&Path) -> bool) -> Option<PathBuf> {
    let wanted: Vec<String> = Path::new(name)
        .components()
        .map(|c| match c {
            std::path::Component::Normal(part) => Some(part.to_string_lossy().to_lowercase()),
            _ => None,
        })
        .collect::<Option<_>>()?;
    if wanted.is_empty() {
        return None;
    }

    walk_files(root)
        .filter(|path| accept(path))
        .filter(|path| {
            let parts: Vec<String> = path
                .strip_prefix(root)
                .unwrap_or(path)
                .iter()
                .map(|p| p.to_string_lossy().to_lowercase())
                .collect();
            parts.ends_with(&wanted)
        })
        .min_by_key(|path| (path.parent() != Some(near), path.components().count()))
}

#[derive(Default)]
struct Folder {
    folders: BTreeMap<OsString, Folder>,
    files: Vec<OsString>,
}

/// Only folders that contain Markdown files, directly or deeper, appear.
fn build_tree(root: &Path, files: &[PathBuf]) -> Vec<TreeNode> {
    let mut top = Folder::default();
    for file in files {
        let Ok(relative) = file.strip_prefix(root) else { continue };
        let mut parts: Vec<&OsStr> = relative.iter().collect();
        let Some(name) = parts.pop() else { continue };
        let mut folder = &mut top;
        for part in parts {
            folder = folder.folders.entry(part.to_owned()).or_default();
        }
        folder.files.push(name.to_owned());
    }
    to_nodes(top, root)
}

/// Folders first, then files, each sorted by name ignoring case.
fn to_nodes(folder: Folder, path: &Path) -> Vec<TreeNode> {
    let mut folders: Vec<TreeNode> = folder
        .folders
        .into_iter()
        .map(|(name, child)| {
            let child_path = path.join(&name);
            TreeNode {
                name: name.to_string_lossy().into_owned(),
                path: child_path.to_string_lossy().into_owned(),
                children: Some(to_nodes(child, &child_path)),
            }
        })
        .collect();
    let mut files: Vec<TreeNode> = folder
        .files
        .into_iter()
        .map(|name| TreeNode {
            name: name.to_string_lossy().into_owned(),
            path: path.join(&name).to_string_lossy().into_owned(),
            children: None,
        })
        .collect();

    sort_by_name(&mut folders);
    sort_by_name(&mut files);
    folders.extend(files);
    folders
}

fn sort_by_name(nodes: &mut [TreeNode]) {
    nodes.sort_by_cached_key(|node| (node.name.to_lowercase(), node.name.clone()));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_util::{temp_folder, touch};

    fn names(nodes: &[TreeNode]) -> Vec<&str> {
        nodes.iter().map(|n| n.name.as_str()).collect()
    }

    #[test]
    fn lists_markdown_folders_first_and_skips_ignored() {
        let root = temp_folder("tree");
        for file in [
            "b.md",
            "A.md",
            "notes.txt",
            "guide/intro.md",
            "guide/image.png",
            "empty/readme.txt",
            ".obsidian/hidden.md",
            "node_modules/pkg/readme.md",
            "build/output.md",
        ] {
            touch(&root, file);
        }
        std::fs::write(root.join(".gitignore"), "build/\n").unwrap();

        let workspace = scan_workspace(&root);

        assert_eq!(names(&workspace.tree), ["guide", "A.md", "b.md"]);
        let guide = workspace.tree[0].children.as_ref().unwrap();
        assert_eq!(names(guide), ["intro.md"]);
        assert_eq!(guide[0].path, root.join("guide").join("intro.md").to_string_lossy());
        assert!(workspace.tree[1].children.is_none());
        assert!(!workspace.truncated);
    }

    #[test]
    fn finds_attachments_by_name_preferring_nearby_and_shallow() {
        let root = temp_folder("find");
        for file in ["notes/a.md", "notes/photo.png", "deep/x/photo.png", "attachments/Diagram.PNG", ".hidden/secret.png"] {
            touch(&root, file);
        }
        let any = |_: &Path| true;
        let notes = root.join("notes");
        let deep = root.join("deep").join("x");
        assert_eq!(find_by_name(&root, "photo.png", &notes, any), Some(notes.join("photo.png")));
        assert_eq!(find_by_name(&root, "photo.png", &deep, any), Some(deep.join("photo.png")));
        assert_eq!(find_by_name(&root, "diagram.png", &notes, any), Some(root.join("attachments/Diagram.PNG")));
        assert_eq!(find_by_name(&root, "x/photo.png", &notes, any), Some(deep.join("photo.png")));
        assert_eq!(find_by_name(&root, "secret.png", &notes, any), None);
        assert_eq!(find_by_name(&root, "../photo.png", &notes, any), None);
        assert_eq!(find_by_name(&root, "/etc/hosts", &notes, any), None);
    }

    #[test]
    fn stops_at_the_file_limit() {
        let root = temp_folder("limit");
        for file in ["a.md", "b.md", "c.md"] {
            touch(&root, file);
        }
        let (files, truncated) = list_markdown_files(&root, 2);
        assert_eq!(files.len(), 2);
        assert!(truncated);
    }
}
