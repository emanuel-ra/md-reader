import { getCurrentWebview } from "@tauri-apps/api/webview";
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
