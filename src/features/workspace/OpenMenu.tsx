import RecentList from "../recent/RecentList";
import { useRecent, type RecentEntry } from "../recent/recent";
import Menu from "../../ui/Menu";

interface Props {
  onPickFile: () => void;
  onPickFolder: () => void;
  onNewWindow: () => void;
  onOpenRecent: (entry: RecentEntry, newWindow: boolean) => void;
}

export default function OpenMenu({ onPickFile, onPickFolder, onNewWindow, onOpenRecent }: Props) {
  const hasRecent = useRecent().length > 0;
  return (
    <Menu label="Open">
      <button className="menu-item" onClick={onPickFile}>
        Open file… <kbd>Ctrl/Cmd + O</kbd>
      </button>
      <button className="menu-item" onClick={onPickFolder}>
        Open folder… <kbd>Ctrl/Cmd + Shift + O</kbd>
      </button>
      <button className="menu-item" onClick={onNewWindow}>
        New window <kbd>Ctrl/Cmd + Shift + N</kbd>
      </button>
      {hasRecent && (
        <>
          <hr />
          <p className="menu-heading">Recent</p>
          <RecentList onOpen={onOpenRecent} limit={6} />
        </>
      )}
    </Menu>
  );
}
