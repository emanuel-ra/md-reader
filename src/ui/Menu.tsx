import { useEffect, useRef, type ReactNode } from "react";

interface Props {
  label: string;
  children: ReactNode;
}

/**
 * A dropdown built on <details>. It closes on Escape, on a click outside it,
 * and after a click on one of its buttons. Checkboxes keep it open.
 */
export default function Menu({ label, children }: Props) {
  const menuRef = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const close = (e: Event) => {
      const menu = menuRef.current;
      if (!menu?.open) return;
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !menu.contains(e.target as Node)) menu.open = false;
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, []);

  return (
    <details className="menu" ref={menuRef}>
      <summary>{label}</summary>
      <div
        className="menu-panel"
        onClick={(e) => {
          if ((e.target as Element).closest("button") && menuRef.current) menuRef.current.open = false;
        }}
      >
        {children}
      </div>
    </details>
  );
}
