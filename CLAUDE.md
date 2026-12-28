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

**Frontend layout:** `src/features/<name>/` groups code by feature:

- `document/`: rendering and link handling.
- `workspace/`: tabs, sidebar, and the `useWorkspace` hook.
- `settings/`: the View menu and settings saved in `localStorage`.
- `navigation/`: quick open (`fuzzy.ts`), the Search view, the outline and backlinks.
- `recent/`: recent folders and files, and each folder's saved tabs, in `localStorage`. All windows share it; `useRecent` updates on changes from any window.
- `src/ui/`: shared components that belong to no feature, such as `Menu`.

Tab state is a pure reducer in `workspace/tabs.ts`. A `jump` in that state scrolls to a heading or to a file line; lines work because `rehypeSourceLines` puts `data-line` on rendered blocks, offset by the frontmatter that `splitFrontmatter` removed. Tab identity is the canonical path returned by Rust, so never compare against a path the UI built itself.

**Platform boundary:** `src/platform/` is the only place that imports `@tauri-apps/*`. Components and hooks use its wrappers. Event wrappers (`onFileChanged`, `onFileDropped`) return a synchronous cleanup function, so they can be returned directly from `useEffect`.

**Open and reload flow** (spans `src/features/workspace/useWorkspace.ts`, `src/platform/files.ts`, `src-tauri/src/commands.rs`, `src-tauri/src/watcher.rs`):

- Each window has one scope, either a single file or a workspace folder, plus its own watcher. They are kept in `OpenWindows` by window label and dropped when the window closes.
- `open_window` creates a window from the first entry in `tauri.conf.json`'s `windows`. It stores an optional startup path that the new window collects with `take_startup_path` (only once). The capability applies to every window (`"windows": ["*"]`).
- `open_file` and `open_folder` set the scope *and* replace the watcher. `read_file` and `read_folder` only read, so reloads must use them.
- `read_file` canonicalizes the path and rejects anything outside the window's scope. Paths returned to the UI are canonical (via `dunce`).
- Rust watches folders, not files, because many editors save by replacing the file. `Access` events are ignored, since otherwise each reload would trigger another.
- A file scope watches the parent folder and filters events by file name.
- A workspace watches its root recursively and skips hidden folders and `node_modules`.
- Rust emits `file-changed` (payload: the path) and `tree-changed` (no payload) only to the owning window. The platform wrappers listen on the current window, not globally.
- `useWorkspace` reloads only paths that are open in a tab, debouncing per path, because one save fires several events. It lists the folder again after `tree-changed`.
- `search.rs` and `backlinks.rs` read every Markdown file in the folder on a background thread, with caps on files, sizes and matches. `backlinks.rs` must resolve links exactly like `src/features/document/links.ts`; change both together.
- The workspace listing (`tree.rs`) follows `.gitignore`, never follows symlinks, and stops at `MAX_FILES`.
- Commands return `Result<_, String>`; the error string is shown to the user as is.

**Security:** opened files are untrusted.

- `MarkdownView` relies on react-markdown not rendering embedded HTML; don't add `rehype-raw` or similar without sanitizing.
- Links never navigate the webview. `resolveLink` in `src/features/document/links.ts` decides what each one does: `#` links scroll, `http(s)`/`mailto` open externally, and relative or `/root` Markdown links open in a tab. Anything else is ignored. Rust still scope-checks the resolved path.
- The CSP in `src-tauri/tauri.conf.json` only allows images from the app itself, `data:`, `blob:` and `https:`. Local images go through Rust's `read_image`, which only reads image extensions under the window's image root (the folder, or the open file's folder), and capped at 25 MB. `LocalImage` turns the bytes into a `blob:` URL. Don't enable Tauri's asset protocol instead: it would expose every file type.
- Custom Markdown syntax is handled by remark plugins in `src/features/document/` (`remarkCallouts`, `remarkWikilinks`) that only set element names, classes and `data-*` attributes. Frontmatter is split off before rendering and parsed with `yaml`, which never runs code.

## Changes that touch several files

- **Supported extensions:** `MARKDOWN_EXTENSIONS` in `src-tauri/src/document.rs` and in `src/markdown.ts`. Images: `IMAGE_EXTENSIONS` in `src-tauri/src/commands.rs` and `IMAGE_TYPES` in `src/markdown.ts`.
- **New Rust command:** register it in `generate_handler!` in `lib.rs` and wrap it in `src/platform/`.
- **New Tauri or plugin API:** usually needs a permission in `src-tauri/capabilities/default.json`; plugins must also be registered in `run()`.
- **App version:** `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`.

Colors in `src/styles.css` are `light-dark()` variables on `:root`; use them so both themes keep working.
