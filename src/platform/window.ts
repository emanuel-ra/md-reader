import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { openUrl } from "@tauri-apps/plugin-opener";

export function setWindowTitle(title: string): Promise<void> {
  return getCurrentWindow().setTitle(title);
}

/** Calls `handler` with the first file dropped onto the window. Returns the cleanup. */
export function onFileDropped(handler: (path: string) => void): () => void {
  const subscription = getCurrentWebview().onDragDropEvent(({ payload }) => {
    if (payload.type === "drop" && payload.paths[0]) handler(payload.paths[0]);
  });
  return () => void subscription.then((unlisten) => unlisten());
}

/** Opens the link in the default browser or mail app. */
export function openExternalUrl(url: string): Promise<void> {
  return openUrl(url);
}

/** Opens a new app window. With `path`, it opens that file or folder. */
export function openWindow(path?: string): Promise<void> {
  return invoke("open_window", { path: path ?? null });
}

/** The file or folder this window was opened for. Only the first call returns it. */
export function takeStartupPath(): Promise<string | null> {
  return invoke<string | null>("take_startup_path");
}

/** The window created at launch, as opposed to one opened with `openWindow`. */
export function isMainWindow(): boolean {
  return getCurrentWebviewWindow().label === "main";
}
