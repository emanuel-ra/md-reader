# Architecture

MD Reader is a desktop app with two halves in one process tree: a React UI running in the system webview, and a Rust core that touches the file system. They talk through Tauri commands (UI to Rust) and events (Rust to UI). There is no server.

```
React + TypeScript                     Rust (Tauri 2)
------------------                     --------------
App.tsx          layout, shortcuts, scroll
features/
  workspace/     tabs reducer, useWorkspace,
                 Sidebar, TabBar, OpenMenu
  document/      MarkdownView, links, plugins,
                 frontmatter, LocalImage
  navigation/    QuickOpen, SearchPanel,
                 Outline, Backlinks
  recent/        recent list and saved tabs
  settings/      useSettings, ViewMenu
ui/              Menu
      |
src/platform/    Tauri adapter  --->   commands:
                                         files    open_file, read_file
                                         folders  open_folder, read_folder
                                         images   read_image, find_image
                                         search   search_folder, backlinks
                                         windows  open_window, take_startup_path
                                <---   events: file-changed, tree-changed
                                       (sent only to the owning window)
                                       per window: scope + watcher
```

## Layers

| Layer | Files | Responsibility |
|---|---|---|
| UI | `App.tsx`, components in `src/features/`, `styles.css` | What the user sees |
| State | `features/workspace/tabs.ts` (pure reducer), `useWorkspace.ts`, `features/settings/useSettings.ts`, `features/recent/recent.ts` | Workspace, tabs, errors, reload timing, settings, recent list |
| Platform | `src/platform/` | The only code that imports `@tauri-apps/*` |
| Core | `src-tauri/src/` | `commands.rs`: per-window scope and commands. `document.rs`: read and validate a file. `tree.rs`: list a workspace and find files by name. `watcher.rs`: watch and emit events. `search.rs`: search file text. `backlinks.rs`: find notes that link to a note |

Dependencies point down: the UI uses the state hook, the hook uses the platform layer, and the platform layer calls Rust. `MarkdownView` also uses the platform layer directly, to open external links.

## Opening a file

1. The path comes from the file dialog or from a file dropped onto the window.
2. `openFile(path)` invokes the `open_file` command.
3. Rust canonicalizes the path, checks the extension, reads the file, and replaces the window's scope and watcher.
4. The UI receives `{ path, name, content }` and renders it.

## Reloading on save

1. The watcher sees a change in the parent folder that matches the file name.
2. Rust emits `file-changed` with the document path.
3. `useWorkspace` waits 150 ms per path, so the several events of one save become one reload.
4. `readFile(path)` invokes `read_file`, which reads without touching the watcher.

If a reload fails, the last content stays on screen and the error is shown above it.

## Opening a folder

1. `openFolder(path)` invokes `open_folder`, which canonicalizes the folder and starts a recursive watcher.
2. On a background thread, `tree.rs` lists the Markdown files. It follows `.gitignore`, skips hidden folders and `node_modules`, and stops at 5000 files.
3. Changes to Markdown files emit `file-changed`. Additions, removals and renames emit `tree-changed`, and the UI calls `readFolder()` to list the folder again.

## Tabs and links

- A single click in the sidebar opens a *preview* tab, which the next preview replaces. A double-click, on the file or on its tab, keeps it.
- Following a link keeps the tab it came from and opens the target as a preview. `Ctrl/Cmd + click` opens a normal tab instead.
- `resolveLink` resolves links relative to the document, or from the workspace root for `/path`. Rust's `read_file` makes the final decision on scope.
- A link's `#heading` is stored as a `jump` in the reducer. `App` scrolls to it after the tab is shown, which overrides the tab's saved scroll position.
- With tabs switched off, opening a file replaces the only tab.

## Windows and sessions

- `open_window` builds a new window from the config in `tauri.conf.json`. A path passed to it is stored in Rust until the new window calls `take_startup_path`.
- A file chosen while a folder is open opens in a tab if it's inside the folder, and in a new window if it isn't.
- `features/recent/recent.ts` keeps up to 10 recent entries in `localStorage`. Each folder entry stores its tabs. `useWorkspace` reads them before opening the folder, because opening it saves the new, empty tab list over them.
- At launch, only the `main` window reopens the most recent entry, quietly: one that no longer exists is removed without an error.

## Navigation

- Quick open matches the folder's file list in the UI (`navigation/fuzzy.ts`). File names rank above folders, and consecutive letters and word starts rank higher.
- Search and backlinks run in Rust (`search.rs`, `backlinks.rs`), which read the files on a background thread. Search stops at 1000 matches and 50 per file, and skips files over 5 MB.
- To jump to a line, `rehypeSourceLines` marks each rendered block with the file line it starts on. `scrollToLine` scrolls to the closest block at or before the line and highlights it.
- Backlinks resolve links with the same rules as the UI (decision 13), so a link that opens a note also counts as a backlink to it. They are fetched again a second after any file in the folder changes.

## Security model

Opened files are untrusted.

- Embedded HTML is shown as text, never rendered.
- The content security policy only allows scripts from the app itself.
- Links never navigate the app window. `http`, `https` and `mailto` links open outside the app, and other schemes are ignored.
- The Rust commands only read files with a Markdown extension, except `read_image`.
- `read_file` only reads the window's open file or files inside its open folder, after resolving `..` and symbolic links (decision 9). Search and backlinks only read inside the open folder.
- `read_image` only reads image extensions, up to 25 MB, inside the open folder or under the open file's folder (decision 12). The UI shows them as `blob:` URLs. Tauri's asset protocol stays off.
- The remark and rehype plugins only set element names, classes and `data-*` attributes, so they add no way to inject HTML.
- Frontmatter is parsed with `yaml`, which never runs code and limits aliases.
- Every window has the permissions listed in `src-tauri/capabilities/default.json`, and no others.

`https` images do load, so opening a document can contact the servers that host its images.

## How it should grow

Make each change when its trigger appears, not before.

| Trigger | Change |
|---|---|
| Several screens share state | Add a small store, such as Zustand |
| Editing files | Add document states to the tabs reducer, including changes on disk while there are unsaved edits |
| Frontend logic keeps growing (links, reducer, plugins) | Add Vitest and move the checks that were run by hand into tests |
