import { useMemo, useState } from "react";
import { fuzzyMatch, type FuzzyMatch } from "./fuzzy";

interface Props {
  root: string;
  files: string[];
  onOpen: (path: string, newTab: boolean) => void;
  onClose: () => void;
}

const MAX_RESULTS = 50;

/** Ctrl/Cmd + P: find a file by typing part of its path. */
export default function QuickOpen({ root, files, onOpen, onClose }: Props) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(0);

  const results = useMemo(() => {
    const prefix = root.length + 1;
    return files
      .map((path) => {
        // Forward slashes on every system, for matching and display.
        const relative = path.slice(prefix).replace(/\\/g, "/");
        return { path, relative, match: fuzzyMatch(query, relative) };
      })
      .filter((r): r is { path: string; relative: string; match: FuzzyMatch } => r.match !== null)
      .sort((a, b) => b.match.score - a.match.score || a.relative.localeCompare(b.relative))
      .slice(0, MAX_RESULTS);
  }, [files, query, root]);

  const choose = (index: number, newTab: boolean) => {
    const result = results[index];
    if (!result) return;
    onClose();
    onOpen(result.path, newTab);
  };

  return (
    <div className="palette-backdrop" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-label="Go to file" onMouseDown={(e) => e.stopPropagation()}>
        <input
          autoFocus
          value={query}
          placeholder="Go to file…"
          aria-controls="palette-results"
          aria-activedescendant={results[selected] ? `palette-${selected}` : undefined}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelected(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const step = e.key === "ArrowDown" ? 1 : -1;
              setSelected((i) => (i + step + results.length) % Math.max(results.length, 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(selected, e.ctrlKey || e.metaKey);
            } else if (e.key === "Escape") {
              e.preventDefault();
              onClose();
            }
          }}
        />
        <ul id="palette-results" role="listbox">
          {results.map((result, i) => (
            <li
              key={result.path}
              id={`palette-${i}`}
              role="option"
              aria-selected={i === selected}
              ref={i === selected ? (el) => el?.scrollIntoView({ block: "nearest" }) : undefined}
              onMouseMove={() => setSelected(i)}
              onClick={(e) => choose(i, e.ctrlKey || e.metaKey)}
            >
              <Highlighted text={result.relative} indices={result.match.indices} />
            </li>
          ))}
          {results.length === 0 && <li className="palette-empty">No matching files.</li>}
        </ul>
      </div>
    </div>
  );
}

function Highlighted({ text, indices }: { text: string; indices: number[] }) {
  const matched = new Set(indices);
  const nameStart = text.lastIndexOf("/") + 1;
  return (
    <>
      <span className="palette-name">{mark(text.slice(nameStart), nameStart, matched)}</span>
      {nameStart > 0 && <span className="palette-folder">{mark(text.slice(0, nameStart - 1), 0, matched)}</span>}
    </>
  );
}

function mark(text: string, offset: number, matched: Set<number>) {
  return [...text].map((char, i) => (matched.has(offset + i) ? <mark key={i}>{char}</mark> : char));
}
