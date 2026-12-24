import { memo } from "react";
import Markdown, { type Components } from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import rehypeSlug from "rehype-slug";
import remarkGfm from "remark-gfm";
import { openExternalUrl } from "./platform/window";

const markdownComponents: Components = {
  // Web links open in the browser; in-page links (#section) scroll.
  a: ({ node: _node, href = "", children, ...props }) => (
    <a
      {...props}
      href={href}
      onClick={(e) => {
        if (href.startsWith("#")) return;
        e.preventDefault();
        if (/^(https?:|mailto:)/i.test(href)) void openExternalUrl(href).catch(console.error);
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
};

// react-markdown does not render embedded HTML, so an untrusted .md cannot run scripts.
function MarkdownView({ content }: { content: string }) {
  return (
    <article className="document">
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSlug, rehypeHighlight]}
        components={markdownComponents}
      >
        {content}
      </Markdown>
    </article>
  );
}

export default memo(MarkdownView);
