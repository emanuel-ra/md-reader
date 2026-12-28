import { memo, useMemo } from "react";
import Markdown, { type Components } from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";
import { openExternalUrl } from "../../platform/window";
import { resolveLink, scrollToAnchor } from "./links";

interface Props {
  content: string;
  /** The document's own path, to resolve relative links. */
  path: string;
  /** The workspace folder, or null when a single file is open. */
  root: string | null;
  onOpenFile: (path: string, anchor: string | null, newTab: boolean) => void;
}

// react-markdown does not render embedded HTML, so an untrusted .md cannot run scripts.
function MarkdownView({ content, path, root, onOpenFile }: Props) {
  const components = useMemo<Components>(
    () => ({
      // Links never navigate the webview.
      a: ({ node: _node, href = "", children, ...props }) => (
        <a
          {...props}
          href={href}
          onClick={(e) => {
            e.preventDefault();
            const target = resolveLink(href, path, root);
            if (target.kind === "anchor") scrollToAnchor(target.id);
            else if (target.kind === "external") void openExternalUrl(target.url).catch(console.error);
            else if (target.kind === "file") onOpenFile(target.path, target.anchor, e.ctrlKey || e.metaKey);
          }}
        >
          {children}
        </a>
      ),
      table: ({ node: _node, ...props }) => (
        <div className="table-wrap">
          <table {...props} />
        </div>
      ),
    }),
    [path, root, onOpenFile],
  );

  return (
    <article className="document">
      <Markdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeSlug, rehypeHighlight]} components={components}>
        {content}
      </Markdown>
    </article>
  );
}

export default memo(MarkdownView);
