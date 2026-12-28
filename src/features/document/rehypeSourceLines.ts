import type { Element, Root } from "hast";
import { visit } from "unist-util-visit";

const BLOCKS = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6", "li", "pre", "blockquote", "table", "tr", "div", "details", "hr"]);

/**
 * Adds `data-line` with the file line each block starts on, so search results
 * and backlinks can scroll to a line. `offset` accounts for frontmatter that
 * was removed before rendering.
 */
export function rehypeSourceLines(options: { offset: number }) {
  return (tree: Root) => {
    visit(tree, "element", (node: Element) => {
      const line = node.position?.start.line;
      if (line !== undefined && BLOCKS.has(node.tagName)) node.properties.dataLine = line + options.offset;
    });
  };
}
