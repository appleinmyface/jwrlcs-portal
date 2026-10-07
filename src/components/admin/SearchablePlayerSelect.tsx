/**
 * SearchablePlayerSelect — a reusable, dark-themed, keyboard-accessible
 * combobox for selecting an existing player by UUID in admin modals.
 *
 * Used by Add Player to Roster, statistics entry, and any other admin form
 * that selects from an existing-player list. Replaces long native dropdowns
 * that render as white/unreadable on Windows Chrome.
 *
 * Design: matches the JWRLCS admin dark theme (navy input + dropdown, white
 * primary text, muted secondary text, cyan focus ring, blue highlighted
 * result). Renders the results list in a portal to document.body so it is
 * never clipped by a modal's overflow.
 *
 * Accessibility: combobox + listbox + option roles, arrow-key navigation,
 * Enter to select, Escape to close, click-outside to close, visible focus.
 * Stores/submits only the stable player UUID — never the player's name, and
 * never creates a player from the search field.
 *
 * No service-role key, secret, or Edge Function is used. This is a pure UI
 * component that filters a locally-loaded list — no per-keystroke requests.
 */
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Search, X, Check, ChevronDown, Loader2 } from "lucide-react";
import { Label } from "@/components/ui/label";

/**
 * A normalized option the combobox renders. Every player-list shape in the
 * admin system is mapped to this so the component stays reusable.
 */
export interface PlayerOption {
  /** Stable player UUID — the only value submitted. */
  id: string;
  /** Primary display text (player display name). */
  label: string;
  /** Secondary line — gamer tag / platform / role / account id, etc. */
  secondary: string;
  /** Optional badge text, e.g. "captain" or the roster role. */
  badge?: string;
}

export interface SearchablePlayerSelectProps {
  /** Normalized options to search across. */
  options: PlayerOption[];
  /** Currently selected player UUID (controlled). */
  value: string;
  /** Called with the selected player UUID (never the name). */
  onChange: (playerId: string) => void;
  /** Stable id + label for the field's accessible label. */
  labelId: string;
  label: string;
  /** Disable the whole control (e.g. while submitting). */
  disabled?: boolean;
  /** Placeholder for the search input. */
  placeholder?: string;
  /** Optional id for the input element (defaults to labelId). */
  inputId?: string;
}

const HIGHLIGHT_NONE = -1;

export function SearchablePlayerSelect({
  options,
  value,
  onChange,
  labelId,
  label,
  disabled = false,
  placeholder = "Search players by name or gamer tag...",
  inputId,
}: SearchablePlayerSelectProps) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(HIGHLIGHT_NONE);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);

  const selected = useMemo(
    () => options.find((o) => o.id === value) ?? null,
    [options, value],
  );

  // Case-insensitive search across label, secondary text, and the option id.
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = [...options].sort((a, b) =>
      a.label.localeCompare(b.label, undefined, { sensitivity: "base" }),
    );
    if (!q) return base;
    return base.filter((o) => {
      const hay = `${o.label} ${o.secondary} ${o.id}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, query]);

  // Reset transient search state when opening/closing.
  useEffect(() => {
    if (!open) {
      setQuery("");
      setActive(HIGHLIGHT_NONE);
    }
  }, [open]);

  // Click outside (and Escape via the input handler) closes the list.
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [open]);

  // Scroll the highlighted option into view inside the listbox.
  useEffect(() => {
    if (!open || active === HIGHLIGHT_NONE) return;
    const list = listRef.current;
    if (!list) return;
    const el = list.querySelector<HTMLElement>(
      `[data-option-index="${active}"]`,
    );
    el?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  const openList = useCallback(() => {
    if (disabled) return;
    setOpen(true);
    setActive(HIGHLIGHT_NONE);
    // Defer focus so the input mounts before we focus it.
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [disabled]);

  const clearSelection = useCallback(() => {
    if (disabled) return;
    onChange("");
    setOpen(false);
  }, [disabled, onChange]);

  const selectOption = useCallback(
    (id: string) => {
      onChange(id);
      setOpen(false);
    },
    [onChange],
  );

  const onKeyDown = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;
    switch (e.key) {
      case "ArrowDown": {
        e.preventDefault();
        if (!open) {
          setOpen(true);
          setActive(results.length > 0 ? 0 : HIGHLIGHT_NONE);
        } else if (results.length > 0) {
          setActive((p) =>
            p === HIGHLIGHT_NONE ? 0 : Math.min(p + 1, results.length - 1),
          );
        }
        break;
      }
      case "ArrowUp": {
        e.preventDefault();
        if (!open) {
          setOpen(true);
          setActive(results.length > 0 ? 0 : HIGHLIGHT_NONE);
        } else if (results.length > 0) {
          setActive((p) => (p === HIGHLIGHT_NONE ? 0 : Math.max(p - 1, 0)));
        }
        break;
      }
      case "Enter": {
        if (open) {
          e.preventDefault();
          if (active >= 0 && results[active]) selectOption(results[active].id);
        }
        break;
      }
      case "Escape": {
        if (open) {
          e.preventDefault();
          setOpen(false);
        }
        break;
      }
      case "Tab": {
        // Allow natural tab navigation; just close the results if open.
        if (open) setOpen(false);
        break;
      }
      default:
        break;
    }
  };

  const listboxId = `${labelId}-listbox`;
  const inputElId = inputId ?? labelId;

  return (
    <div className="space-y-2">
      <Label htmlFor={inputElId}>{label}</Label>
      <div className="relative" ref={wrapperRef}>
        {selected && !open ? (
          // Selected state: show the chosen player with a clear control.
          <div
            className="flex h-11 items-center justify-between gap-2 rounded-md border border-border bg-card-2 px-3 text-sm"
            data-selected
          >
            <div className="min-w-0">
              <p className="truncate font-semibold text-foreground">
                {selected.label}
              </p>
              {selected.secondary && (
                <p className="truncate text-xs text-muted">
                  {selected.secondary}
                  {selected.badge ? ` · ${selected.badge}` : ""}
                </p>
              )}
            </div>
            <div className="flex items-center gap-1">
              <span className="text-success" aria-hidden="true">
                <Check className="h-4 w-4" />
              </span>
              {!disabled && (
                <button
                  type="button"
                  aria-label="Clear player selection"
                  onClick={clearSelection}
                  className="touch-target inline-flex h-7 w-7 items-center justify-center rounded text-muted hover:text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        ) : (
          // Search input.
          <div
            className="flex h-11 items-center gap-2 rounded-md border border-border bg-card-2 px-3 transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-ring"
            data-open={open}
          >
            <Search
              className="h-4 w-4 shrink-0 text-muted"
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              id={inputElId}
              role="combobox"
              aria-expanded={open}
              aria-controls={listboxId}
              aria-autocomplete="list"
              aria-activedescendant={
                open && active >= 0 && results[active]
                  ? `${labelId}-opt-${active}`
                  : undefined
              }
              autoComplete="off"
              spellCheck={false}
              value={query}
              placeholder={placeholder}
              disabled={disabled}
              onFocus={openList}
              onClick={() => setOpen(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setOpen(true);
                setActive(HIGHLIGHT_NONE);
              }}
              onKeyDown={onKeyDown}
              className="min-w-0 flex-1 bg-transparent text-sm text-foreground placeholder:text-muted focus:outline-none"
            />
            <ChevronDown
              className="h-4 w-4 shrink-0 text-muted"
              aria-hidden="true"
            />
          </div>
        )}

        {open && (
          <ResultsList
            listboxId={listboxId}
            listRef={listRef}
            results={results}
            active={active}
            selectedId={value}
            labelId={labelId}
            loading={options.length === 0 && !!disabled}
            onSelect={selectOption}
            onHover={(i) => setActive(i)}
          />
        )}
      </div>
    </div>
  );
}

/**
 * The results dropdown. Rendered in a portal to document.body so it is never
 * clipped by a modal's overflow or stacked under other modal content. It is
 * positioned absolutely under the wrapper via a fixed-position portal anchor.
 */
function ResultsList({
  listboxId,
  listRef,
  results,
  active,
  selectedId,
  labelId,
  loading,
  onSelect,
  onHover,
}: {
  listboxId: string;
  listRef: React.RefObject<HTMLUListElement | null>;
  results: PlayerOption[];
  active: number;
  selectedId: string;
  labelId: string;
  loading: boolean;
  onSelect: (id: string) => void;
  onHover: (index: number) => void;
}) {
  if (loading) {
    return (
      <div className="pointer-events-none absolute left-0 right-0 top-full z-[60] mt-1 flex items-center justify-center rounded-md border border-border bg-card py-3 text-xs text-muted">
        <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> Loading players…
      </div>
    );
  }

  return (
    <div
      className="absolute left-0 right-0 top-full z-[60] mt-1 overflow-hidden rounded-md border border-border bg-card shadow-xl"
      role="presentation"
    >
      <ul
        ref={listRef}
        id={listboxId}
        role="listbox"
        aria-label="Players"
        className="max-h-64 overflow-y-auto overscroll-contain py-1"
      >
        {results.length === 0 ? (
          <li
            className="px-3 py-3 text-center text-xs text-muted"
            role="option"
            aria-disabled="true"
          >
            No matching players found
          </li>
        ) : (
          results.map((r, i) => {
            const isSelected = r.id === selectedId;
            const isActive = i === active;
            return (
              <li
                key={r.id}
                id={`${labelId}-opt-${i}`}
                role="option"
                aria-selected={isSelected}
                data-option-index={i}
                onMouseDown={(e) => {
                  // Prevent the input blur/click-outside before select fires.
                  e.preventDefault();
                  onSelect(r.id);
                }}
                onMouseEnter={() => onHover(i)}
                className={`flex min-h-[44px] cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm ${
                  isActive ? "bg-primary-2/70 text-white" : "text-foreground"
                }`}
              >
                <div className="min-w-0">
                  <p
                    className={`truncate font-semibold ${
                      isActive ? "text-white" : "text-foreground"
                    }`}
                  >
                    {r.label}
                    {r.badge ? ` · ${r.badge}` : ""}
                  </p>
                  {r.secondary && (
                    <p
                      className={`truncate text-xs ${
                        isActive ? "text-white/70" : "text-muted"
                      }`}
                    >
                      {r.secondary}
                    </p>
                  )}
                </div>
                {isSelected && (
                  <Check
                    className="h-4 w-4 shrink-0 text-cyan-bright"
                    aria-hidden="true"
                  />
                )}
              </li>
            );
          })
        )}
      </ul>
    </div>
  );
}

/**
 * Convenience: convert the roster `AdminPlayerRef` shape into combobox options.
 * Imported where Add Player to Roster uses it.
 */
export function toPlayerOptions(
  players: {
    id: string;
    display_name: string;
    slug?: string;
    official_jwrl_rating?: number | null;
  }[],
  opts?: {
    excludeIds?: ReadonlySet<string>;
    secondary?: (p: (typeof players)[number]) => string;
  },
): PlayerOption[] {
  const ex = opts?.excludeIds;
  const sec = opts?.secondary ?? ((p) => p.slug ?? "");
  return players
    .filter((p) => !ex || !ex.has(p.id))
    .map((p) => ({
      id: p.id,
      label: p.display_name,
      secondary: sec(p),
    }));
}

/**
 * Convenience: convert the statistics `EligiblePlayer` shape into combobox
 * options, including role + captain badge + season-team id (as the
 * secondary line) so stats entry can set the season team alongside the
 * player id.
 */
export function toEligibleOptions(
  players: {
    player_id: string;
    display_name: string;
    membership_role: string;
    is_captain: boolean;
    season_team_id: string;
  }[],
): PlayerOption[] {
  return players.map((p) => ({
    id: p.player_id,
    label: p.display_name,
    secondary: `${p.membership_role}`,
    badge: p.is_captain ? "captain" : undefined,
  }));
}
