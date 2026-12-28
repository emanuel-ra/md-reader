import type { PhrasingContent, Root } from "mdast";
import { findAndReplace } from "mdast-util-find-and-replace";
import { imageType } from "../../markdown";

/**
 * Turns Obsidian's `[[Note]]`, `[[Note|text]]`, `[[Note#Heading]]` and
 * `[[#Heading]]` into links that carry their target in `data-wikilink`.
 * MarkdownView resolves them by file name.
 *
 * `![[photo.png]]` and `![[photo.png|300]]` become images. `![[Note]]`
 * would embed the note in Obsidian; here it becomes a link.
 *
 * Text inside code and inside other links is left alone.
 */
export function remarkWikilinks() {
  return (tree: Root) => {
    findAndReplace(tree, [[/(!?)\[\[([^[\]\n]+?)\]\]/g, replace]], { ignore: ["link", "linkReference"] });
  };
}

function replace(_match: string, bang: string, inner: string): PhrasingContent | false {
  const [target, ...labelParts] = inner.split("|");
  const label = labelParts.join("|").trim();
  const name = target.trim();
  if (!name) return false;

  if (bang && imageType(name.split("#")[0])) {
    const size = /^(\d+)(?:x(\d+))?$/.exec(label);
    return {
      type: "image",
      url: encodeURI(name),
      alt: size ? name : label || name,
      data: { hProperties: { width: size?.[1], height: size?.[2] } },
    };
  }

  return {
    type: "link",
    url: "",
    children: [{ type: "text", value: label || wikilinkText(name) }],
    data: { hProperties: { dataWikilink: name, className: bang ? ["wikilink", "wikilink-embed"] : ["wikilink"] } },
  };
}

/** `Note#Heading` reads as "Note > Heading", as in Obsidian. */
function wikilinkText(target: string): string {
  const [page, ...anchor] = target.split("#");
  const heading = anchor.join("#");
  if (!page) return heading;
  return heading ? `${page} > ${heading}` : page;
}
