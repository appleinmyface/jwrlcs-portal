import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { PRIMARY_NAV, SECONDARY_NAV } from "@/lib/publicNav";

const labels = new Map([...PRIMARY_NAV, ...SECONDARY_NAV].map(item => [item.to, item.label]));
const storageKey = "jwrlcs.public-navigation.v1";
const maxEntries = 100;

function labelFor(path: string) {
  if (labels.has(path)) return labels.get(path);
  if (path.startsWith("/players/")) return "player profile";
  if (path.startsWith("/teams/")) return "team profile";
  if (path.startsWith("/matches/")) return "match details";
}

interface Origin { href: string; label: string }
interface Entry { path: string; href: string; origin?: Origin; scroll: number }
const OriginContext = createContext<Origin | undefined>(undefined);

function restoreEntries(): Map<string, Entry> {
  const entries = new Map<string, Entry>();
  // A fresh tab or direct link starts its own history.
  if (!window.history.state?.jwrlPublicPage) return entries;
  try {
    const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? "[]");
    for (const [key, entry] of saved.slice(-maxEntries)) {
      const route = new URL(entry.href, window.location.origin);
      if (route.origin !== window.location.origin || route.pathname !== entry.path || !labelFor(entry.path)) continue;
      if (typeof key !== "string" || !Number.isFinite(entry.scroll)) continue;
      let origin: Origin | undefined;
      if (typeof entry.origin?.href === "string") {
        const source = new URL(entry.origin.href, window.location.origin);
        const label = labelFor(source.pathname);
        if (source.origin === window.location.origin && label) {
          origin = { href: source.pathname + source.search + source.hash, label };
        }
      }
      entries.set(key, { path: route.pathname, href: route.pathname + route.search + route.hash, origin, scroll: entry.scroll });
    }
  } catch { /* Navigation also works when session storage is unavailable. */ }
  return entries;
}

export function PublicNavigation({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const action = useNavigationType();
  const [entries] = useState(restoreEntries);
  const last = useRef<{ key: string; entry: Entry }>();
  const path = location.pathname;
  const hash = location.hash;
  const href = path + location.search + hash;
  const key = location.key;

  const entry = useMemo((): Entry => {
    const existing = entries.get(key);
    if (existing?.href === href) return existing;
    const previous = last.current?.entry;
    const label = previous && labelFor(previous.path);
    const origin = action === "REPLACE" ? previous?.origin
      : action === "PUSH" && previous && label ? { href: previous.href, label } : undefined;
    return { path, href, origin, scroll: 0 };
  }, [action, entries, href, key, path]);

  useLayoutEffect(() => {
    const prior = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    const save = () => {
      try { sessionStorage.setItem(storageKey, JSON.stringify([...entries])); }
      catch { /* The in-memory history is sufficient for this visit. */ }
    };
    window.addEventListener("pagehide", save);
    return () => {
      save();
      window.removeEventListener("pagehide", save);
      window.history.scrollRestoration = prior;
    };
  }, [entries]);

  useLayoutEffect(() => {
    const old = last.current;
    const returning = action === "POP" && entries.get(key) === entry;
    const samePage = action === "REPLACE" && old?.entry.path === path;
    const newAnchor = hash && (!samePage || old.entry.href.split("#")[1] !== hash.slice(1));
    if (samePage) {
      entry.scroll = old.entry.scroll;
      if (old.key !== key) entries.delete(old.key);
    }
    entries.set(key, entry);
    if (entries.size > maxEntries) entries.delete(entries.keys().next().value!);
    last.current = { key, entry };

    if ((window.history.state?.key ?? "default") === key) {
      window.history.replaceState({ ...window.history.state, jwrlPublicPage: true }, "");
    }
    if (labels.has(path)) document.title = labels.get(path) + " — JWRLCS";

    const target = entry.scroll;
    let sizeObserver: ResizeObserver | undefined;
    let contentObserver: MutationObserver | undefined;
    const stop = () => { sizeObserver?.disconnect(); contentObserver?.disconnect(); };
    const restore = () => {
      if (newAnchor && !returning) {
        const element = document.getElementById(hash.slice(1));
        if (!element) return false;
        element.scrollIntoView({ block: "start" });
        return true;
      }
      if (window.scrollY !== target) window.scrollTo(0, target);
      return Math.abs(window.scrollY - target) < 2;
    };
    // Lazy routes and data may render after the destination URL changes.
    if ((returning || newAnchor || (!samePage && old)) && !restore()) {
      const retry = () => { if (restore()) stop(); };
      if (newAnchor && !returning) {
        contentObserver = new MutationObserver(retry);
        contentObserver.observe(document.body, { childList: true, subtree: true });
      } else if (typeof ResizeObserver !== "undefined") {
        sizeObserver = new ResizeObserver(retry);
        sizeObserver.observe(document.body);
      }
    }
    const record = () => { entry.scroll = window.scrollY; };
    window.addEventListener("scroll", record, { passive: true });
    window.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("touchstart", stop, { passive: true });
    window.addEventListener("keydown", stop);
    return () => {
      stop();
      window.removeEventListener("scroll", record);
      window.removeEventListener("wheel", stop);
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("keydown", stop);
    };
  }, [action, entries, entry, hash, key, path]);

  return <OriginContext.Provider value={entry.origin}>{children}</OriginContext.Provider>;
}

export function SectionLink({ id, children }: { id: string; children: React.ReactNode }) {
  const { pathname, search } = useLocation();
  return <Link replace to={{ pathname, search, hash: "#" + id }}>{children}</Link>;
}

export function PublicBackLink({ fallback }: { fallback: "/players" | "/teams" | "/schedule" }) {
  const origin = useContext(OriginContext);
  const navigate = useNavigate();
  return (
    <Link
      to={origin?.href ?? fallback}
      className="public-back"
      onClick={event => {
        if (origin && event.button === 0 && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey) {
          event.preventDefault();
          navigate(-1);
        }
      }}
    >
      <ChevronLeft size={16} aria-hidden="true" />
      Back to {origin?.label ?? labels.get(fallback)}
    </Link>
  );
}
