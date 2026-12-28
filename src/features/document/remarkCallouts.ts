import type { Blockquote, Paragraph, PhrasingContent, Root } from "mdast";
import { visit } from "unist-util-visit";

/**
 * Turns `> [!NOTE]` blockquotes into callouts. Covers GitHub alerts
 * (`[!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`) and
 * Obsidian callouts, with a custom title (`> [!tip] Read this`) and folding
 * (`[!faq]-` starts closed, `[!faq]+` starts open).
 *
 * It only sets element names and classes, so no raw HTML is involved.
 */
export function remarkCallouts() {
  return (tree: Root) => {
    visit(tree, "blockquote", (node: Blockquote) => {
      const first = node.children[0];
      if (first?.type !== "paragraph") return;
      const head = first.children[0];
      if (head?.type !== "text") return;
      const match = /^\[!([A-Za-z][\w-]*)\]([+-]?)[ \t]*/.exec(head.value);
      if (!match) return;

      const type = match[1].toLowerCase();
      const fold = match[2];
      const [titleNodes, bodyNodes] = splitFirstLine([
        { ...head, value: head.value.slice(match[0].length) },
        ...first.children.slice(1),
      ]);
      const hasTitle = titleNodes.some((n) => n.type !== "text" || n.value.trim() !== "");

      const title: Paragraph = {
        type: "paragraph",
        data: { hName: fold ? "summary" : "div", hProperties: { className: ["callout-title"] } },
        children: hasTitle ? titleNodes : [{ type: "text", value: defaultTitle(type) }],
      };
      const rest = node.children.slice(1);
      node.children = bodyNodes.length > 0 ? [title, { ...first, children: bodyNodes }, ...rest] : [title, ...rest];
      node.data = {
        hName: fold ? "details" : "div",
        hProperties: {
          className: ["callout", `callout-${calloutKind(type)}`],
          dataCallout: type,
          open: fold === "+" ? true : undefined,
        },
      };
    });
  };
}

/** Splits inline content at the first line break: the title, then the body. */
function splitFirstLine(nodes: PhrasingContent[]): [PhrasingContent[], PhrasingContent[]] {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.type === "break") return [nodes.slice(0, i), nodes.slice(i + 1)];
    if (node.type === "text" && node.value.includes("\n")) {
      const at = node.value.indexOf("\n");
      const before: PhrasingContent = { type: "text", value: node.value.slice(0, at) };
      const after: PhrasingContent = { type: "text", value: node.value.slice(at + 1) };
      const body = after.value === "" ? nodes.slice(i + 1) : [after, ...nodes.slice(i + 1)];
      return [[...nodes.slice(0, i), before], body];
    }
  }
  return [nodes, []];
}

function defaultTitle(type: string): string {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

/** Groups Obsidian's many types into the colors the stylesheet defines. */
const KINDS: Record<string, string> = {
  note: "note",
  info: "note",
  todo: "note",
  abstract: "note",
  summary: "note",
  tldr: "note",
  tip: "tip",
  hint: "tip",
  success: "tip",
  check: "tip",
  done: "tip",
  important: "important",
  example: "important",
  question: "warning",
  help: "warning",
  faq: "warning",
  warning: "warning",
  attention: "warning",
  caution: "danger",
  danger: "danger",
  error: "danger",
  bug: "danger",
  failure: "danger",
  fail: "danger",
  missing: "danger",
  quote: "quote",
  cite: "quote",
};

function calloutKind(type: string): string {
  return KINDS[type] ?? "note";
}
