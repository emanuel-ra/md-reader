import { forgetRecent, useRecent, type RecentEntry } from "./recent";

interface Props {
  onOpen: (entry: RecentEntry, newWindow: boolean) => void;
  /** How many entries to show. */
  limit?: number;
  /** Show a button to remove each entry. */
  removable?: boolean;
}

/** Ctrl/Cmd + click opens the entry in a new window. */
export default function RecentList({ onOpen, limit, removable = false }: Props) {
  const recent = useRecent().slice(0, limit);
  if (recent.length === 0) return null;

  return (
    <ul className="recent">
      {recent.map((entry) => (
        <li key={entry.path}>
          <button
            className="recent-open"
            title={`${entry.path}\nCtrl/Cmd + click: open in a new window`}
            onClick={(e) => onOpen(entry, e.ctrlKey || e.metaKey)}
          >
            <span className="recent-kind" aria-label={entry.kind}>
              {entry.kind === "folder" ? "▤" : "▢"}
            </span>
            <span className="recent-name">{entry.name}</span>
            <span className="recent-path">{entry.path}</span>
          </button>
          {removable && (
            <button className="recent-remove" aria-label={`Remove ${entry.name} from recent`} onClick={() => forgetRecent(entry.path)}>
              ×
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
