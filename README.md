# MD Reader

Markdown file reader for Windows and macOS. Tauri 2 + React + TypeScript.

## Requirements

- Node.js 22 or later
- Stable Rust: <https://rustup.rs>
- **Windows:** Visual Studio or Build Tools with the "Desktop development with C++" workload
- **macOS:** `xcode-select --install`

## Usage

| Command | What it does |
|---|---|
| `npm install` | Installs the dependencies |
| `npm run tauri dev` | Opens the app in development mode |
| `npm run tauri build` | Builds the installer for the current system |
| `cargo test --manifest-path src-tauri/Cargo.toml` | Runs the Rust tests |

## Structure

- `src/features/workspace/`: folders, tabs, sidebar, reload on save, drag and drop
- `src/features/document/`: renders the Markdown and handles links
- `src/features/navigation/`: quick open, search in files, outline, backlinks
- `src/features/recent/`: recent folders and files, and each folder's saved tabs
- `src/features/settings/`: View menu and saved settings
- `src/ui/`: shared components, such as the dropdown menu
- `src/platform/`: the only place that imports `@tauri-apps/*`
- `src-tauri/src/`: reads files and images, lists, watches and searches folders, finds backlinks
- `src-tauri/capabilities/default.json`: window permissions

## Documentation

- `docs/features.md`: what the app does, shortcuts, limits and plans
- `docs/architecture.md`: how it works
- `docs/decisions.md`: why it works that way

## To do

- Opening files by double-click, Mermaid and KaTeX. See `docs/features.md`
