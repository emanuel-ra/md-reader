# Technical decisions

Each entry records what was chosen, why, and what it costs. Add new entries at the end. If a decision changes, mark the old one as superseded instead of deleting it.

## 1. Tauri 2 with React and TypeScript

**Date:** 2026-12-24. **Status:** accepted

The app must run on Windows and macOS, and the author already works with React.

| Option | Why not |
|---|---|
| Electron | Bundles its own browser, so installers and memory use are larger |
| Avalonia (.NET) | Mermaid and KaTeX are web libraries and harder to integrate |

**Cost:** some Rust to learn, and each system uses its own webview, so changes need checking on both.

## 2. Isolate Tauri in `src/platform/`

**Date:** 2026-12-24. **Status:** accepted

Only `src/platform/` imports `@tauri-apps/*`. The UI can be tested without Tauri, and an API change is fixed in one place.

**Cost:** each new system feature needs a small wrapper.

## 3. Watch the folder, not the file

**Date:** 2026-12-24. **Status:** accepted

Many editors save by writing a temporary file and replacing the original, which can break a watcher attached to the file. The app watches the parent folder and filters by file name.

**Cost:** changes to other files in the folder also reach the filter.

## 4. Do not render embedded HTML

**Date:** 2026-12-24. **Status:** accepted

Files may come from anyone. Leaving HTML as text removes the main way a document could run scripts.

**Cost:** documents that use HTML, such as centered images or `<details>`, show the tags. Supporting it later requires sanitizing, for example with `rehype-sanitize`.

## 5. highlight.js for code colors

**Date:** 2026-12-24. **Status:** accepted

It runs synchronously as a plugin and needs little setup. Shiki was considered and left out to keep the first version simple.

**Cost:** less precise colors than Shiki.

## 6. No state library

**Date:** 2026-12-24. **Status:** accepted

There is one document and one screen, so a hook is enough. Redux, repositories, CQRS and dependency injection were ruled out: there is no database and no business logic to justify them.

## 7. English for everything in the project

**Date:** 2026-12-24. **Status:** accepted

Code, comments, file names, UI text and docs are in English.

The product was renamed from "Lector MD" to "MD Reader" before the first installer, because changing the name or identifier later makes the system treat it as a different app.
