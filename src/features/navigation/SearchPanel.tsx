import { useEffect, useRef, useState } from "react";
import { searchFolder, type SearchResults } from "../../platform/files";

interface Props {
  root: string;
  /** Changes when the user asks to search again, to focus the input. */
  focusRequest: number;
  onOpen: (path: string, line: number) => void;
}

const SEARCH_DELAY_MS = 250;

/** Searches the text of every Markdown file in the folder as the user types. */
export default function SearchPanel({ root, focusRequest, onOpen }: Props) {
  const [query, setQuery] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [results, setResults] = useState<SearchResults | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusRequest]);

  useEffect(() => {
    if (!query.trim()) {
      setResults(null);
      return;
    }
    // Only the latest search updates the list.
    let current = true;
    const timer = window.setTimeout(async () => {
      try {
        const found = await searchFolder(query, caseSensitive);
        if (current) {
          setResults(found);
          setError(null);
        }
      } catch (e) {
        if (current) setError(String(e));
      }
    }, SEARCH_DELAY_MS);
    return () => {
      current = false;
      window.clearTimeout(timer);
    };
  }, [query, caseSensitive, root]);

  const count = results?.files.reduce((sum, file) => sum + file.matches.length, 0) ?? 0;

  return (
    <div className="search-panel">
      <div className="search-box">
        <input
          ref={inputRef}
          type="search"
          value={query}
          placeholder="Search in files"
          aria-label="Search in files"
          onChange={(e) => setQuery(e.target.value)}
        />
        <button
          className="search-case"
          aria-pressed={caseSensitive}
          title="Match case"
          onClick={() => setCaseSensitive((value) => !value)}
        >
          Aa
        </button>
      </div>
      {error && <p className="sidebar-note">{error}</p>}
      {results && (
        <p className="sidebar-note">
          {count === 0
            ? "No results."
            : `${count}${results.truncated ? "+" : ""} results in ${results.files.length} files`}
          {results.truncated && ". Only the first results are shown."}
        </p>
      )}
      <ul className="search-results">
        {results?.files.map((file) => (
          <li key={file.path}>
            <p className="search-file" title={file.path}>
              {file.name}
              <span>{relativeFolder(file.path, root)}</span>
            </p>
            <ul>
              {file.matches.map((match) => (
                <li key={match.line}>
                  <button className="search-match" title={`Line ${match.line}`} onClick={() => onOpen(file.path, match.line)}>
                    {match.before}
                    <mark>{match.matched}</mark>
                    {match.after}
                  </button>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  );
}

function relativeFolder(path: string, root: string): string {
  const relative = path.slice(root.length + 1).replace(/\\/g, "/");
  return relative.includes("/") ? relative.slice(0, relative.lastIndexOf("/")) : "";
}
