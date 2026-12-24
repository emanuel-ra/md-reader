import { useCallback, useEffect, useState } from "react";
import { pickMarkdownFile } from "./platform/dialogs";
import { onFileChanged, openFile, readFile, type MarkdownDocument } from "./platform/files";
import { onFileDropped, setWindowTitle } from "./platform/window";

const RELOAD_DELAY_MS = 150;

export function useDocument() {
  const [doc, setDoc] = useState<MarkdownDocument | null>(null);
  const [error, setError] = useState<string | null>(null);
  const path = doc?.path;

  const openPath = useCallback(async (newPath: string) => {
    try {
      const opened = await openFile(newPath);
      setDoc(opened);
      setError(null);
      window.scrollTo(0, 0);
      await setWindowTitle(`${opened.name} - Lector MD`);
    } catch (e) {
      setError(String(e));
    }
  }, []);

  const pickFile = useCallback(async () => {
    const selected = await pickMarkdownFile();
    if (selected) await openPath(selected);
  }, [openPath]);

  // Reload on save. Wait briefly because a single save fires several events.
  useEffect(() => {
    if (!path) return;
    let active = true;
    let timer: number | undefined;
    const stopListening = onFileChanged((changedPath) => {
      if (changedPath !== path) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(async () => {
        try {
          const reloaded = await readFile(path);
          if (!active) return;
          setDoc(reloaded);
          setError(null);
        } catch (e) {
          if (active) setError(String(e));
        }
      }, RELOAD_DELAY_MS);
    });
    return () => {
      active = false;
      window.clearTimeout(timer);
      stopListening();
    };
  }, [path]);

  useEffect(() => onFileDropped((droppedPath) => void openPath(droppedPath)), [openPath]);

  return { doc, error, pickFile };
}
