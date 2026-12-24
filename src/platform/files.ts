import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export interface MarkdownDocument {
  path: string;
  name: string;
  content: string;
}

/** Reads the file and starts watching it for changes. */
export function openFile(path: string): Promise<MarkdownDocument> {
  return invoke<MarkdownDocument>("open_file", { path });
}

/** Reads the file without changing what is being watched. */
export function readFile(path: string): Promise<MarkdownDocument> {
  return invoke<MarkdownDocument>("read_file", { path });
}

/** Calls `handler` with the path of the watched file on every change. Returns the cleanup. */
export function onFileChanged(handler: (path: string) => void): () => void {
  const subscription = listen<string>("file-changed", ({ payload }) => handler(payload));
  return () => void subscription.then((unlisten) => unlisten());
}
