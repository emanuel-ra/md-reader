import { useEffect, useState } from "react";
import type { TreeNode, Workspace } from "../../platform/files";
import { foldersLeadingTo } from "./tabs";
import type { OpenHow } from "./useWorkspace";

interface Props {
  workspace: Workspace;
  activePath: string | null;
  onOpen: (path: string, how: OpenHow) => void;
}

/** Remount it with a `key` per workspace, so folders start collapsed. */
export default function Sidebar({ workspace, activePath, onOpen }: Props) {
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());

  // Reveal the active file, for example after following a link.
  useEffect(() => {
    if (!activePath) return;
    const folders = foldersLeadingTo(workspace.tree, activePath);
    setExpanded((current) => (folders.every((f) => current.has(f)) ? current : new Set([...current, ...folders])));
  }, [workspace, activePath]);

  const toggle = (path: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (!next.delete(path)) next.add(path);
      return next;
    });

  const renderNodes = (nodes: TreeNode[], depth: number) => (
    <ul>
      {nodes.map((node) => {
        const indent = { paddingLeft: `${0.5 + depth * 0.9}rem` };
        if (node.children) {
          const isOpen = expanded.has(node.path);
          return (
            <li key={node.path}>
              <button className="tree-item" style={indent} aria-expanded={isOpen} onClick={() => toggle(node.path)}>
                <span className="tree-chevron" aria-hidden>
                  {isOpen ? "▾" : "▸"}
                </span>
                {node.name}
              </button>
              {isOpen && renderNodes(node.children, depth + 1)}
            </li>
          );
        }
        return (
          <li key={node.path}>
            <button
              className="tree-item tree-file"
              style={indent}
              aria-current={node.path === activePath ? "page" : undefined}
              title={node.path}
              onClick={() => onOpen(node.path, "preview")}
              onDoubleClick={() => onOpen(node.path, "pinned")}
            >
              {node.name}
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <nav className="sidebar" aria-label="Files">
      <p className="sidebar-title" title={workspace.root}>
        {workspace.name}
      </p>
      {workspace.tree.length === 0 && <p className="sidebar-note">No Markdown files in this folder.</p>}
      {renderNodes(workspace.tree, 0)}
      {workspace.truncated && <p className="sidebar-note">This folder has too many files. Only the first 5,000 are shown.</p>}
    </nav>
  );
}
