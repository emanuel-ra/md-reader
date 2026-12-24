use std::{
    ffi::OsStr,
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};

use notify::{Event, EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

const MARKDOWN_EXTENSIONS: [&str; 3] = ["md", "markdown", "mdx"];

/// Holds the active watcher. Replacing it stops the previous one.
#[derive(Default)]
struct ActiveWatcher(Mutex<Option<RecommendedWatcher>>);

#[derive(Serialize)]
struct Document {
    path: String,
    name: String,
    content: String,
}

fn load_document(path: &Path) -> Result<Document, String> {
    let is_markdown = path
        .extension()
        .and_then(OsStr::to_str)
        .is_some_and(|ext| MARKDOWN_EXTENSIONS.contains(&ext.to_lowercase().as_str()));
    if !is_markdown {
        return Err("This is not a Markdown file (.md, .markdown or .mdx).".into());
    }

    let bytes = fs::read(path).map_err(|e| format!("Could not read the file: {e}"))?;
    let text = String::from_utf8_lossy(&bytes);
    Ok(Document {
        path: path.to_string_lossy().into_owned(),
        name: path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned(),
        // Some Windows editors add a BOM at the start of the file.
        content: text.trim_start_matches('\u{feff}').to_owned(),
    })
}

/// Ignores read events: otherwise, reading the file would trigger another reload.
fn is_file_change(event: &Event, file_name: &OsStr) -> bool {
    !matches!(event.kind, EventKind::Access(_))
        && event.paths.iter().any(|p| p.file_name() == Some(file_name))
}

#[tauri::command]
fn read_file(path: PathBuf) -> Result<Document, String> {
    load_document(&path)
}

/// Reads the file and starts watching it. Emits `file-changed` with its path.
#[tauri::command]
fn open_file(
    path: PathBuf,
    app: AppHandle,
    active_watcher: State<'_, ActiveWatcher>,
) -> Result<Document, String> {
    let document = load_document(&path)?;
    let folder = path.parent().ok_or("Invalid path.")?.to_path_buf();
    let file_name = path.file_name().ok_or("Invalid path.")?.to_owned();
    let event_path = document.path.clone();

    let mut watcher = notify::recommended_watcher(move |res: notify::Result<Event>| {
        if res.is_ok_and(|event| is_file_change(&event, &file_name)) {
            let _ = app.emit("file-changed", &event_path);
        }
    })
    .map_err(|e| format!("Could not watch the file: {e}"))?;

    // Watch the folder because many editors save by replacing the file.
    watcher
        .watch(&folder, RecursiveMode::NonRecursive)
        .map_err(|e| format!("Could not watch the file: {e}"))?;

    *active_watcher.0.lock().map_err(|e| e.to_string())? = Some(watcher);
    Ok(document)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(ActiveWatcher::default())
        .invoke_handler(tauri::generate_handler![open_file, read_file])
        .run(tauri::generate_context!())
        .expect("error while running the application");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{sync::mpsc, time::Duration};

    fn temp_folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("lector-md-{name}-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn reads_markdown_and_strips_bom() {
        let path = temp_folder("bom").join("Café.MD");
        fs::write(&path, "\u{feff}# Résumé").unwrap();
        let doc = load_document(&path).unwrap();
        assert_eq!(doc.content, "# Résumé");
        assert_eq!(doc.name, "Café.MD");
    }

    #[test]
    fn rejects_other_files() {
        assert!(load_document(Path::new("secret.env")).is_err());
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

        load_document(&path).unwrap();
        assert!(rx.recv_timeout(Duration::from_millis(500)).is_err());

        let temp_path = dir.join("a.tmp");
        fs::write(&temp_path, "two").unwrap();
        fs::rename(&temp_path, &path).unwrap();
        assert!(rx.recv_timeout(Duration::from_secs(5)).is_ok());
    }
}
