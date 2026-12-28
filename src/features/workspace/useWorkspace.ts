import { useCallback, useEffect, useReducer, useRef } from "react";
import { isMarkdownPath } from "../../markdown";
import { pickFolder, pickMarkdownFile } from "../../platform/dialogs";
import { onFileChanged, onTreeChanged, openFile, openFolder, readFile, readFolder } from "../../platform/files";
import { isMainWindow, onFileDropped, openWindow, setWindowTitle, takeStartupPath } from "../../platform/window";
import { isInside } from "../document/links";
import {
  findRecent,
  forgetRecent,
  loadRecent,
  rememberOpened,
  rememberTabs,
  type RecentEntry,
  type SavedTab,
} from "../recent/recent";
import type { Settings } from "../settings/useSettings";
import { findStartFile, initialState, reducer, type OpenMode } from "./tabs";

// One save fires several events, and "save all" fires them for several files.
const RELOAD_DELAY_MS = 150;
const RELIST_DELAY_MS = 300;

/** `preview` from a single click, `pinned` from a double-click or Ctrl/Cmd + click. */
export type OpenHow = "preview" | "pinned";

export function useWorkspace(settings: Settings) {
  const [state, dispatch] = useReducer(reducer, initialState);
  // Event handlers registered once read the latest values through these.
  const stateRef = useRef(state);
  const settingsRef = useRef(settings);
  useEffect(() => {
    stateRef.current = state;
    settingsRef.current = settings;
  });

  const tabMode = (how: OpenHow): OpenMode => {
    const { showTabs, previewTabs } = settingsRef.current;
    return !showTabs ? "replace" : how === "preview" && previewTabs ? "preview" : "pinned";
  };

  /** Opens a file of the open folder in a tab. Shows any error. */
  const openTab = useCallback(
    async (
      path: string,
      how: OpenHow,
      options: { keepActive?: boolean; anchor?: string | null; line?: number | null } = {},
    ) => {
      const mode = tabMode(how);
      try {
        const doc = await readFile(path);
        dispatch({
          type: "tabOpened",
          doc,
          mode,
          keepActive: (options.keepActive ?? false) && mode !== "replace",
          anchor: options.anchor ?? null,
          line: options.line ?? null,
        });
      } catch (e) {
        dispatch({ type: "failed", error: String(e) });
      }
    },
    [],
  );

  /** Reopens the tabs the folder had last time. Returns false if none could be opened. */
  const restoreTabs = useCallback(async (saved: RecentEntry | undefined) => {
    const all: SavedTab[] = saved?.tabs ?? [];
    // With tabs switched off, only the file that was active comes back.
    const tabs = settingsRef.current.showTabs ? all : all.filter((t) => t.path === saved?.activePath);
    let restored = false;
    for (const tab of tabs) {
      try {
        const doc = await readFile(tab.path);
        dispatch({
          type: "tabOpened",
          doc,
          mode: tabMode(tab.preview ? "preview" : "pinned"),
          keepActive: false,
          anchor: null,
          line: null,
        });
        restored = true;
      } catch {
        // Deleted or moved since: skip it.
      }
    }
    if (restored && saved?.activePath) dispatch({ type: "tabActivated", path: saved.activePath });
    return restored;
  }, []);

  // Each returns an error message, or null. The caller decides how to show it.

  const loadFolder = useCallback(
    async (path: string): Promise<string | null> => {
      try {
        const workspace = await openFolder(path);
        // Read before the new, empty tab list is saved over it.
        const saved = findRecent(workspace.root);
        dispatch({ type: "folderOpened", workspace });
        rememberOpened("folder", workspace.root, workspace.name);
        if (!(await restoreTabs(saved))) {
          const start = findStartFile(workspace.tree);
          if (start) await openTab(start, "preview");
        }
        return null;
      } catch (e) {
        return String(e);
      }
    },
    [openTab, restoreTabs],
  );

  /**
   * Opens a file or folder in this window. A file inside the open folder opens
   * in a tab; a file outside it opens in a new window, since a window has one
   * workspace.
   */
  const openPath = useCallback(
    async (path: string, kind: RecentEntry["kind"] = isMarkdownPath(path) ? "file" : "folder"): Promise<string | null> => {
      if (kind === "folder") return loadFolder(path);
      const root = stateRef.current.workspace?.root;
      try {
        if (root && isInside(path, root)) {
          await openTab(path, "pinned");
        } else if (root) {
          await openWindow(path);
        } else {
          const doc = await openFile(path);
          dispatch({ type: "fileOpened", doc });
          rememberOpened("file", doc.path, doc.name);
        }
        return null;
      } catch (e) {
        return String(e);
      }
    },
    [loadFolder, openTab],
  );

  const openAndShowError = useCallback(
    async (path: string, kind?: RecentEntry["kind"]) => {
      const error = await openPath(path, kind);
      if (error) dispatch({ type: "failed", error });
    },
    [openPath],
  );

  const pickFile = useCallback(async () => {
    const selected = await pickMarkdownFile();
    if (selected) await openAndShowError(selected, "file");
  }, [openAndShowError]);

  const pickWorkspace = useCallback(async () => {
    const selected = await pickFolder();
    if (selected) await openAndShowError(selected, "folder");
  }, [openAndShowError]);

  const newWindow = useCallback(async () => {
    try {
      await openWindow();
    } catch (e) {
      dispatch({ type: "failed", error: String(e) });
    }
  }, []);

  /** An entry that can't be opened any more is removed from the list. */
  const openRecent = useCallback(
    async (entry: RecentEntry, inNewWindow: boolean) => {
      if (inNewWindow) {
        await openWindow(entry.path).catch((e) => dispatch({ type: "failed", error: String(e) }));
        return;
      }
      const error = await openPath(entry.path, entry.kind);
      if (error) {
        forgetRecent(entry.path);
        dispatch({ type: "failed", error: `${error} It was removed from the recent list.` });
      }
    },
    [openPath],
  );

  /** Follows a link to another local file. The tab with the link stays open. */
  const followLink = useCallback(
    async (path: string, anchor: string | null, newTab: boolean) => {
      if (!stateRef.current.workspace) {
        dispatch({ type: "failed", error: "Open the folder that contains this file to follow links to other files." });
        return;
      }
      await openTab(path, newTab ? "pinned" : "preview", { keepActive: true, anchor });
    },
    [openTab],
  );

  // At launch: open what this window was created for, or else, in the main
  // window, the most recent entry. The ref keeps React's development
  // double-run from doing it twice.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const startupPath = await takeStartupPath().catch(() => null);
      if (startupPath) {
        await openAndShowError(startupPath);
        return;
      }
      const last = loadRecent()[0];
      if (last && isMainWindow() && settingsRef.current.reopenLast) {
        // Quietly: a folder that is gone should not greet the user with an error.
        if (await openPath(last.path, last.kind)) forgetRecent(last.path);
      }
    })();
  }, [openAndShowError, openPath]);

  // Remember the folder's tabs, to restore them next time.
  const root = state.workspace?.root ?? null;
  const savedTabs = JSON.stringify(state.tabs.map((t): SavedTab => ({ path: t.path, preview: t.preview })));
  useEffect(() => {
    if (root) rememberTabs(root, JSON.parse(savedTabs) as SavedTab[], state.activePath);
  }, [root, savedTabs, state.activePath]);

  // Reload open tabs when their file changes on disk.
  useEffect(() => {
    let active = true;
    const timers = new Map<string, number>();
    const stopListening = onFileChanged((path) => {
      if (!stateRef.current.tabs.some((t) => t.path === path)) return;
      window.clearTimeout(timers.get(path));
      timers.set(
        path,
        window.setTimeout(async () => {
          timers.delete(path);
          try {
            const doc = await readFile(path);
            if (active) dispatch({ type: "tabReloaded", doc });
          } catch (e) {
            if (active) dispatch({ type: "tabFailed", path, error: String(e) });
          }
        }, RELOAD_DELAY_MS),
      );
    });
    return () => {
      active = false;
      timers.forEach((timer) => window.clearTimeout(timer));
      stopListening();
    };
  }, []);

  // List the folder again when files or folders are added, removed or renamed.
  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    const stopListening = onTreeChanged(() => {
      if (!stateRef.current.workspace) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        try {
          const workspace = await readFolder();
          if (active) dispatch({ type: "treeUpdated", workspace });
        } catch (e) {
          if (active) dispatch({ type: "failed", error: String(e) });
        }
      }, RELIST_DELAY_MS);
    });
    return () => {
      active = false;
      window.clearTimeout(timer);
      stopListening();
    };
  }, []);

  useEffect(() => onFileDropped((path) => void openAndShowError(path)), [openAndShowError]);

  // With tabs switched off, only the active file stays open.
  useEffect(() => {
    if (!settings.showTabs) dispatch({ type: "otherTabsClosed" });
  }, [settings.showTabs]);

  const activeName = state.tabs.find((t) => t.path === state.activePath)?.name;
  const workspaceName = state.workspace?.name;
  useEffect(() => {
    const title = [activeName, workspaceName, "MD Reader"].filter(Boolean).join(" - ");
    void setWindowTitle(title).catch(console.error);
  }, [activeName, workspaceName]);

  const activate = useCallback((path: string) => dispatch({ type: "tabActivated", path }), []);
  const pin = useCallback((path: string) => dispatch({ type: "tabPinned", path }), []);
  const close = useCallback((path: string) => dispatch({ type: "tabClosed", path }), []);

  return {
    state,
    pickFile,
    pickWorkspace,
    newWindow,
    openRecent,
    openTab,
    followLink,
    activate,
    pin,
    close,
  };
}
