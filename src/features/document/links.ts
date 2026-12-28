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
