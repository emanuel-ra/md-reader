# Architecture

MD Reader is a desktop app with two halves in one process tree: a React UI running in the system webview, and a Rust core that touches the file system. They talk through Tauri commands (UI to Rust) and events (Rust to UI). There is no server.

```
React + TypeScript                     Rust (Tauri 2)
------------------                     --------------
App.tsx          layout, shortcut
useDocument.ts   document state
MarkdownView.tsx rendering
      |
src/platform/    Tauri adapter  --->   commands: open_file, read_file
                                <---   event: file-changed
                                       watcher on the parent folder
```

## Layers

| Layer | Files | Responsibility |
|---|---|---|
| UI | `App.tsx`, `MarkdownView.tsx`, `styles.css` | What the user sees |
| State | `useDocument.ts` | Current document, errors, reload timing |
| Platform | `src/platform/` | The only code that imports `@tauri-apps/*` |
| Core | `src-tauri/src/lib.rs` | Read and validate files, watch for changes |

Dependencies point down: the UI uses the state hook, the hook uses the platform layer, and the platform layer calls Rust. `MarkdownView` also uses the platform layer directly, to open external links.

## Opening a file

1. The path comes from the file dialog or from a file dropped onto the window.
2. `openFile(path)` invokes the `open_file` command.
3. Rust checks the extension, reads the file and replaces the active watcher.
4. The UI receives `{ path, name, content }` and renders it.

## Reloading on save

1. The watcher sees a change in the parent folder that matches the file name.
2. Rust emits `file-changed` with the document path.
3. `useDocument` waits 150 ms, so the several events of one save become one reload.
4. `readFile(path)` invokes `read_file`, which reads without touching the watcher.

If a reload fails, the last content stays on screen and the error is shown above it.

## Security model

Opened files are untrusted.

- Embedded HTML is shown as text, never rendered.
- The content security policy only allows scripts from the app itself.
- Links never navigate the app window. `http`, `https` and `mailto` links open outside the app, and other schemes are ignored.
- The Rust commands only read files with a Markdown extension.
- The window only has the permissions listed in `src-tauri/capabilities/default.json`.

`https` images do load, so opening a document can contact the servers that host its images.

## How it should grow

Make each change when its trigger appears, not before.

| Trigger | Change |
|---|---|
| A second feature, such as the table of contents | Group code in `src/features/<name>/` |
| `lib.rs` passes about 200 lines | Split it into `commands.rs`, `document.rs`, `watcher.rs` and `error.rs` |
| Several screens share state | Add a small store, such as Zustand |
| Editing files | Model document states explicitly with `useReducer`, including changes on disk while there are unsaved edits |
