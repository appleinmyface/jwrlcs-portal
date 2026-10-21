/**
 * Demolition override contract — shared by replay review and saved-game edits.
 *
 * An administrator may override DEM (demolitions_inflicted) and TAKEN
 * (demolitions_taken) through an explicit control with three actions:
 *   - set   — a nonnegative integer (including zero). Requires `value`.
 *   - clear — unknown (null). The server stores unknown.
 *   - reset — restore the parser value when available; otherwise unknown.
 *
 * Each submitted field action requires a reason. Overrides are serialized
 * exactly as `player_statistics[].demolition_overrides` in the import contract:
 * for an overridden field, the ordinary effective demo field is OMITTED and
 * the server resolves the action. The original parser value/status stays
 * visible separately from the effective value and is never mutated.
 *
 * For already-saved games, the same actions go through `correct_game_demolitions`
 * with `expected_value` and `expected_source` from the latest stored row
 * (including explicit nulls), so the backend can detect stale values.
 *
 * Nothing here makes network requests.
 */

/** The two overridable demolition fields. */
export type DemoField = "demolitions_inflicted" | "demolitions_taken";

/** The three field actions. */
export type DemoAction = "set" | "clear" | "reset";

/** The parser-side provenance of a demolition value. */
export type DemoSource =
  | "parser_verified"
  | "parser_unavailable"
  | "manual"
  | "admin_corrected"
  | "unknown";

/**
 * The effective value an override resolves to, shown to the admin alongside
 * the original parser value. `null` = unknown/unavailable; `0` = a real zero.
 */
export interface DemoOverrideState {
  /** The action the admin chose for this field. */
  action: DemoAction;
  /** The integer value for a `set` action; ignored for clear/reset. */
  value: number | null;
  /** The required reason for this field action (1–2000 chars). */
  reason: string;
}

/** Per-player override state for both fields. */
export interface PlayerDemoOverrides {
  demolitions_inflicted: DemoOverrideState;
  demolitions_taken: DemoOverrideState;
}

/** The serialized override entry for one field (import contract). */
export interface DemolitionOverrideEntry {
  player_id: string;
  field: DemoField;
  action: DemoAction;
  reason: string;
  /** Present only for `set`. */
  value?: number;
}

/** A correction entry for `correct_game_demolitions` (saved games). */
export interface DemolitionCorrectionEntry {
  player_id: string;
  field: DemoField;
  action: DemoAction;
  reason: string;
  /** Present only for `set`. */
  value?: number;
  /** The latest stored value (including explicit null) for stale detection. */
  expected_value: number | null;
  /** The latest stored source for stale detection. */
  expected_source: DemoSource | null;
}

/** True when an override state represents an active override (not a no-op). */
export function isOverrideActive(state: DemoOverrideState): boolean {
  if (state.action === "set")
    return state.value !== null && isWhole(state.value);
  return state.reason.trim().length > 0;
}

function isWhole(v: unknown): v is number {
  return (
    typeof v === "number" && Number.isFinite(v) && Number.isInteger(v) && v >= 0
  );
}

/** Validate one field's override state. Returns an error message or null. */
export function validateDemoOverride(state: DemoOverrideState): string | null {
  const reason = state.reason.trim();
  if (reason.length < 1) return "A reason is required for this override.";
  if (reason.length > 2000)
    return "The reason must be 2000 characters or fewer.";
  if (state.action === "set") {
    if (state.value === null)
      return "Enter a whole number (0 or more) for a set action.";
    if (!isWhole(state.value))
      return "Demolitions must be a whole number (0 or more); fractions are not accepted.";
  }
  return null;
}

/** Validate a full per-player override pair. Returns field -> message. */
export function validatePlayerDemoOverrides(
  overrides: PlayerDemoOverrides,
): Partial<Record<DemoField, string>> {
  const out: Partial<Record<DemoField, string>> = {};
  const inf = validateDemoOverride(overrides.demolitions_inflicted);
  if (inf) out.demolitions_inflicted = inf;
  const taken = validateDemoOverride(overrides.demolitions_taken);
  if (taken) out.demolitions_taken = taken;
  return out;
}

/**
 * The effective value an override resolves to, given the parser value. For
 * `set` it is the entered integer; for `clear` it is null (unknown); for
 * `reset` it is the parser value (which may itself be null).
 */
export function effectiveDemoValue(
  state: DemoOverrideState,
  parserValue: number | null,
): number | null {
  if (state.action === "set") return isWhole(state.value) ? state.value : null;
  if (state.action === "clear") return null;
  // reset
  return parserValue;
}

/**
 * True when this field has an override the admin must submit (an action that
 * changes the effective value away from the parser value, or any set/clear
 * with a reason). `reset` is only submitted when it differs from the current
 * stored value — the caller decides that using expected_value.
 */
export function hasFieldOverride(
  state: DemoOverrideState,
  parserValue: number | null,
): boolean {
  if (!isOverrideActive(state)) return false;
  return effectiveDemoValue(state, parserValue) !== parserValue;
}

/**
 * Serialize one player's overrides into the import-contract
 * `demolition_overrides` array. Only fields with an active override that
 * changes the effective value are emitted; for those, the ordinary effective
 * demo field is omitted by the caller (see applyDemoOverridesToStatRow).
 */
export function serializeDemoOverrides(
  playerId: string,
  overrides: PlayerDemoOverrides,
  parserInflicted: number | null,
  parserTaken: number | null,
): DemolitionOverrideEntry[] {
  const out: DemolitionOverrideEntry[] = [];
  if (hasFieldOverride(overrides.demolitions_inflicted, parserInflicted)) {
    const e: DemolitionOverrideEntry = {
      player_id: playerId,
      field: "demolitions_inflicted",
      action: overrides.demolitions_inflicted.action,
      reason: overrides.demolitions_inflicted.reason.trim(),
    };
    if (
      overrides.demolitions_inflicted.action === "set" &&
      isWhole(overrides.demolitions_inflicted.value)
    )
      e.value = overrides.demolitions_inflicted.value;
    out.push(e);
  }
  if (hasFieldOverride(overrides.demolitions_taken, parserTaken)) {
    const e: DemolitionOverrideEntry = {
      player_id: playerId,
      field: "demolitions_taken",
      action: overrides.demolitions_taken.action,
      reason: overrides.demolitions_taken.reason.trim(),
    };
    if (
      overrides.demolitions_taken.action === "set" &&
      isWhole(overrides.demolitions_taken.value)
    )
      e.value = overrides.demolitions_taken.value;
    out.push(e);
  }
  return out;
}

/**
 * Apply overrides to a player_statistics row's demolition fields. For an
 * overridden field, the ordinary effective demo field is OMITTED (set to
 * undefined) so the server resolves the action; for a non-overridden field,
 * the verified parser value is kept. Returns the updated row.
 */
export function applyDemoOverridesToStatRow<
  T extends {
    demolitions_inflicted?: number | null;
    demolitions_taken?: number | null;
  },
>(
  row: T,
  overrides: PlayerDemoOverrides,
  parserInflicted: number | null,
  parserTaken: number | null,
): T {
  const next = { ...row };
  if (hasFieldOverride(overrides.demolitions_inflicted, parserInflicted)) {
    // Omit the ordinary effective field; the server resolves the override.
    delete next.demolitions_inflicted;
  } else {
    next.demolitions_inflicted = parserInflicted;
  }
  if (hasFieldOverride(overrides.demolitions_taken, parserTaken)) {
    delete next.demolitions_taken;
  } else {
    next.demolitions_taken = parserTaken;
  }
  return next;
}

/**
 * Build correction entries for `correct_game_demolitions` (saved games). Only
 * fields whose effective value differs from the latest stored value are
 * emitted, so the backend can detect stale values via expected_value/source.
 * `reset` is emitted only when the stored value differs from the parser value
 * (resetting to an already-parser value is a no-op).
 */
export function buildDemolitionCorrections(
  playerId: string,
  overrides: PlayerDemoOverrides,
  parserInflicted: number | null,
  parserTaken: number | null,
  storedInflicted: number | null,
  storedTaken: number | null,
  storedInflictedSource: DemoSource | null,
  storedTakenSource: DemoSource | null,
): DemolitionCorrectionEntry[] {
  const out: DemolitionCorrectionEntry[] = [];
  const inf = overrides.demolitions_inflicted;
  if (isOverrideActive(inf)) {
    const effective = effectiveDemoValue(inf, parserInflicted);
    if (effective !== storedInflicted || inf.action === "reset") {
      const e: DemolitionCorrectionEntry = {
        player_id: playerId,
        field: "demolitions_inflicted",
        action: inf.action,
        reason: inf.reason.trim(),
        expected_value: storedInflicted,
        expected_source: storedInflictedSource,
      };
      if (inf.action === "set" && isWhole(inf.value)) e.value = inf.value;
      out.push(e);
    }
  }
  const taken = overrides.demolitions_taken;
  if (isOverrideActive(taken)) {
    const effective = effectiveDemoValue(taken, parserTaken);
    if (effective !== storedTaken || taken.action === "reset") {
      const e: DemolitionCorrectionEntry = {
        player_id: playerId,
        field: "demolitions_taken",
        action: taken.action,
        reason: taken.reason.trim(),
        expected_value: storedTaken,
        expected_source: storedTakenSource,
      };
      if (taken.action === "set" && isWhole(taken.value)) e.value = taken.value;
      out.push(e);
    }
  }
  return out;
}

/** A fresh, inactive override state for a field. */
export function emptyDemoOverride(): DemoOverrideState {
  return { action: "reset", value: null, reason: "" };
}

/** A fresh, inactive override pair for a player. */
export function emptyPlayerDemoOverrides(): PlayerDemoOverrides {
  return {
    demolitions_inflicted: emptyDemoOverride(),
    demolitions_taken: emptyDemoOverride(),
  };
}
