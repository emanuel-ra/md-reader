mod backlinks;
mod commands;
mod document;
mod search;
mod tree;
mod watcher;

use tauri::{Manager, WindowEvent};

use commands::OpenWindows;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(OpenWindows::default())
        .on_window_event(|window, event| {
            if let WindowEvent::Destroyed = event {
                window.state::<OpenWindows>().remove(window.label());
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::open_file,
            commands::read_file,
            commands::open_folder,
            commands::read_folder,
            commands::open_window,
            commands::take_startup_path,
            commands::read_image,
            commands::find_image,
            commands::search_folder,
            commands::backlinks,
        ])
        .run(tauri::generate_context!())
        .expect("error while running the application");
}

#[cfg(test)]
mod test_util {
    use std::{fs, path::{Path, PathBuf}};

    /// An empty, canonical folder unique to this test run.
    pub fn temp_folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("md-reader-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dunce::canonicalize(dir).unwrap()
    }

    /// Creates `relative` inside `root`, with any missing folders.
    pub fn touch(root: &Path, relative: &str) {
        let path = root.join(relative);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, "x").unwrap();
    }
}
