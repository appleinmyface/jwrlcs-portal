/**
 * Reveal — a scroll-reveal wrapper for major sections.
 *
 * Wraps children in a div that fades + slides up the first time it enters
 * the viewport (once). Content is never hidden when JS is unavailable —
 * the `.no-js` CSS rule and reduced-motion handling ensure immediate
 * visibility. Use for page sections, not critical above-the-fold content.
 */
import { cn } from "@/lib/utils";
import { useReveal } from "@/components/common/useReveal";

export interface RevealProps {
  children: React.ReactNode;
  className?: string;
  /** Use staggered child reveal (children stagger via nth-child delays). */
  stagger?: boolean;
  /** Render as a different element (default div). */
  as?: "div" | "section" | "li" | "article";
}

export function Reveal({
  children,
  className,
  stagger = false,
  as = "div",
}: RevealProps): React.JSX.Element {
  const [ref, revealed] = useReveal<HTMLDivElement>();
  const Tag = as as React.ElementType;
  return (
    <Tag
      ref={ref as React.Ref<HTMLElement>}
      className={cn(
        stagger ? "reveal-stagger" : "reveal-section",
        revealed && "is-revealed",
        className,
      )}
    >
      {children}
    </Tag>
  );
}

export default Reveal;
