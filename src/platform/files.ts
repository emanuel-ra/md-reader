import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { imageType } from "../markdown";

export interface MarkdownDocument {
  path: string;
  name: string;
  content: string;
}

/** A folder has `children`; a file does not. */
export interface TreeNode {
  name: string;
  path: string;
  children?: TreeNode[];
}

export interface Workspace {
  root: string;
  name: string;
  /** Only Markdown files, and the folders that contain them. */
  tree: TreeNode[];
  /** True when the folder has too many files and the listing stopped early. */
  truncated: boolean;
}

/** Reads the file, makes it the only one this window can read, and watches it. */
export function openFile(path: string): Promise<MarkdownDocument> {
  return invoke<MarkdownDocument>("open_file", { path });
}

/** Reads the open file, or a file inside the open folder, without changing what is watched. */
export function readFile(path: string): Promise<MarkdownDocument> {
  return invoke<MarkdownDocument>("read_file", { path });
}

/** Lists the folder, makes it this window's workspace, and watches it. */
export function openFolder(path: string): Promise<Workspace> {
  return invoke<Workspace>("open_folder", { path });
}

/** Lists the open folder again, without changing what is watched. */
export function readFolder(): Promise<Workspace> {
  return invoke<Workspace>("read_folder");
}

/** Reads an image inside the open folder, or next to the open file. */
export async function readImage(path: string): Promise<Blob> {
  const bytes = await invoke<ArrayBuffer>("read_image", { path });
  return new Blob([bytes], { type: imageType(path) });
}

/** Finds an image by file name, preferring one in the folder `near`. */
export function findImage(name: string, near: string): Promise<string | null> {
  return invoke<string | null>("find_image", { name, near });
}

export interface LineMatch {
  /** 1-based. */
  line: number;
  before: string;
  matched: string;
  after: string;
}

export interface SearchResults {
  files: { path: string; name: string; matches: LineMatch[] }[];
  /** True when there were too many matches and the list stopped early. */
  truncated: boolean;
}

/** Searches the text of the open folder's Markdown files. */
export function searchFolder(query: string, caseSensitive: boolean): Promise<SearchResults> {
  return invoke<SearchResults>("search_folder", { query, caseSensitive });
}

export interface Backlink {
  path: string;
  name: string;
  /** 1-based line of the link. */
  line: number;
  text: string;
}

/** Lists the notes in the open folder that link to `path`. */
export function findBacklinks(path: string): Promise<Backlink[]> {
  return invoke<Backlink[]>("backlinks", { path });
}

/** Calls `handler` with the path of each Markdown file that changes. Returns the cleanup. */
export function onFileChanged(handler: (path: string) => void): () => void {
  return listenToThisWindow<string>("file-changed", handler);
}

/** Calls `handler` when files or folders in the workspace are added, removed or renamed. */
export function onTreeChanged(handler: () => void): () => void {
  return listenToThisWindow<null>("tree-changed", () => handler());
}

// Rust sends each event only to the window that owns the file or folder.
function listenToThisWindow<T>(event: string, handler: (payload: T) => void): () => void {
  const subscription = getCurrentWebviewWindow().listen<T>(event, ({ payload }) => handler(payload));
  return () => void subscription.then((unlisten) => unlisten());
}
