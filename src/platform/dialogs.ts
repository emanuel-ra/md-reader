import { open } from "@tauri-apps/plugin-dialog";

/** Returns the chosen path, or null if the user cancels. */
export function pickMarkdownFile(): Promise<string | null> {
  return open({
    multiple: false,
    filters: [{ name: "Markdown", extensions: ["md", "markdown", "mdx"] }],
  });
}

/** Returns the chosen folder, or null if the user cancels. */
export function pickFolder(): Promise<string | null> {
  return open({ directory: true, multiple: false });
}
