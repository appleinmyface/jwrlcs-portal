import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

type FilterChanges = Record<string, string | number | null>;

/** Replace the current list entry so browser Back skips individual keystrokes. */
export function usePageFilters() {
  const [params] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  function update(changes: FilterChanges) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === "") next.delete(key);
      else next.set(key, String(value));
    }
    if (params.toString() !== next.toString()) {
      navigate(
        { pathname: location.pathname, search: next.toString(), hash: location.hash },
        { replace: true, state: location.state, preventScrollReset: true },
      );
    }
  }

  function choice<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
    return allowed.find(value => value === params.get(key)) ?? fallback;
  }

  return { params, choice, update };
}
