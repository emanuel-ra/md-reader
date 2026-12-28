import Menu from "../../ui/Menu";
import type { Settings } from "./useSettings";

interface Props {
  settings: Settings;
  onChange: (changes: Partial<Settings>) => void;
}

export default function ViewMenu({ settings, onChange }: Props) {
  return (
    <Menu label="View">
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
      <label>
        <input
          type="checkbox"
          checked={settings.showOutline}
          onChange={(e) => onChange({ showOutline: e.target.checked })}
        />
        Outline
      </label>
      <hr />
      <label>
        <input
          type="checkbox"
          checked={settings.reopenLast}
          onChange={(e) => onChange({ reopenLast: e.target.checked })}
        />
        Reopen the last folder at startup
      </label>
    </Menu>
  );
}
