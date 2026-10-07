/**
 * useCursorLight — enables pointer-follow radial lighting on a card.
 *
 * Attaches mousemove handlers that update --mx/--my CSS variables and toggles
 * the `cursor-light-enabled` class. The effect is only enabled when a fine
 * pointer is available AND the user does not prefer reduced motion. On touch
 * devices the card simply has no follow light (the CSS stays inert).
 *
 * Returns a ref to attach to the element. Cheap: only active on hover, no
 * continuous animation frames.
 */
import { useEffect, useRef } from "react";

export function useCursorLight<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof window === "undefined") return;

    const finePointer = window.matchMedia("(pointer: fine)").matches;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (!finePointer || reduced) return;

    el.classList.add("cursor-light-enabled");

    const onMove = (e: MouseEvent) => {
      const rect = el.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      el.style.setProperty("--mx", `${x}%`);
      el.style.setProperty("--my", `${y}%`);
    };
    el.addEventListener("mousemove", onMove);
    return () => {
      el.removeEventListener("mousemove", onMove);
      el.classList.remove("cursor-light-enabled");
    };
  }, []);

  return ref;
}
