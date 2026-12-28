import { useEffect, useState } from "react";
import { findBacklinks, onFileChanged, onTreeChanged, type Backlink } from "../../platform/files";

interface Props {
  path: string;
  onOpen: (path: string, line: number) => void;
}

/** Any change in the folder may add or remove a link, so look again after a pause. */
const REFRESH_DELAY_MS = 1000;

/** "Linked from": the notes that link to this one. Hidden when there are none. */
export default function Backlinks({ path, onOpen }: Props) {
  const [backlinks, setBacklinks] = useState<Backlink[]>([]);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    const load = () =>
      findBacklinks(path)
        .then((found) => active && setBacklinks(found))
        .catch(() => active && setBacklinks([]));
    const refreshSoon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(load, REFRESH_DELAY_MS);
    };
    setBacklinks([]);
    void load();
    const stopFiles = onFileChanged(refreshSoon);
    const stopTree = onTreeChanged(refreshSoon);
    return () => {
      active = false;
      window.clearTimeout(timer);
      stopFiles();
      stopTree();
    };
  }, [path]);

  if (backlinks.length === 0) return null;

  const byFile = new Map<string, Backlink[]>();
  for (const link of backlinks) byFile.set(link.path, [...(byFile.get(link.path) ?? []), link]);

  return (
    <section className="backlinks" aria-label="Backlinks">
      <h2>
        Linked from {byFile.size} {byFile.size === 1 ? "note" : "notes"}
      </h2>
      <ul>
        {[...byFile].map(([file, links]) => (
          <li key={file}>
            <p className="backlinks-file" title={file}>
              {links[0].name}
            </p>
            {links.map((link) => (
              <button key={link.line} className="backlinks-line" onClick={() => onOpen(file, link.line)}>
                {link.text}
              </button>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}
