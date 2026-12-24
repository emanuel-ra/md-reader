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

- `src/useDocument.ts`: open, reload on save, drag and drop
- `src/MarkdownView.tsx`: renders the Markdown
- `src/platform/`: the only place that imports `@tauri-apps/*`
- `src-tauri/src/lib.rs`: reads the file and watches it for changes
- `src-tauri/capabilities/default.json`: window permissions

## To do

- Local images with relative paths
- Table of contents, Mermaid and opening files by double-click
