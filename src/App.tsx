import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import MarkdownView from "./features/document/MarkdownView";
import { buildWikiIndex, scrollToAnchor } from "./features/document/links";
import RecentList from "./features/recent/RecentList";
import ViewMenu from "./features/settings/ViewMenu";
import { useSettings } from "./features/settings/useSettings";
import OpenMenu from "./features/workspace/OpenMenu";
import Sidebar from "./features/workspace/Sidebar";
import TabBar from "./features/workspace/TabBar";
import { useWorkspace } from "./features/workspace/useWorkspace";
import type { TreeNode } from "./platform/files";

function filePaths(nodes: TreeNode[]): string[] {
  return nodes.flatMap((node) => (node.children ? filePaths(node.children) : [node.path]));
}

export default function App() {
  const [settings, updateSettings] = useSettings();
  const { state, pickFile, pickWorkspace, newWindow, openRecent, openTab, followLink, activate, pin, close } =
    useWorkspace(settings);
  const { workspace, tabs, activePath, jump, error } = state;
  const active = tabs.find((t) => t.path === activePath) ?? null;
  const wikiIndex = useMemo(() => buildWikiIndex(workspace ? filePaths(workspace.tree) : []), [workspace]);

  // Each tab keeps its scroll position.
  const contentRef = useRef<HTMLDivElement>(null);
  const scrollPositions = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = (activePath && scrollPositions.current.get(activePath)) || 0;
  }, [activePath]);
  // Runs after the effect above, so a link's heading wins over the saved position.
  useLayoutEffect(() => {
    if (jump && jump.path === activePath) scrollToAnchor(jump.anchor);
    // Only on a new jump, not whenever the active tab changes.
  }, [jump]);
  useEffect(() => {
    const open = new Set(tabs.map((t) => t.path));
    for (const path of scrollPositions.current.keys()) if (!open.has(path)) scrollPositions.current.delete(path);
  }, [tabs]);

  const tabsRef = useRef({ tabs, activePath, settings });
  useEffect(() => {
    tabsRef.current = { tabs, activePath, settings };
  });

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const current = tabsRef.current;
      if (e.ctrlKey && e.key === "Tab") {
        if (current.tabs.length < 2) return;
        e.preventDefault();
        const index = current.tabs.findIndex((t) => t.path === current.activePath);
        const next = (index + (e.shiftKey ? -1 : 1) + current.tabs.length) % current.tabs.length;
        activate(current.tabs[next].path);
        return;
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === "o") {
        e.preventDefault();
        void (e.shiftKey ? pickWorkspace() : pickFile());
      } else if (key === "n" && e.shiftKey) {
        e.preventDefault();
        void newWindow();
      } else if (key === "b") {
        e.preventDefault();
        updateSettings({ showSidebar: !current.settings.showSidebar });
      } else if (key === "w" && current.activePath) {
        e.preventDefault();
        close(current.activePath);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activate, close, newWindow, pickFile, pickWorkspace, updateSettings]);

  const nothingOpen = !workspace && !active;
  if (nothingOpen) {
    return (
      <main className="welcome">
        <h1>Open Markdown files</h1>
        <p>
          Drag a file or a folder onto this window, or choose one: Ctrl/Cmd + O for a file, Ctrl/Cmd + Shift + O for a
          folder.
        </p>
        <div className="welcome-actions">
          <button onClick={() => void pickFile()}>Choose file</button>
          <button onClick={() => void pickWorkspace()}>Open folder</button>
        </div>
        <section className="welcome-recent" aria-label="Recent">
          <RecentList onOpen={(entry, inNewWindow) => void openRecent(entry, inNewWindow)} removable />
        </section>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </main>
    );
  }

  const showSidebar = workspace !== null && settings.showSidebar;
  const showTabs = workspace !== null && settings.showTabs && tabs.length > 0;

  return (
    <div className="app">
      <header className="toolbar">
        {workspace && (
          <button
            aria-pressed={settings.showSidebar}
            title="Sidebar (Ctrl/Cmd + B)"
            onClick={() => updateSettings({ showSidebar: !settings.showSidebar })}
          >
            Files
          </button>
        )}
        <span className="toolbar-title" title={workspace?.root ?? active?.path}>
          {workspace?.name ?? active?.name}
        </span>
        <OpenMenu
          onPickFile={() => void pickFile()}
          onPickFolder={() => void pickWorkspace()}
          onNewWindow={() => void newWindow()}
          onOpenRecent={(entry, inNewWindow) => void openRecent(entry, inNewWindow)}
        />
        <ViewMenu settings={settings} onChange={updateSettings} />
      </header>

      <div className="workspace">
        {showSidebar && <Sidebar key={workspace.root} workspace={workspace} activePath={activePath} onOpen={openTab} />}
        <div className="main">
          {showTabs && <TabBar tabs={tabs} activePath={activePath} onActivate={activate} onPin={pin} onClose={close} />}
          {(error ?? active?.error) && (
            <p className="error" role="alert">
              {error ?? active?.error}
            </p>
          )}
          <div
            className="content"
            ref={contentRef}
            onScroll={(e) => {
              if (activePath) scrollPositions.current.set(activePath, e.currentTarget.scrollTop);
            }}
          >
            {active ? (
              <MarkdownView
                content={active.content}
                path={active.path}
                root={workspace?.root ?? null}
                wikiIndex={wikiIndex}
                onOpenFile={followLink}
              />
            ) : (
              <p className="empty">
                {settings.showSidebar
                  ? "Choose a file from the sidebar."
                  : "Show the sidebar (Ctrl/Cmd + B) to choose a file."}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
