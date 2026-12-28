import { useEffect, useRef } from "react";
import { basename, dirname } from "../document/links";
import type { Tab } from "./tabs";

interface Props {
  tabs: Tab[];
  activePath: string | null;
  onActivate: (path: string) => void;
  onPin: (path: string) => void;
  onClose: (path: string) => void;
}

export default function TabBar({ tabs, activePath, onActivate, onPin, onClose }: Props) {
  const activeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activePath]);

  // Tabs with the same name also show their folder.
  const nameCounts = new Map<string, number>();
  for (const tab of tabs) nameCounts.set(tab.name, (nameCounts.get(tab.name) ?? 0) + 1);

  return (
    <div className="tabbar">
      {tabs.map((tab) => {
        const isActive = tab.path === activePath;
        const folder = (nameCounts.get(tab.name) ?? 0) > 1 ? basename(dirname(tab.path)) : null;
        return (
          <div
            key={tab.path}
            ref={isActive ? activeRef : undefined}
            className={`tab${isActive ? " tab-active" : ""}${tab.preview ? " tab-preview" : ""}`}
            title={tab.path}
            onAuxClick={(e) => {
              if (e.button === 1) onClose(tab.path);
            }}
          >
            <button
              className="tab-label"
              aria-current={isActive ? "page" : undefined}
              onClick={() => onActivate(tab.path)}
              onDoubleClick={() => onPin(tab.path)}
            >
              {tab.name}
              {folder && <span className="tab-folder">{folder}</span>}
            </button>
            <button className="tab-close" aria-label={`Close ${tab.name}`} onClick={() => onClose(tab.path)}>
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
}
