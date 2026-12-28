import { useEffect, useState, type RefObject } from "react";

interface Heading {
  id: string;
  text: string;
  level: number;
}

interface Props {
  /** The scrolling element that holds the document. */
  contentRef: RefObject<HTMLElement | null>;
  /** Changes whenever the rendered document changes. */
  content: string;
}

/** How far below the top of the view a heading counts as the current section. */
const CURRENT_OFFSET_PX = 80;

/** The document's headings. Highlights the section being read. Hidden with fewer than two. */
export default function Outline({ contentRef, content }: Props) {
  const [headings, setHeadings] = useState<Heading[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);

  // Read the headings from the rendered page, so the ids match the anchors.
  useEffect(() => {
    const elements = contentRef.current?.querySelectorAll<HTMLElement>(".document :is(h1, h2, h3, h4)[id]") ?? [];
    setHeadings(
      [...elements].map((el) => ({ id: el.id, text: el.textContent ?? "", level: Number(el.tagName[1]) })),
    );
  }, [contentRef, content]);

  useEffect(() => {
    const container = contentRef.current;
    if (!container || headings.length === 0) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const top = container.getBoundingClientRect().top + CURRENT_OFFSET_PX;
      let current: string | null = headings[0].id;
      for (const heading of headings) {
        const el = document.getElementById(heading.id);
        if (el && el.getBoundingClientRect().top <= top) current = heading.id;
      }
      setCurrentId(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    container.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      container.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [contentRef, headings]);

  if (headings.length < 2) return null;
  const topLevel = Math.min(...headings.map((h) => h.level));

  return (
    <nav className="outline" aria-label="Outline">
      <p className="sidebar-title">Outline</p>
      <ul>
        {headings.map((heading) => (
          <li key={heading.id}>
            <button
              style={{ paddingLeft: `${0.75 + (heading.level - topLevel) * 0.8}rem` }}
              aria-current={heading.id === currentId ? "location" : undefined}
              onClick={() => document.getElementById(heading.id)?.scrollIntoView()}
            >
              {heading.text}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
