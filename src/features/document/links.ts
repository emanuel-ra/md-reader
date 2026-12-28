import { isMarkdownPath } from "../../markdown";

export type LinkTarget =
  | { kind: "anchor"; id: string }
  | { kind: "external"; url: string }
  | { kind: "file"; path: string; anchor: string | null }
  | { kind: "none" };

const ANY_SCHEME = /^[a-z][a-z\d+.-]*:/i;

/**
 * Works out what a link in the document at `fromPath` points to. Links come
 * from untrusted files: Rust still checks that a resolved path is inside the
 * open folder before reading it.
 *
 * - `./other.md`, `../guide/setup.md#install`, and `my%20note.md` resolve
 *   from the document's folder.
 * - `/guide/setup.md` resolves from the workspace root, as on docs sites.
 * - A link without an extension, such as `./setup`, gets `.md`.
 * - Other schemes, and local files that are not Markdown, do nothing.
 */
export function resolveLink(href: string, fromPath: string, root: string | null): LinkTarget {
  if (/^(https?:|mailto:)/i.test(href)) return { kind: "external", url: href };
  if (ANY_SCHEME.test(href) || href.startsWith("//")) return { kind: "none" };

  const hashAt = href.indexOf("#");
  const anchor = hashAt < 0 ? null : decode(href.slice(hashAt + 1)) || null;
  const target = decode((hashAt < 0 ? href : href.slice(0, hashAt)).split("?")[0]);
  if (!target) return anchor ? { kind: "anchor", id: anchor } : { kind: "none" };

  let base = dirname(fromPath);
  if (target.startsWith("/")) {
    if (!root) return { kind: "none" };
    base = root;
  }
  let path = joinPath(base, target);
  if (!/\.[^./\\]+$/.test(basename(path))) path += ".md";
  return isMarkdownPath(path) ? { kind: "file", path, anchor } : { kind: "none" };
}

/** Whether `path` is `root` or inside it. Both should come from Rust, so they are canonical. */
export function isInside(path: string, root: string): boolean {
  const trimmed = root.replace(/[\\/]+$/, "");
  return path === trimmed || path.startsWith(`${trimmed}/`) || path.startsWith(`${trimmed}\\`);
}

/**
 * Scrolls to the heading or footnote with this id. Falls back to a slug of it,
 * because Obsidian links headings by their text (`#My Heading`).
 */
export function scrollToAnchor(id: string): void {
  const slug = id
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
  (document.getElementById(id) ?? document.getElementById(slug))?.scrollIntoView();
}

/**
 * Scrolls to the block that starts closest before `line` and briefly
 * highlights it. Blocks carry their source line in `data-line`.
 */
export function scrollToLine(line: number): void {
  let best: HTMLElement | null = null;
  let bestLine = 0;
  for (const element of document.querySelectorAll<HTMLElement>(".document [data-line]")) {
    const start = Number(element.dataset.line);
    // On a tie, the later element is the more nested one, such as a list item.
    if (start <= line && start >= bestLine) {
      best = element;
      bestLine = start;
    }
  }
  if (!best) return;
  best.scrollIntoView({ block: "center" });
  best.classList.remove("flash");
  void best.offsetWidth; // Restarts the animation if it is already running.
  best.classList.add("flash");
}

export function basename(path: string): string {
  return path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);
}

export function dirname(path: string): string {
  return path.slice(0, Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"), 0));
}

/** Uses the separator of `base`, so Windows paths stay Windows paths. */
function joinPath(base: string, relative: string): string {
  const separator = base.includes("\\") && !base.includes("/") ? "\\" : "/";
  const parts = base.split(/[\\/]/);
  for (const part of relative.split(/[\\/]/)) {
    if (part === "" || part === ".") continue;
    // Keeps the first part: "" for a Unix root, or a drive such as "C:".
    if (part === "..") {
      if (parts.length > 1) parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join(separator);
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export type ImageTarget =
  | { kind: "remote"; url: string }
  /** `path` is the first place to look; `name` finds it elsewhere in the folder. */
  | { kind: "local"; path: string; name: string }
  | { kind: "none" };

/**
 * Works out where an image comes from. Local images are read through Rust,
 * which only reads image files inside the open folder.
 */
export function resolveImage(src: string, fromPath: string, root: string | null): ImageTarget {
  if (/^https:/i.test(src)) return { kind: "remote", url: src };
  if (ANY_SCHEME.test(src) || src.startsWith("//") || !src) return { kind: "none" };
  const name = decode(src.split(/[?#]/)[0]);
  if (name.startsWith("/")) return root ? { kind: "local", path: joinPath(root, name), name } : { kind: "none" };
  return { kind: "local", path: joinPath(dirname(fromPath), name), name };
}

/** Markdown files by lowercase name without extension, for resolving `[[wikilinks]]`. */
export type WikiIndex = Map<string, string[]>;

export function buildWikiIndex(paths: string[]): WikiIndex {
  const index: WikiIndex = new Map();
  for (const path of paths) {
    const key = withoutMarkdownExtension(basename(path)).toLowerCase();
    index.set(key, [...(index.get(key) ?? []), path]);
  }
  return index;
}

/**
 * Resolves `Note`, `folder/Note`, `Note.md` or `Note#Heading` the way Obsidian
 * does: by name anywhere in the workspace, preferring the linking document's
 * folder, then the shortest path. Returns "none" when nothing matches.
 */
export function resolveWikilink(target: string, fromPath: string, index: WikiIndex): LinkTarget {
  const hashAt = target.indexOf("#");
  const page = (hashAt < 0 ? target : target.slice(0, hashAt)).trim().replace(/\\/g, "/");
  const anchor = hashAt < 0 ? null : target.slice(hashAt + 1).trim() || null;
  if (!page) return anchor ? { kind: "anchor", id: anchor } : { kind: "none" };

  const wanted = withoutMarkdownExtension(page).toLowerCase();
  const candidates = (index.get(basename(wanted)) ?? []).filter((path) => {
    const normalized = withoutMarkdownExtension(path.replace(/\\/g, "/")).toLowerCase();
    return !wanted.includes("/") || normalized.endsWith(`/${wanted}`);
  });
  if (candidates.length === 0) return { kind: "none" };

  const folder = dirname(fromPath);
  const best =
    candidates.find((path) => dirname(path) === folder) ??
    candidates.reduce((a, b) => (b.length < a.length ? b : a));
  return { kind: "file", path: best, anchor };
}

function withoutMarkdownExtension(name: string): string {
  return isMarkdownPath(name) ? name.replace(/\.[^./\\]+$/, "") : name;
}
