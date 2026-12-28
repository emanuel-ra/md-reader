import { useEffect, useRef } from "react";
import type { Settings } from "./useSettings";

interface Props {
  settings: Settings;
  onChange: (changes: Partial<Settings>) => void;
}

export default function ViewMenu({ settings, onChange }: Props) {
  const menuRef = useRef<HTMLDetailsElement>(null);

  // Close on a click outside the menu or on Escape.
  useEffect(() => {
    const close = (e: Event) => {
      const menu = menuRef.current;
      if (!menu?.open) return;
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !menu.contains(e.target as Node)) menu.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  return (
    <details className="menu" ref={menuRef}>
      <summary>View</summary>
      <div className="menu-panel">
        <label>
          <input
            type="checkbox"
            checked={settings.showSidebar}
            onChange={(e) => onChange({ showSidebar: e.target.checked })}
          />
          Sidebar <kbd>Ctrl/Cmd + B</kbd>
        </label>
        <label>
          <input type="checkbox" checked={settings.showTabs} onChange={(e) => onChange({ showTabs: e.target.checked })} />
          Tabs
        </label>
        <label>
          <input
            type="checkbox"
            checked={settings.previewTabs}
            disabled={!settings.showTabs}
            onChange={(e) => onChange({ previewTabs: e.target.checked })}
          />
          Preview tabs
        </label>
      </div>
    </details>
  );
}
