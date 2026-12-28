//! Tauri commands. Each window has its own open file or workspace folder, and
//! can only read Markdown files inside it.

use std::{
    collections::HashMap,
    ffi::OsStr,
    fs,
    path::{Path, PathBuf},
    sync::{
        Mutex, MutexGuard,
        atomic::{AtomicU32, Ordering},
    },
};

use notify::RecommendedWatcher;
use tauri::{AppHandle, State, WebviewWindowBuilder, Window, ipc::Response};

use crate::{
    backlinks::{Backlink, find_backlinks},
    document::{Document, load_document},
    search::{SearchResults, search},
    tree::{Workspace, find_by_name, scan_workspace},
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

    /// Images may be anywhere in the open folder, or next to the open file and
    /// in the folders below it.
    fn image_root(&self) -> Option<&Path> {
        match self {
            Scope::File(file) => file.parent(),
            Scope::Folder(root) => Some(root),
        }
    }
}

/// Keep in sync with `IMAGE_TYPES` in `src/markdown.ts`.
const IMAGE_EXTENSIONS: [&str; 9] = ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "bmp", "ico"];
const MAX_IMAGE_BYTES: u64 = 25 * 1024 * 1024;

fn is_image(path: &Path) -> bool {
    path.extension()
        .and_then(OsStr::to_str)
        .is_some_and(|ext| IMAGE_EXTENSIONS.contains(&ext.to_lowercase().as_str()))
}

struct WindowState {
    scope: Scope,
    /// Dropping it stops watching.
    _watcher: RecommendedWatcher,
}

/// Per window label: what the window has open, and what a new window should
/// open when it starts.
#[derive(Default)]
pub struct OpenWindows(Mutex<Windows>);

#[derive(Default)]
struct Windows {
    open: HashMap<String, WindowState>,
    startup_paths: HashMap<String, PathBuf>,
}

impl OpenWindows {
    fn lock(&self) -> Result<MutexGuard<'_, Windows>, String> {
        self.0.lock().map_err(|e| e.to_string())
    }

    fn set(&self, label: &str, state: WindowState) -> Result<(), String> {
        self.lock()?.open.insert(label.to_owned(), state);
        Ok(())
    }

    fn allows(&self, label: &str, path: &Path) -> Result<bool, String> {
        Ok(self.lock()?.open.get(label).is_some_and(|w| w.scope.allows(path)))
    }

    fn folder(&self, label: &str) -> Result<PathBuf, String> {
        match self.lock()?.open.get(label).map(|w| &w.scope) {
            Some(Scope::Folder(root)) => Ok(root.clone()),
            _ => Err("No folder is open.".into()),
        }
    }

    fn image_root(&self, label: &str) -> Result<Option<PathBuf>, String> {
        Ok(self
            .lock()?
            .open
            .get(label)
            .and_then(|w| w.scope.image_root())
            .map(Path::to_path_buf))
    }

    fn set_startup_path(&self, label: &str, path: PathBuf) -> Result<(), String> {
        self.lock()?.startup_paths.insert(label.to_owned(), path);
        Ok(())
    }

    /// Returns the path only once, so reloading the window does not reopen it.
    fn take_startup_path(&self, label: &str) -> Result<Option<PathBuf>, String> {
        Ok(self.lock()?.startup_paths.remove(label))
    }

    /// Called when the window closes, which also stops its watcher.
    pub fn remove(&self, label: &str) {
        if let Ok(mut windows) = self.0.lock() {
            windows.open.remove(label);
            windows.startup_paths.remove(label);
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

/// Reads an image a document shows. Returns raw bytes, which the UI turns
/// into a `blob:` URL. Only images inside the window's image root are read.
#[tauri::command]
pub async fn read_image(
    path: PathBuf,
    window: Window,
    windows: State<'_, OpenWindows>,
) -> Result<Response, String> {
    let path = dunce::canonicalize(&path).map_err(|e| format!("Could not read the image: {e}"))?;
    if !is_image(&path) {
        return Err("This is not a supported image.".into());
    }
    let root = windows.image_root(window.label())?;
    if !root.is_some_and(|root| path.starts_with(root)) {
        return Err("MD Reader only shows images inside the open folder.".into());
    }
    let size = fs::metadata(&path).map_err(|e| format!("Could not read the image: {e}"))?.len();
    if size > MAX_IMAGE_BYTES {
        return Err("This image is too large to show.".into());
    }
    let bytes = fs::read(&path).map_err(|e| format!("Could not read the image: {e}"))?;
    Ok(Response::new(bytes))
}

/// Finds an image by name for `![[embeds]]`, which name a file without its
/// folder. `near` is the folder of the document that embeds it.
#[tauri::command]
pub async fn find_image(
    name: String,
    near: PathBuf,
    window: Window,
    windows: State<'_, OpenWindows>,
) -> Result<Option<String>, String> {
    let Some(root) = windows.image_root(window.label())? else { return Ok(None) };
    tauri::async_runtime::spawn_blocking(move || {
        find_by_name(&root, &name, &near, is_image).map(|path| path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|e| format!("Could not look for the image: {e}"))
}

/// Searches the text of the open folder's Markdown files.
#[tauri::command]
pub async fn search_folder(
    query: String,
    case_sensitive: bool,
    window: Window,
    windows: State<'_, OpenWindows>,
) -> Result<SearchResults, String> {
    let root = windows.folder(window.label())?;
    tauri::async_runtime::spawn_blocking(move || search(&root, &query, case_sensitive))
        .await
        .map_err(|e| format!("Could not search the folder: {e}"))
}

/// Lists the notes in the open folder that link to `path`.
#[tauri::command]
pub async fn backlinks(
    path: PathBuf,
    window: Window,
    windows: State<'_, OpenWindows>,
) -> Result<Vec<Backlink>, String> {
    let root = windows.folder(window.label())?;
    let target = resolve(&path)?;
    if !target.starts_with(&root) {
        return Err("MD Reader only reads files inside the open folder.".into());
    }
    tauri::async_runtime::spawn_blocking(move || find_backlinks(&root, &target))
        .await
        .map_err(|e| format!("Could not look for backlinks: {e}"))
}

static NEXT_WINDOW: AtomicU32 = AtomicU32::new(1);

/// Opens a new window, like the first one. If `path` is given, the new window
/// opens that file or folder when it starts.
///
/// Async, because creating a window from a synchronous command can deadlock on Windows.
#[tauri::command]
pub async fn open_window(
    path: Option<PathBuf>,
    app: AppHandle,
    windows: State<'_, OpenWindows>,
) -> Result<(), String> {
    let mut config = app
        .config()
        .app
        .windows
        .first()
        .cloned()
        .ok_or("The app has no window configuration.")?;
    config.label = format!("window-{}", NEXT_WINDOW.fetch_add(1, Ordering::Relaxed));
    if let Some(path) = path {
        windows.set_startup_path(&config.label, path)?;
    }
    let error = |e: tauri::Error| format!("Could not open a new window: {e}");
    WebviewWindowBuilder::from_config(&app, &config)
        .map_err(error)?
        .build()
        .map_err(error)?;
    Ok(())
}

/// The file or folder this window was opened for, if any.
#[tauri::command]
pub fn take_startup_path(window: Window, windows: State<'_, OpenWindows>) -> Result<Option<String>, String> {
    Ok(windows
        .take_startup_path(window.label())?
        .map(|path| path.to_string_lossy().into_owned()))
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

    #[test]
    fn images_are_allowed_next_to_a_single_file() {
        let root = temp_folder("image-root");
        touch(&root, "doc.md");
        let file = resolve(&root.join("doc.md")).unwrap();
        assert_eq!(Scope::File(file).image_root(), Some(root.as_path()));
        assert_eq!(Scope::Folder(root.clone()).image_root(), Some(root.as_path()));
        assert!(is_image(Path::new("a/photo.JPG")) && !is_image(Path::new("a/notes.md")) && !is_image(Path::new("id_rsa")));
    }

    #[test]
    fn startup_path_is_taken_once_and_dropped_with_the_window() {
        let windows = OpenWindows::default();
        windows.set_startup_path("window-1", PathBuf::from("/notes")).unwrap();
        windows.set_startup_path("window-2", PathBuf::from("/docs")).unwrap();
        assert_eq!(windows.take_startup_path("window-1").unwrap(), Some(PathBuf::from("/notes")));
        assert_eq!(windows.take_startup_path("window-1").unwrap(), None);
        windows.remove("window-2");
        assert_eq!(windows.take_startup_path("window-2").unwrap(), None);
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
