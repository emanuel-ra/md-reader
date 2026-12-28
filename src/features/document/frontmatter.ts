import { parse } from "yaml";

export interface Frontmatter {
  /** The YAML text, without the `---` lines. */
  raw: string;
  /** Parsed properties, or null if the YAML is invalid or not a mapping. */
  properties: Record<string, unknown> | null;
}

// Must be the very first line, as in Jekyll, Docusaurus, MkDocs and Obsidian.
const FRONTMATTER = /^---[ \t]*\r?\n([\s\S]*?)\r?\n?(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;

/** Splits YAML frontmatter from the document body. */
export function splitFrontmatter(content: string): {
  frontmatter: Frontmatter | null;
  body: string;
  /** Lines removed from the top, to map body lines back to file lines. */
  lineOffset: number;
} {
  const match = FRONTMATTER.exec(content);
  if (!match) return { frontmatter: null, body: content, lineOffset: 0 };
  const raw = match[1];
  let properties: Record<string, unknown> | null = null;
  try {
    // The yaml package never runs code, and limits aliases against "billion laughs" input.
    const value: unknown = parse(raw);
    if (value && typeof value === "object" && !Array.isArray(value)) properties = value as Record<string, unknown>;
  } catch {
    // Shown as raw text instead.
  }
  const lineOffset = match[0].split("\n").length - 1;
  return { frontmatter: { raw, properties }, body: content.slice(match[0].length), lineOffset };
}

/** Lists become several values; nested objects are shown as JSON. */
export function propertyValues(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(propertyValues);
  if (value === null || value === undefined) return [];
  if (value instanceof Date) return [value.toISOString().slice(0, 10)];
  if (typeof value === "object") return [JSON.stringify(value)];
  return [String(value)];
}
