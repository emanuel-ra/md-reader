import { memo, useMemo } from "react";
import Markdown, { type Components, type Options } from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";
import { openExternalUrl } from "../../platform/window";
import FrontmatterView from "./FrontmatterView";
import LocalImage from "./LocalImage";
import { splitFrontmatter } from "./frontmatter";
import { resolveImage, resolveLink, resolveWikilink, scrollToAnchor, type LinkTarget, type WikiIndex } from "./links";
import { remarkCallouts } from "./remarkCallouts";
import { rehypeSourceLines } from "./rehypeSourceLines";
import { remarkWikilinks } from "./remarkWikilinks";

interface Props {
  content: string;
  /** The document's own path, to resolve relative links. */
  path: string;
  /** The workspace folder, or null when a single file is open. */
  root: string | null;
  /** The workspace's Markdown files, to resolve `[[wikilinks]]`. */
  wikiIndex: WikiIndex;
  onOpenFile: (path: string, anchor: string | null, newTab: boolean) => void;
}

const remarkPlugins = [remarkGfm, remarkCallouts, remarkWikilinks];

// react-markdown does not render embedded HTML, so an untrusted .md cannot run scripts.
function MarkdownView({ content, path, root, wikiIndex, onOpenFile }: Props) {
  const { frontmatter, body, lineOffset } = useMemo(() => splitFrontmatter(content), [content]);
  const rehypePlugins = useMemo<Options["rehypePlugins"]>(
    () => [rehypeSlug, rehypeHighlight, [rehypeSourceLines, { offset: lineOffset }]],
    [lineOffset],
  );

  const components = useMemo<Components>(
    () => ({
      // Links never navigate the webview.
      a: ({ node, href = "", children, className, ...props }) => {
        const wikilink = node?.properties?.dataWikilink;
        const target: LinkTarget =
          typeof wikilink === "string" ? resolveWikilink(wikilink, path, wikiIndex) : resolveLink(href, path, root);
        // Obsidian shows links to notes that don't exist yet as unresolved.
        const unresolved = typeof wikilink === "string" && target.kind === "none";
        return (
          <a
            {...props}
            href={href || "#"}
            className={[className, unresolved && "wikilink-unresolved"].filter(Boolean).join(" ") || undefined}
            title={unresolved ? `No note named "${wikilink}" in this folder` : props.title}
            onClick={(e) => {
              e.preventDefault();
              if (target.kind === "anchor") scrollToAnchor(target.id);
              else if (target.kind === "external") void openExternalUrl(target.url).catch(console.error);
              else if (target.kind === "file") onOpenFile(target.path, target.anchor, e.ctrlKey || e.metaKey);
            }}
          >
            {children}
          </a>
        );
      },
      img: ({ src = "", alt = "", title, width, height }) => {
        const target = resolveImage(typeof src === "string" ? src : "", path, root);
        if (target.kind === "remote") return <img src={target.url} alt={alt} title={title} width={width} height={height} />;
        if (target.kind === "none") return <span className="image-missing">{alt}</span>;
        return (
          <LocalImage
            path={target.path}
            name={target.name}
            documentPath={path}
            alt={alt}
            title={title}
            width={width}
            height={height}
          />
        );
      },
      table: ({ node: _node, ...props }) => (
        <div className="table-wrap">
          <table {...props} />
        </div>
      ),
    }),
    [path, root, wikiIndex, onOpenFile],
  );

  return (
    <article className="document">
      {frontmatter && <FrontmatterView frontmatter={frontmatter} />}
      <Markdown remarkPlugins={remarkPlugins} rehypePlugins={rehypePlugins} components={components}>
        {body}
      </Markdown>
    </article>
  );
}

export default memo(MarkdownView);
