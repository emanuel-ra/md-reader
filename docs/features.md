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

`.mdx` files are read as plain Markdown. Their JSX is not executed.

## Known limits

- Local images with relative paths, such as `./img/photo.png`, do not load.
- Links to other local files do nothing.
- Embedded HTML is shown as text.
- One document at a time.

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

- Local images with relative paths
- Open files by double-click

**Later**

- Table of contents
- Mermaid diagrams and KaTeX math
- Open a folder and search in it
- Export to PDF

Editing is out of scope for the first version.
