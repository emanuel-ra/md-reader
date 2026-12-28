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

**Date:** 2026-12-24. **Status:** accepted. Revised 2026-12-27: with workspaces and tabs, state lives in a pure `useReducer` reducer (`features/workspace/tabs.ts`). That is still enough: one window has one screen, and nothing else shares the state.

There is one document and one screen, so a hook is enough. Redux, repositories, CQRS and dependency injection were ruled out: there is no database and no business logic to justify them.

## 7. English for everything in the project

**Date:** 2026-12-24. **Status:** accepted

Code, comments, file names, UI text and docs are in English.

The product was renamed from "Lector MD" to "MD Reader" before the first installer, because changing the name or identifier later makes the system treat it as a different app.

## 8. One workspace per window

**Date:** 2026-12-27. **Status:** accepted

Users want to open several folders at once, such as a project's `docs/` and an Obsidian vault. Each window holds one workspace, and the user switches between them with the system's window switching.

| Option | Why not |
|---|---|
| Several folders in one window (like VS Code's multi-root workspaces) | Needs one watcher per root. File names can clash across roots in tabs and wikilinks. The list of roots has to be saved. It can be added later, because Rust already keeps state per window |

**Cost:** each window has its own watcher and listing. Rust keeps a map from window label to state, and events are sent only to the window that owns them.

## 9. Reads are limited to the window's file or folder

**Date:** 2026-12-27. **Status:** accepted

Once links between local files work, an untrusted document could point to `../../somewhere.md`. `read_file` canonicalizes the path, which resolves `..` and symbolic links, and rejects it unless it is the open file or lies inside the open folder. Only `open_file` and `open_folder`, which take paths the user chose, can change the scope.

**Cost:** files outside the folder can't be opened through links. Paths are canonical, so on macOS `/var/...` shows up as `/private/var/...`.

## 10. Recursive watcher per workspace

**Date:** 2026-12-27. **Status:** accepted. Extends decision 3

A workspace is watched with one recursive watcher on its root, as an extension of decision 3. Changes to Markdown files emit `file-changed`. Additions, removals and renames emit `tree-changed`, and the UI then lists the folder again. Saves that replace the file also count as tree changes, which costs an extra listing but never misses a real change.

**Cost:** on Linux, inotify adds a watch for every subfolder, including ignored ones such as `node_modules`. macOS and Windows watch the folder tree natively.

## 11. Restore the last folder, not every window

**Date:** 2026-12-28. **Status:** accepted

Each recent folder remembers its tabs in `localStorage`, and at launch the main window reopens the most recent folder or file. Reopening a folder later also brings its tabs back.

| Option | Why not |
|---|---|
| Reopen every window that was open at quit | Telling "the user closed this window" apart from "the app is quitting" depends on the order the system closes windows, which differs between macOS and Windows |

**Cost:** after quitting with several windows open, only the most recently opened one comes back.
