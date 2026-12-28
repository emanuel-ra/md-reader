import { useSyncExternalStore } from "react";

/**
 * Recently opened folders and files, newest first. Folders also remember
 * their tabs, so reopening one brings them back.
 *
 * Stored in localStorage, which all windows share. This is a convenience: if
 * storage is unavailable, the list is simply empty.
 */
export interface RecentEntry {
  kind: "folder" | "file";
  /** Canonical, as returned by Rust. */
  path: string;
  name: string;
  tabs?: SavedTab[];
  activePath?: string | null;
}

export interface SavedTab {
  path: string;
  preview: boolean;
}

const STORAGE_KEY = "md-reader:recent";
const CHANGED = "md-reader:recent-changed";
const MAX_ENTRIES = 10;

let cachedRaw: string | null = null;
let cachedList: RecentEntry[] = [];

export function loadRecent(): RecentEntry[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return [];
  }
  if (raw === cachedRaw) return cachedList;
  cachedRaw = raw;
  cachedList = parse(raw);
  return cachedList;
}

function parse(raw: string | null): RecentEntry[] {
  try {
    const value: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter(
      (e): e is RecentEntry =>
        e !== null &&
        typeof e === "object" &&
        (e.kind === "folder" || e.kind === "file") &&
        typeof e.path === "string" &&
        typeof e.name === "string" &&
        (e.tabs === undefined ||
          (Array.isArray(e.tabs) &&
            e.tabs.every((t: unknown) => t !== null && typeof t === "object" && typeof (t as SavedTab).path === "string"))),
    );
  } catch {
    return [];
  }
}

function save(list: RecentEntry[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_ENTRIES)));
  } catch {
    return;
  }
  // The `storage` event only reaches other windows, so tell this one too.
  window.dispatchEvent(new Event(CHANGED));
}

export function findRecent(path: string): RecentEntry | undefined {
  return loadRecent().find((e) => e.path === path);
}

/** Moves the entry to the top, keeping any tabs it remembered. */
export function rememberOpened(kind: RecentEntry["kind"], path: string, name: string): void {
  const list = loadRecent();
  const existing = list.find((e) => e.path === path);
  save([{ ...existing, kind, path, name }, ...list.filter((e) => e.path !== path)]);
}

/** Updates the tabs of a folder in the list, without moving it. */
export function rememberTabs(root: string, tabs: SavedTab[], activePath: string | null): void {
  const list = loadRecent();
  if (!list.some((e) => e.path === root)) return;
  save(list.map((e) => (e.path === root ? { ...e, tabs, activePath } : e)));
}

export function forgetRecent(path: string): void {
  save(loadRecent().filter((e) => e.path !== path));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

/** The recent list, updated when any window changes it. */
export function useRecent(): RecentEntry[] {
  return useSyncExternalStore(subscribe, loadRecent);
}
