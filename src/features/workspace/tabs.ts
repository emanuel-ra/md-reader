import type { MarkdownDocument, TreeNode, Workspace } from "../../platform/files";

export interface Tab {
  path: string;
  name: string;
  content: string;
  /** Replaced by the next file opened as a preview. Shown in italics. */
  preview: boolean;
  /** Set when a reload fails. The last content stays on screen. */
  error: string | null;
}

export interface WorkspaceState {
  /** Null when a single file is open, or nothing is. */
  workspace: Workspace | null;
  tabs: Tab[];
  activePath: string | null;
  /** A heading or line to scroll to once `path` is shown. `id` changes on every jump. */
  jump: Jump | null;
  error: string | null;
}

export interface Jump {
  path: string;
  anchor: string | null;
  /** 1-based line in the file, from search results and backlinks. */
  line: number | null;
  id: number;
}

export const initialState: WorkspaceState = {
  workspace: null,
  tabs: [],
  activePath: null,
  jump: null,
  error: null,
};

/**
 * - `preview` replaces the current preview tab.
 * - `pinned` adds a tab that stays.
 * - `replace` keeps only this tab, for when tabs are switched off.
 */
export type OpenMode = "preview" | "pinned" | "replace";

export type Action =
  | { type: "folderOpened"; workspace: Workspace }
  | { type: "treeUpdated"; workspace: Workspace }
  | { type: "fileOpened"; doc: MarkdownDocument }
  | {
      type: "tabOpened";
      doc: MarkdownDocument;
      mode: OpenMode;
      /** Keep the tab the user came from, such as when following a link. */
      keepActive: boolean;
      anchor: string | null;
      line: number | null;
    }
  | { type: "tabReloaded"; doc: MarkdownDocument }
  | { type: "tabFailed"; path: string; error: string }
  | { type: "tabActivated"; path: string }
  | { type: "tabPinned"; path: string }
  | { type: "tabClosed"; path: string }
  | { type: "otherTabsClosed" }
  | { type: "failed"; error: string };

export function reducer(state: WorkspaceState, action: Action): WorkspaceState {
  switch (action.type) {
    case "folderOpened":
      return { ...initialState, workspace: action.workspace };
    case "treeUpdated":
      return state.workspace ? { ...state, workspace: action.workspace } : state;
    case "fileOpened":
      return { ...initialState, tabs: [toTab(action.doc, false)], activePath: action.doc.path };
    case "tabOpened":
      return openTab(state, action);
    case "tabReloaded":
      return updateTab(state, action.doc.path, { content: action.doc.content, error: null });
    case "tabFailed":
      return updateTab(state, action.path, { error: action.error });
    case "tabActivated":
      return state.tabs.some((t) => t.path === action.path) ? { ...state, activePath: action.path } : state;
    case "tabPinned":
      return updateTab(state, action.path, { preview: false });
    case "tabClosed":
      return closeTab(state, action.path);
    case "otherTabsClosed":
      return { ...state, tabs: state.tabs.filter((t) => t.path === state.activePath).map((t) => ({ ...t, preview: false })) };
    case "failed":
      return { ...state, error: action.error };
  }
}

function toTab(doc: MarkdownDocument, preview: boolean): Tab {
  return { path: doc.path, name: doc.name, content: doc.content, preview, error: null };
}

function updateTab(state: WorkspaceState, path: string, changes: Partial<Tab>): WorkspaceState {
  return { ...state, tabs: state.tabs.map((t) => (t.path === path ? { ...t, ...changes } : t)) };
}

function openTab(state: WorkspaceState, action: Extract<Action, { type: "tabOpened" }>): WorkspaceState {
  const { doc, mode, keepActive, anchor, line } = action;
  // Pin the source first, so the new preview does not replace it.
  let tabs = keepActive ? state.tabs.map((t) => (t.path === state.activePath ? { ...t, preview: false } : t)) : state.tabs;
  const existing = tabs.findIndex((t) => t.path === doc.path);

  if (mode === "replace") {
    tabs = [toTab(doc, false)];
  } else if (existing >= 0) {
    // Opening a preview again leaves it a preview; opening it pinned pins it.
    tabs = tabs.map((t, i) =>
      i === existing ? { ...t, content: doc.content, error: null, preview: t.preview && mode === "preview" } : t,
    );
  } else {
    const previewAt = mode === "preview" ? tabs.findIndex((t) => t.preview) : -1;
    const tab = toTab(doc, mode === "preview");
    if (previewAt >= 0) {
      tabs = tabs.map((t, i) => (i === previewAt ? tab : t));
    } else {
      // Next to the active tab, or at the end.
      const at = tabs.findIndex((t) => t.path === state.activePath) + 1 || tabs.length;
      tabs = [...tabs.slice(0, at), tab, ...tabs.slice(at)];
    }
  }

  const jump = anchor || line ? { path: doc.path, anchor, line, id: (state.jump?.id ?? 0) + 1 } : state.jump;
  return { ...state, tabs, activePath: doc.path, jump, error: null };
}

/** Activates the tab to the right of the closed one, or else the one to its left. */
function closeTab(state: WorkspaceState, path: string): WorkspaceState {
  const index = state.tabs.findIndex((t) => t.path === path);
  if (index < 0) return state;
  const tabs = state.tabs.filter((_, i) => i !== index);
  const activePath =
    state.activePath === path ? (tabs[index] ?? tabs[index - 1])?.path ?? null : state.activePath;
  return { ...state, tabs, activePath };
}

/** A README or index at the top of the folder, opened when the folder opens. */
export function findStartFile(tree: TreeNode[]): string | null {
  const names = ["readme.md", "index.md"];
  for (const name of names) {
    const node = tree.find((n) => !n.children && n.name.toLowerCase() === name);
    if (node) return node.path;
  }
  return null;
}

/** The folders that lead to `path`, outermost first, or [] if it is not in the tree. */
export function foldersLeadingTo(tree: TreeNode[], path: string): string[] {
  for (const node of tree) {
    if (node.path === path) return [];
    if (node.children) {
      const inner = foldersLeadingTo(node.children, path);
      if (inner.length > 0 || node.children.some((c) => c.path === path)) return [node.path, ...inner];
    }
  }
  return [];
}
