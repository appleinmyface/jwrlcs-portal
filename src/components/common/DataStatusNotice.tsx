import { AlertTriangle } from "lucide-react";

interface DataStatusNoticeProps {
  /** True when Supabase was configured but a read failed (fell back to CSV). */
  degraded?: boolean;
}

/**
 * Restrained, non-technical data-status banner. Only shown when the live
 * database was configured but temporarily unavailable, so visitors understand
 * they may be seeing cached data. Never exposes API keys or raw errors.
 */
export default function DataStatusNotice({ degraded }: DataStatusNoticeProps) {
  if (!degraded) return null;
  return (
    <div
      role="status"
      className="mb-4 flex items-start gap-2.5 rounded-lg border border-warning/25 bg-warning/5 px-3.5 py-2.5"
    >
      <AlertTriangle
        className="mt-0.5 h-4 w-4 shrink-0 text-warning"
        aria-hidden="true"
      />
      <p className="text-xs text-secondary">
        Showing the latest available league information. Some details may
        refresh shortly.
      </p>
    </div>
  );
}
