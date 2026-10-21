/**
 * DemoOverrideControl — explicit DEM/TAKEN override for one field during
 * replay review.
 *
 * Keeps the original parser value/status visible separately from the
 * effective value. Supports:
 *   - Set a nonnegative integer (including zero).
 *   - Clear to unknown (null).
 *   - Reset to parser.
 *
 * A reason is required for each submitted field action. The effective value
 * is derived from the action + the parser value. Spectator inputs stay
 * disabled and spectators are excluded from official statistics by the caller.
 *
 * The parser value/status is never mutated here — only the override state.
 */
import { RotateCcw, Eraser, Pencil } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  type DemoOverrideState,
  type DemoField,
  effectiveDemoValue,
  validateDemoOverride,
} from "@/lib/replay/demoOverrides";

export interface DemoOverrideControlProps {
  field: DemoField;
  /** Label for the field ("DEM" or "TAKEN"). */
  label: string;
  /** The original parser value (null = unavailable). */
  parserValue: number | null;
  /** The parser availability status (for the "Parser: …" caption). */
  parserStatus: string;
  state: DemoOverrideState;
  disabled?: boolean;
  onChange: (next: DemoOverrideState) => void;
}

export function DemoOverrideControl({
  field,
  label,
  parserValue,
  parserStatus,
  state,
  disabled = false,
  onChange,
}: DemoOverrideControlProps) {
  const effective = effectiveDemoValue(state, parserValue);
  const error = validateDemoOverride(state);
  const overridden = effective !== parserValue;

  return (
    <div className="space-y-1.5 rounded-md border border-border/60 bg-card-2 p-2">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-[10px] uppercase tracking-wide text-muted">
          {label} override
        </Label>
        <span
          className={`text-[10px] font-semibold ${
            overridden ? "text-gold" : "text-muted"
          }`}
          aria-label={`${label} effective value: ${
            effective === null ? "unavailable" : effective
          }`}
        >
          effective: {effective === null ? "—" : effective}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <div className="flex overflow-hidden rounded-md border border-border">
          <ActionPill
            active={state.action === "set"}
            disabled={disabled}
            onClick={() => onChange({ ...state, action: "set" })}
            icon={<Pencil className="h-3 w-3" />}
            label="Set"
          />
          <ActionPill
            active={state.action === "clear"}
            disabled={disabled}
            onClick={() => onChange({ ...state, action: "clear", value: null })}
            icon={<Eraser className="h-3 w-3" />}
            label="Clear"
          />
          <ActionPill
            active={state.action === "reset"}
            disabled={disabled}
            onClick={() => onChange({ ...state, action: "reset", value: null })}
            icon={<RotateCcw className="h-3 w-3" />}
            label="Reset"
          />
        </div>

        {state.action === "set" && (
          <Input
            type="number"
            min={0}
            step={1}
            inputMode="numeric"
            value={state.value ?? ""}
            disabled={disabled}
            onChange={(e) => {
              const n = Number(e.target.value);
              onChange({
                ...state,
                value:
                  Number.isFinite(n) && n >= 0 ? Math.floor(n) : null,
              });
            }}
            className="h-8 w-20 text-right text-sm tabular-nums"
            aria-label={`${label} value (0 or more)`}
          />
        )}
      </div>

      <Input
        type="text"
        value={state.reason}
        disabled={disabled}
        onChange={(e) => onChange({ ...state, reason: e.target.value })}
        placeholder={`Reason for ${label} ${field} override (required)`}
        className="h-8 text-xs"
        aria-label={`${label} override reason (1–2000 chars)`}
      />

      <p className="text-[10px] text-muted">
        Parser: {parserValue === null ? "—" : parserValue} ({parserStatus})
      </p>
      {error && <p className="text-[10px] text-destructive">{error}</p>}
    </div>
  );
}

function ActionPill({
  active,
  disabled,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`flex items-center gap-1 px-2 py-1 text-[11px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${
        active
          ? "bg-primary text-primary-foreground"
          : "bg-card-2 text-secondary hover:text-foreground"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}