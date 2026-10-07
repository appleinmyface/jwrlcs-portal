/**
 * SeasonContext — global selected-season state for the public portal.
 *
 * The season selector writes to this context; every page reads from it via
 * `useSelectedSeason()` and passes the id into `usePublicSnapshot(seasonId)`.
 *
 * PROJECT ISOLATION: the selected season is namespaced by the active Supabase
 * project reference so a QA season selection can never leak into the public
 * Production site (and vice-versa). Public routes always use the Production
 * project ref; admin routes use the admin-scoped preference.
 *
 * The selection is persisted to localStorage so it survives navigation and
 * refresh. When no selection exists (or a saved id is invalid for the active
 * project), the snapshot loader falls back to the latest published season.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { activeProjectRef } from "@/lib/supabase/config";

const STORAGE_PREFIX = "jwrlcs-selected-season";

function storageKey(): string {
  return `${STORAGE_PREFIX}:${activeProjectRef}`;
}

interface SeasonContextValue {
  /** The user-selected season id, or null to use the latest published season. */
  selectedSeasonId: string | null;
  setSelectedSeasonId: (id: string | null) => void;
}

const SeasonContext = createContext<SeasonContextValue | null>(null);

function readStored(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(storageKey()) ?? null;
  } catch {
    return null;
  }
}

export function SeasonProvider({ children }: { children: ReactNode }) {
  const [selectedSeasonId, setSelected] = useState<string | null>(() =>
    readStored(),
  );

  const setSelectedSeasonId = useCallback((id: string | null) => {
    setSelected(id);
    if (typeof window !== "undefined") {
      try {
        if (id) window.localStorage.setItem(storageKey(), id);
        else window.localStorage.removeItem(storageKey());
      } catch {
        /* ignore storage errors */
      }
    }
  }, []);

  const value = useMemo(
    () => ({ selectedSeasonId, setSelectedSeasonId }),
    [selectedSeasonId, setSelectedSeasonId],
  );

  return (
    <SeasonContext.Provider value={value}>{children}</SeasonContext.Provider>
  );
}

export function useSelectedSeason(): SeasonContextValue {
  const ctx = useContext(SeasonContext);
  if (!ctx) {
    // Defensive: if a provider is missing, behave as "latest season" rather
    // than throwing, so pages never break.
    return {
      selectedSeasonId: null,
      setSelectedSeasonId: () => {},
    };
  }
  return ctx;
}
