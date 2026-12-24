import { useEffect } from "react";
import MarkdownView from "./MarkdownView";
import { useDocument } from "./useDocument";

export default function App() {
  const { doc, error, pickFile } = useDocument();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") {
        e.preventDefault();
        void pickFile();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [pickFile]);

  return (
    <>
      {doc && (
        <header className="toolbar">
          <span title={doc.path}>{doc.name}</span>
          <button onClick={() => void pickFile()}>Open another</button>
        </header>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {doc ? (
        <MarkdownView content={doc.content} />
      ) : (
        <main className="welcome">
          <h1>Open a Markdown file</h1>
          <p>Drag it onto this window or choose it from your computer (Ctrl/Cmd + O).</p>
          <button onClick={() => void pickFile()}>Choose file</button>
        </main>
      )}
    </>
  );
}
