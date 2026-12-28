import { useCallback, useEffect, useReducer, useRef } from "react";
import { isMarkdownPath } from "../../markdown";
import { pickFolder, pickMarkdownFile } from "../../platform/dialogs";
import { onFileChanged, onTreeChanged, openFile, openFolder, readFile, readFolder } from "../../platform/files";
import { onFileDropped, setWindowTitle } from "../../platform/window";
import { isInside } from "../document/links";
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

  /** Opens a file of the open folder in a tab. Returns its canonical path, or null. */
  const openTab = useCallback(
    async (path: string, how: OpenHow, options: { keepActive?: boolean; anchor?: string | null } = {}) => {
      const { showTabs, previewTabs } = settingsRef.current;
      const mode: OpenMode = !showTabs ? "replace" : how === "preview" && previewTabs ? "preview" : "pinned";
      try {
        const doc = await readFile(path);
        dispatch({
          type: "tabOpened",
          doc,
          mode,
          keepActive: (options.keepActive ?? false) && mode !== "replace",
          anchor: options.anchor ?? null,
        });
        return doc.path;
      } catch (e) {
        dispatch({ type: "failed", error: String(e) });
        return null;
      }
    },
    [],
  );

  const openFolderPath = useCallback(
    async (path: string) => {
      try {
        const workspace = await openFolder(path);
        dispatch({ type: "folderOpened", workspace });
        const start = findStartFile(workspace.tree);
        if (start) await openTab(start, "preview");
      } catch (e) {
        dispatch({ type: "failed", error: String(e) });
      }
    },
    [openTab],
  );

  /**
   * A file the user chose. Inside the open folder it opens in a tab; anywhere
   * else it replaces the folder, since a window has one workspace.
   */
  const openFilePath = useCallback(
    async (path: string) => {
      const root = stateRef.current.workspace?.root;
      if (root && isInside(path, root)) {
        await openTab(path, "pinned");
        return;
      }
      try {
        dispatch({ type: "fileOpened", doc: await openFile(path) });
      } catch (e) {
        dispatch({ type: "failed", error: String(e) });
      }
    },
    [openTab],
  );

  const pickFile = useCallback(async () => {
    const selected = await pickMarkdownFile();
    if (selected) await openFilePath(selected);
  }, [openFilePath]);

  const pickWorkspace = useCallback(async () => {
    const selected = await pickFolder();
    if (selected) await openFolderPath(selected);
  }, [openFolderPath]);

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

  useEffect(
    () => onFileDropped((path) => void (isMarkdownPath(path) ? openFilePath(path) : openFolderPath(path))),
    [openFilePath, openFolderPath],
  );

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

  return { state, pickFile, pickWorkspace, openTab, followLink, activate, pin, close };
}
