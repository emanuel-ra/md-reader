//! Tauri commands. Each window has its own open file or workspace folder, and
//! can only read Markdown files inside it.

use std::{
    collections::HashMap,
    path::{Path, PathBuf},
    sync::Mutex,
};

use notify::RecommendedWatcher;
use tauri::{AppHandle, State, Window};

use crate::{
    document::{Document, load_document},
    tree::{Workspace, scan_workspace},
    watcher::{watch_file, watch_folder},
};

/// What a window may read. Paths are canonical.
enum Scope {
    File(PathBuf),
    Folder(PathBuf),
}

impl Scope {
    /// Compares whole path components, so `/notes-old` is not inside `/notes`.
    fn allows(&self, path: &Path) -> bool {
        match self {
            Scope::File(file) => path == file,
            Scope::Folder(root) => path.starts_with(root),
        }
    }
}

struct WindowState {
    scope: Scope,
    /// Dropping it stops watching.
    _watcher: RecommendedWatcher,
}

/// Window label to what that window has open.
#[derive(Default)]
pub struct OpenWindows(Mutex<HashMap<String, WindowState>>);

impl OpenWindows {
    fn set(&self, label: &str, state: WindowState) -> Result<(), String> {
        let mut windows = self.0.lock().map_err(|e| e.to_string())?;
        windows.insert(label.to_owned(), state);
        Ok(())
    }

    fn allows(&self, label: &str, path: &Path) -> Result<bool, String> {
        let windows = self.0.lock().map_err(|e| e.to_string())?;
        Ok(windows.get(label).is_some_and(|w| w.scope.allows(path)))
    }

    fn folder(&self, label: &str) -> Result<PathBuf, String> {
        let windows = self.0.lock().map_err(|e| e.to_string())?;
        match windows.get(label).map(|w| &w.scope) {
            Some(Scope::Folder(root)) => Ok(root.clone()),
            _ => Err("No folder is open.".into()),
        }
    }

    /// Called when the window closes, which also stops its watcher.
    pub fn remove(&self, label: &str) {
        if let Ok(mut windows) = self.0.lock() {
            windows.remove(label);
        }
    }
}

/// Resolves `..` and symbolic links, so the scope check sees the real location.
/// `dunce` avoids the `\\?\` prefix on Windows.
fn resolve(path: &Path) -> Result<PathBuf, String> {
    dunce::canonicalize(path).map_err(|e| format!("Could not read the file: {e}"))
}

/// Reads a file the user chose and makes it the window's only readable file.
/// Closes the window's workspace, if it had one.
#[tauri::command]
pub fn open_file(
    path: PathBuf,
    app: AppHandle,
    window: Window,
    windows: State<'_, OpenWindows>,
) -> Result<Document, String> {
    let path = resolve(&path)?;
    let document = load_document(&path)?;
    let watcher = watch_file(app, window.label().to_owned(), &path)?;
    windows.set(
        window.label(),
        WindowState {
            scope: Scope::File(path),
            _watcher: watcher,
        },
    )?;
    Ok(document)
}

/// Reads the open file again, or a file inside the open folder. Does not
/// change what is being watched.
#[tauri::command]
pub fn read_file(
    path: PathBuf,
    window: Window,
    windows: State<'_, OpenWindows>,
) -> Result<Document, String> {
    let path = resolve(&path)?;
    if !windows.allows(window.label(), &path)? {
        return Err("MD Reader only reads files inside the open folder.".into());
    }
    load_document(&path)
}

/// Lists a folder the user chose and makes it the window's workspace.
#[tauri::command]
pub async fn open_folder(
    path: PathBuf,
    app: AppHandle,
    window: Window,
    windows: State<'_, OpenWindows>,
) -> Result<Workspace, String> {
    let root = dunce::canonicalize(&path).map_err(|e| format!("Could not open the folder: {e}"))?;
    if !root.is_dir() {
        return Err("This is not a folder.".into());
    }
    let watcher = watch_folder(app, window.label().to_owned(), root.clone())?;
    let workspace = scan(root.clone()).await?;
    windows.set(
        window.label(),
        WindowState {
            scope: Scope::Folder(root),
            _watcher: watcher,
        },
    )?;
    Ok(workspace)
}

/// Lists the open folder again, after `tree-changed`. Does not change what is
/// being watched.
#[tauri::command]
pub async fn read_folder(
    window: Window,
    windows: State<'_, OpenWindows>,
) -> Result<Workspace, String> {
    let root = windows.folder(window.label())?;
    scan(root).await
}

/// Lists on a background thread, since a large folder can take a while.
async fn scan(root: PathBuf) -> Result<Workspace, String> {
    tauri::async_runtime::spawn_blocking(move || scan_workspace(&root))
        .await
        .map_err(|e| format!("Could not list the folder: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_util::{temp_folder, touch};

    #[test]
    fn folder_scope_rejects_paths_outside_it() {
        let root = temp_folder("scope");
        touch(&root, "inside.md");
        touch(&root, "sub/other.md");
        // Shares the folder's name as a prefix, but is a different folder.
        let sibling = root.with_file_name(format!("{}-other", root.file_name().unwrap().to_string_lossy()));
        touch(&sibling, "outside.md");
        let scope = Scope::Folder(root.clone());

        assert!(scope.allows(&resolve(&root.join("inside.md")).unwrap()));
        assert!(scope.allows(&resolve(&root.join("sub/../inside.md")).unwrap()));
        let escape = root.join("..").join(sibling.file_name().unwrap()).join("outside.md");
        assert!(!scope.allows(&resolve(&escape).unwrap()));
        assert!(!scope.allows(&resolve(&sibling.join("outside.md")).unwrap()));
    }

    #[test]
    fn file_scope_allows_only_that_file() {
        let root = temp_folder("file-scope");
        touch(&root, "a.md");
        touch(&root, "b.md");
        let scope = Scope::File(resolve(&root.join("a.md")).unwrap());
        assert!(scope.allows(&resolve(&root.join("a.md")).unwrap()));
        assert!(!scope.allows(&resolve(&root.join("b.md")).unwrap()));
    }

    #[cfg(unix)]
    #[test]
    fn symbolic_link_to_outside_is_rejected() {
        let root = temp_folder("symlink");
        let outside = temp_folder("symlink-target");
        touch(&outside, "secret.md");
        std::os::unix::fs::symlink(outside.join("secret.md"), root.join("link.md")).unwrap();
        let scope = Scope::Folder(root.clone());
        assert!(!scope.allows(&resolve(&root.join("link.md")).unwrap()));
    }
}
