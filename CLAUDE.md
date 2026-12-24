# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

MD Reader is a read-only Markdown viewer for Windows and macOS: Tauri 2 (Rust) + React 19 + TypeScript.

## Commands

| Command | What it does |
|---|---|
| `npm run tauri dev` | Runs the app (starts Vite on fixed port 1420; fails if the port is taken) |
| `npm run tauri build` | Builds the installer for the current OS |
| `npm run build` | Type-checks (`tsc`) and builds the frontend only |
| `npx tsc --noEmit` | Type-check only |
| `cargo test --manifest-path src-tauri/Cargo.toml` | Runs the Rust tests |
| `cargo test --manifest-path src-tauri/Cargo.toml rejects_other_files` | Runs a single test by name |

There are no frontend tests and no JS linter; `tsc` is strict and rejects unused locals and parameters. `npm run dev` alone serves the UI in a browser, where the Tauri APIs don't work.

## Architecture

**Platform boundary:** `src/platform/` is the only place that imports `@tauri-apps/*`. Components and hooks use its wrappers. Event wrappers (`onFileChanged`, `onFileDropped`) return a synchronous cleanup function, so they can be returned directly from `useEffect`.

**Open and reload flow** (spans `src/useDocument.ts`, `src/platform/files.ts`, `src-tauri/src/lib.rs`):

- `open_file` reads the file *and* replaces the single active watcher; `read_file` only reads. Reloads must use `read_file`, so they don't recreate the watcher.
- Rust watches the parent folder, not the file, because many editors save by replacing the file. Events are filtered by file name, and `Access` events are ignored, since otherwise each reload would trigger another.
- Rust emits `file-changed` with the document path. `useDocument` ignores other paths and debounces, because one save fires several events.
- Commands return `Result<_, String>`; the error string is shown to the user as is.

**Security:** opened files are untrusted.

- `MarkdownView` relies on react-markdown not rendering embedded HTML; don't add `rehype-raw` or similar without sanitizing.
- Links never navigate the webview: `#` links scroll, `http(s)`/`mailto` open externally, anything else is ignored.
- The CSP in `src-tauri/tauri.conf.json` only allows images from the app itself, `data:` and `https:`. Relative local images don't work yet (listed in the README's to-do).

## Changes that touch several files

- **Supported extensions:** `MARKDOWN_EXTENSIONS` in `lib.rs` and the filter in `src/platform/dialogs.ts`.
- **New Rust command:** register it in `generate_handler!` in `lib.rs` and wrap it in `src/platform/`.
- **New Tauri or plugin API:** usually needs a permission in `src-tauri/capabilities/default.json`; plugins must also be registered in `run()`.
- **App version:** `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`.

Colors in `src/styles.css` are `light-dark()` variables on `:root`; use them so both themes keep working.
