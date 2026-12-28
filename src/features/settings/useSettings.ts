import { useCallback, useEffect, useState } from "react";

export interface Settings {
  showSidebar: boolean;
  showTabs: boolean;
  /** A single click opens a temporary tab, which the next one replaces. */
  previewTabs: boolean;
  /** The list of headings beside the document. */
  showOutline: boolean;
  /** The main window reopens the most recent folder or file at launch. */
  reopenLast: boolean;
}

const STORAGE_KEY = "md-reader:settings";
const DEFAULTS: Settings = { showSidebar: true, showTabs: true, previewTabs: true, showOutline: true, reopenLast: true };

// Settings are a convenience: if storage is unavailable, the defaults apply.
function load(): Settings {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    const settings = { ...DEFAULTS };
    if (saved && typeof saved === "object") {
      for (const key of Object.keys(DEFAULTS) as (keyof Settings)[]) {
        const value = (saved as Record<string, unknown>)[key];
        if (typeof value === "boolean") settings[key] = value;
      }
    }
    return settings;
  } catch {
    return DEFAULTS;
  }
}

export function useSettings() {
  const [settings, setSettings] = useState(load);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Not saved; the setting still applies until the window closes.
    }
  }, [settings]);

  const updateSettings = useCallback((changes: Partial<Settings>) => {
    setSettings((current) => ({ ...current, ...changes }));
  }, []);

  return [settings, updateSettings] as const;
}
