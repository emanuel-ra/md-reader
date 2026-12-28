import { useEffect, useState } from "react";
import { findImage, readImage } from "../../platform/files";
import { dirname } from "./links";

interface Props {
  /** Where the link points, resolved from the document's folder. */
  path: string;
  /** The name as written, to look for it elsewhere in the folder. */
  name: string;
  /** The document that shows the image. */
  documentPath: string;
  alt: string;
  title?: string;
  width?: string | number;
  height?: string | number;
}

type State = { status: "loading" } | { status: "ready"; url: string } | { status: "missing" };

/**
 * Shows an image from the open folder. It tries the linked path first, then
 * looks for the file by name, since Obsidian stores attachments in their own folder.
 */
export default function LocalImage({ path, name, documentPath, alt, title, width, height }: Props) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let active = true;
    let url: string | null = null;
    setState({ status: "loading" });
    void (async () => {
      try {
        let blob: Blob;
        try {
          blob = await readImage(path);
        } catch (e) {
          const found = await findImage(name, dirname(documentPath));
          if (!found) throw e;
          blob = await readImage(found);
        }
        if (!active) return;
        url = URL.createObjectURL(blob);
        setState({ status: "ready", url });
      } catch {
        if (active) setState({ status: "missing" });
      }
    })();
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [path, name, documentPath]);

  if (state.status === "missing") {
    return (
      <span className="image-missing" title={path}>
        Image not found: {alt || name}
      </span>
    );
  }
  if (state.status === "loading") return <span className="image-loading" aria-label={alt} />;
  return <img src={state.url} alt={alt} title={title} width={width} height={height} />;
}
