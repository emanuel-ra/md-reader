/** Keep in sync with `MARKDOWN_EXTENSIONS` in `src-tauri/src/document.rs`. */
export const MARKDOWN_EXTENSIONS = ["md", "markdown", "mdx"];

export function isMarkdownPath(path: string): boolean {
  const extension = /\.([^./\\]+)$/.exec(path)?.[1];
  return extension !== undefined && MARKDOWN_EXTENSIONS.includes(extension.toLowerCase());
}
