/** Keep in sync with `MARKDOWN_EXTENSIONS` in `src-tauri/src/document.rs`. */
export const MARKDOWN_EXTENSIONS = ["md", "markdown", "mdx"];

export function isMarkdownPath(path: string): boolean {
  const extension = /\.([^./\\]+)$/.exec(path)?.[1];
  return extension !== undefined && MARKDOWN_EXTENSIONS.includes(extension.toLowerCase());
}

/** Keep in sync with `IMAGE_EXTENSIONS` in `src-tauri/src/commands.rs`. */
const IMAGE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  avif: "image/avif",
  bmp: "image/bmp",
  ico: "image/x-icon",
};

/** The MIME type of a supported image, or undefined. */
export function imageType(path: string): string | undefined {
  const extension = /\.([^./\\]+)$/.exec(path)?.[1]?.toLowerCase();
  return extension === undefined ? undefined : IMAGE_TYPES[extension];
}
