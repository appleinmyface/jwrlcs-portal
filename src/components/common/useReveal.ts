/**
 * useReveal — IntersectionObserver-based scroll reveal hook.
 *
 * Returns a ref to attach to a container and an `isRevealed` boolean that
 * flips true the first time the element enters the viewport (once). When
 * reduced motion is preferred, the element is revealed immediately.
 *
 * Lightweight: one observer per element, disconnected after first reveal.
 * No dependencies. Safe SSR (returns false until mounted).
 */
import { useEffect, useRef, useState } from "react";

export function useReveal<T extends HTMLElement = HTMLDivElement>(
  options?: IntersectionObserverInit,
): [React.RefObject<T>, boolean] {
  const ref = useRef<T>(null);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const prefersReduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (prefersReduced || !("IntersectionObserver" in window)) {
      setRevealed(true);
      return;
    }
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setRevealed(true);
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px", ...options },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [options]);

  return [ref, revealed];
}

/**
 * useStaggerReveal — reveals a container with N children. Returns the ref
 * for the container and a boolean. Apply `reveal-stagger` + `is-revealed`
 * classes to the container; children stagger via CSS nth-child delays.
 */
export function useStaggerReveal<T extends HTMLElement = HTMLDivElement>(
  options?: IntersectionObserverInit,
): [React.RefObject<T>, boolean] {
  return useReveal<T>(options);
}
