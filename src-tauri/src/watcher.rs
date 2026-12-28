//! Watches the open file or workspace and emits events to the window that owns it.
//!
//! Both watchers watch folders, because many editors save by replacing the file.

use std::{
    ffi::OsStr,
    path::{Path, PathBuf},
};

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher, event::ModifyKind};
use tauri::{AppHandle, Emitter};

use crate::{document::is_markdown, tree::is_ignored_name};

/// Payload: the path of the Markdown file that changed.
pub const FILE_CHANGED: &str = "file-changed";
/// No payload: Markdown files or folders were added, removed or renamed.
pub const TREE_CHANGED: &str = "tree-changed";

/// Watches the file's folder and emits `file-changed` when the file changes.
pub fn watch_file(app: AppHandle, label: String, path: &Path) -> Result<RecommendedWatcher, String> {
    let folder = path.parent().ok_or("Invalid path.")?;
    let file_name = path.file_name().ok_or("Invalid path.")?.to_owned();
    let event_path = path.to_string_lossy().into_owned();

    let mut watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
        if res.is_ok_and(|event| is_file_change(&event, &file_name)) {
            let _ = app.emit_to(label.as_str(), FILE_CHANGED, &event_path);
        }
    })
    .map_err(watch_error)?;
    watcher
        .watch(folder, RecursiveMode::NonRecursive)
        .map_err(watch_error)?;
    Ok(watcher)
}

/// Watches the whole workspace and emits `file-changed` and `tree-changed`.
pub fn watch_folder(
    app: AppHandle,
    label: String,
    root: PathBuf,
) -> Result<RecommendedWatcher, String> {
    let watched = root.clone();
    let mut watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
        let Ok(event) = res else { return };
        let change = classify_folder_event(&event, &root);
        for path in &change.files {
            let _ = app.emit_to(label.as_str(), FILE_CHANGED, path.to_string_lossy());
        }
        if change.tree {
            let _ = app.emit_to(label.as_str(), TREE_CHANGED, ());
        }
    })
    .map_err(watch_error)?;
    watcher
        .watch(&watched, RecursiveMode::Recursive)
        .map_err(watch_error)?;
    Ok(watcher)
}

fn watch_error(e: notify::Error) -> String {
    format!("Could not watch for changes: {e}")
}

/// Ignores read events: otherwise, reading the file would trigger another reload.
fn is_file_change(event: &Event, file_name: &OsStr) -> bool {
    !matches!(event.kind, EventKind::Access(_))
        && event.paths.iter().any(|p| p.file_name() == Some(file_name))
}

#[derive(Debug, Default, PartialEq)]
struct FolderChange {
    /// Markdown files whose content may have changed.
    files: Vec<PathBuf>,
    /// Whether the listing may have changed.
    tree: bool,
}

/// Saving by replacing a file also counts as a tree change. That costs an
/// extra listing, which is cheaper than missing a real one.
fn classify_folder_event(event: &Event, root: &Path) -> FolderChange {
    let mut change = FolderChange::default();
    if matches!(event.kind, EventKind::Access(_)) {
        return change;
    }
    let structural = matches!(
        event.kind,
        EventKind::Create(_)
            | EventKind::Remove(_)
            | EventKind::Modify(ModifyKind::Name(_))
            | EventKind::Any
            | EventKind::Other
    );

    for path in &event.paths {
        let Ok(relative) = path.strip_prefix(root) else { continue };
        if relative.iter().any(is_ignored_name) {
            continue;
        }
        if is_markdown(path) {
            change.files.push(path.clone());
            change.tree |= structural;
        } else if structural && !path.is_file() {
            // A folder, or something already deleted: it may have held Markdown files.
            change.tree = true;
        }
    }
    change
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_util::temp_folder;
    use notify::event::{AccessKind, CreateKind, DataChange, RenameMode};
    use std::{fs, sync::mpsc, time::Duration};

    fn event(kind: EventKind, paths: &[&str]) -> Event {
        paths
            .iter()
            .fold(Event::new(kind), |e, p| e.add_path(PathBuf::from(p)))
    }

    fn classify(kind: EventKind, paths: &[&str]) -> FolderChange {
        classify_folder_event(&event(kind, paths), Path::new("/ws"))
    }

    #[test]
    fn content_change_reloads_without_listing() {
        let change = classify(EventKind::Modify(ModifyKind::Data(DataChange::Content)), &["/ws/a.md"]);
        assert_eq!(change.files, [PathBuf::from("/ws/a.md")]);
        assert!(!change.tree);
    }

    #[test]
    fn new_file_or_renamed_folder_changes_the_tree() {
        assert!(classify(EventKind::Create(CreateKind::File), &["/ws/new.md"]).tree);
        let rename = EventKind::Modify(ModifyKind::Name(RenameMode::Both));
        let change = classify(rename, &["/ws/old-folder", "/ws/new-folder"]);
        assert!(change.tree);
        assert!(change.files.is_empty());
    }

    #[test]
    fn ignores_reads_other_files_and_ignored_folders() {
        let none = FolderChange::default();
        assert_eq!(classify(EventKind::Access(AccessKind::Any), &["/ws/a.md"]), none);
        assert_eq!(classify(EventKind::Modify(ModifyKind::Any), &["/ws/notes.txt"]), none);
        assert_eq!(classify(EventKind::Create(CreateKind::Any), &["/ws/.git/x.md"]), none);
        assert_eq!(classify(EventKind::Create(CreateKind::Any), &["/ws/node_modules/a.md"]), none);
        assert_eq!(classify(EventKind::Create(CreateKind::Any), &["/other/a.md"]), none);
    }

    #[test]
    fn real_watcher_reports_new_files_in_subfolders() {
        let root = temp_folder("watch-tree");
        fs::create_dir_all(root.join("guide")).unwrap();
        let (tx, rx) = mpsc::channel();
        let watched = root.clone();
        let mut watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
            if let Ok(event) = res {
                let _ = tx.send(classify_folder_event(&event, &watched));
            }
        })
        .unwrap();
        watcher.watch(&root, RecursiveMode::Recursive).unwrap();
        // macOS may deliver the folder's creation event late.
        while rx.recv_timeout(Duration::from_millis(500)).is_ok() {}

        let new_file = root.join("guide").join("new.md");
        fs::write(&new_file, "one").unwrap();
        let deadline = std::time::Instant::now() + Duration::from_secs(5);
        let mut seen = FolderChange::default();
        while !(seen.tree && seen.files.contains(&new_file)) {
            let left = deadline.saturating_duration_since(std::time::Instant::now());
            let change = rx.recv_timeout(left).expect("no tree change for the new file");
            seen.tree |= change.tree;
            seen.files.extend(change.files);
        }
    }

    #[test]
    fn detects_replace_on_save_but_not_reads() {
        let dir = temp_folder("watch");
        let path = dir.join("a.md");
        fs::write(&path, "one").unwrap();
        let (tx, rx) = mpsc::channel();
        let mut watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
            if res.is_ok_and(|e| is_file_change(&e, OsStr::new("a.md"))) {
                let _ = tx.send(());
            }
        })
        .unwrap();
        watcher.watch(&dir, RecursiveMode::NonRecursive).unwrap();
        // macOS may deliver the creation event late.
        while rx.recv_timeout(Duration::from_millis(500)).is_ok() {}

        crate::document::load_document(&path).unwrap();
        assert!(rx.recv_timeout(Duration::from_millis(500)).is_err());

        let temp_path = dir.join("a.tmp");
        fs::write(&temp_path, "two").unwrap();
        fs::rename(&temp_path, &path).unwrap();
        assert!(rx.recv_timeout(Duration::from_secs(5)).is_ok());
    }
}
