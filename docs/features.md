# Features

## Available

| Feature | Notes |
|---|---|
| Open a file | Button, `Ctrl/Cmd + O`, or drag and drop. Accepts `.md`, `.markdown` and `.mdx` |
| Markdown rendering | GitHub Flavored Markdown: tables, task lists, strikethrough, footnotes |
| Code highlighting | For fenced blocks that name a language |
| Reload on save | Picks up changes made in another editor |
| Links | In-page links scroll. Web and mail links open outside the app |
| Light and dark themes | Follow the system setting |
| Open a folder | Button, `Ctrl/Cmd + Shift + O`, or drop a folder. The sidebar lists its Markdown files and updates when files are added, removed or renamed |
| Tabs | Preview tabs, `Ctrl + Tab` to switch, `Ctrl/Cmd + W` or middle-click to close. Each tab keeps its scroll position |
| Links between files | Relative links, `/root` links and links without `.md` open in a tab. `Ctrl/Cmd + click` opens a new tab |
| View settings | Sidebar (`Ctrl/Cmd + B`), tabs and preview tabs can each be switched off |
| Several windows | `Ctrl/Cmd + Shift + N`, each with its own folder. A file from outside the open folder opens in a new window |
| Recent folders and files | On the welcome screen and in the Open menu. `Ctrl/Cmd + click` opens one in a new window. Entries that no longer open are removed |
| Frontmatter | YAML at the top of a file is shown as a collapsible list of properties. Invalid YAML is shown as text |
| Callouts | GitHub alerts (`> [!NOTE]`) and Obsidian callouts, with custom titles and folding (`[!faq]-`) |
| Local images | Relative (`img/a.png`) and root (`/img/a.png`) paths, inside the open folder or next to the open file. If the path doesn't match, the image is looked up by name, as Obsidian stores attachments in their own folder |
| Wikilinks | `[[Note]]`, `[[Note\|text]]`, `[[Note#Heading]]`, resolved by name anywhere in the folder. Links to missing notes are dimmed. `![[image.png\|300]]` embeds an image; `![[Note]]` becomes a link |
| Quick open | `Ctrl/Cmd + P` finds a file by typing part of its path. `Ctrl/Cmd + Enter` opens it in a new tab |
| Search in files | `Ctrl/Cmd + Shift + F` opens the Search view in the sidebar. Clicking a result opens the file at that line and highlights it. `Ctrl/Cmd + Shift + E` goes back to Files |
| Outline | The document's headings beside it, with the current section highlighted. Hidden in narrow windows and for documents with fewer than two headings. Can be switched off in View |
| Backlinks | "Linked from" at the end of a note lists the notes that link to it, through wikilinks or Markdown links. Updates when files change |
| Sessions | Each recent folder remembers its tabs. At launch, the main window reopens the last folder or file (can be switched off in View) |

`.mdx` files are read as plain Markdown. Their JSX is not executed.

## Known limits

- Links to other local files only work when their folder is open.
- Embedded HTML is shown as text.

## Test status

| Area | How it was checked |
|---|---|
| Read files, reject other types, detect saves | Automated Rust tests |
| Open with the shortcut, render, reload, open a web link | By hand on Linux |
| Windows | It compiles. Features not checked yet |
| macOS | Not checked yet |
| Drag and drop, dark theme, mail links | Not checked yet |

## Planned

**Next**

- Open files by double-click

**In progress: workspaces**

1. ~~Rust side: list a folder, watch it, limit reads to it, one workspace per window~~ (done, no UI yet)
2. ~~Sidebar tree and tabs (each can be switched off), preview tabs, links between local files~~ (done, checked by hand on macOS: pending)
3. ~~Open a folder in a new window, recent workspaces, restore the last session~~ (done, checked by hand on macOS: pending)
4. ~~Frontmatter, callouts and GitHub alerts, relative images, `[[wikilinks]]` and embeds~~ (done, checked by hand on macOS: pending)
5. ~~Quick open, search across files, outline, backlinks~~ (done, checked by hand on macOS: pending)

**Later**

- Embed notes with `![[Note]]` (now a link)

- Restore every window that was open when the app quit, not just the last folder

- Mermaid diagrams and KaTeX math
- Export to PDF

Editing is out of scope for the first version.
