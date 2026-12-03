/**
 * EnvironmentPanel — admin-only panel that shows the active Supabase project
 * (Production or QA Staging) and lets a verified administrator switch between
 * them. The switch is persisted to localStorage and triggers a full page
 * reload so the Supabase client, auth session, and all React Query caches
 * re-initialize against the new project.
 *
 * This panel is rendered ONLY inside the protected AdminLayout. It must never
 * appear on public pages. Only the publishable/anon key is used; no
 * service-role key is ever referenced.
 */
import { useState } from "react";
import {
  FlaskConical,
  ArrowRightLeft,
  Server,
  AlertTriangle,
} from "lucide-react";
import { isQaStaging } from "@/lib/qaEnv";
import {
  getActiveProject,
  getActiveProjectRef,
  setActiveProject,
  type ProjectMode,
} from "@/lib/supabase/config";
import { cn } from "@/lib/utils";

export default function EnvironmentPanel() {
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Only render in QA staging environments. In pure production builds with no
  // QA tooling, there is nothing to switch.
  if (!isQaStaging) return null;

  const project = getActiveProject();

  const next: ProjectMode = project === "qa" ? "production" : "qa";

  const handleConfirm = () => {
    setActiveProject(next);
    setConfirmOpen(false);
    // Full reload ensures the module-level Supabase client, auth session,
    // and all React Query caches re-initialize against the new project.
    window.location.reload();
  };

  const isProduction = project === "production";

  return (
    <div className="border-t border-sidebar-border px-4 py-4">
      <p className="section-label mb-2 px-1">Environment</p>
      <div
        className={cn(
          "rounded-lg border px-3 py-2.5",
          isProduction
            ? "border-destructive/40 bg-destructive/10"
            : "border-warning/40 bg-warning/10",
        )}
      >
        <div className="flex items-center gap-2">
          {isProduction ? (
            <AlertTriangle
              className="h-4 w-4 shrink-0 text-destructive"
              aria-hidden="true"
            />
          ) : (
            <FlaskConical
              className="h-4 w-4 shrink-0 text-warning"
              aria-hidden="true"
            />
          )}
          <span
            className={cn(
              "text-xs font-bold uppercase tracking-wide",
              isProduction ? "text-destructive" : "text-warning",
            )}
          >
            {isProduction ? "Production" : "QA Staging"}
          </span>
        </div>
        <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-muted">
          <Server className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span className="tnum">{getActiveProjectRef()}</span>
        </p>
      </div>

      <button
        type="button"
        onClick={() => setConfirmOpen(true)}
        className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-border bg-card-2 px-3 py-2 text-xs font-semibold text-foreground transition-colors hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowRightLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Switch to {isProduction ? "QA Staging" : "Production"}
      </button>

      {confirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm environment switch"
          className="fixed inset-0 z-[100000] flex items-center justify-center bg-black/70 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmOpen(false);
          }}
        >
          <div className="w-full max-w-sm rounded-xl border border-border bg-popover p-5 shadow-dialog">
            <h3 className="text-sm font-bold text-foreground">
              Switch environment?
            </h3>
            <p className="mt-2 text-xs text-secondary">
              {isProduction
                ? "You are leaving the Production database and switching this browser to QA Staging."
                : "You are returning this browser to the live Production database."}
            </p>
            <p className="mt-2 text-xs text-muted">
              The page will fully reload. All cached data and your current
              session will re-initialize against the new project.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="touch-target rounded-md border border-border bg-card-2 px-3 py-2 text-xs font-semibold text-foreground hover:border-primary/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                className={cn(
                  "touch-target rounded-md px-3 py-2 text-xs font-bold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isProduction
                    ? "bg-warning hover:bg-warning/90"
                    : "bg-destructive hover:bg-destructive/90",
                )}
              >
                Switch to {isProduction ? "QA Staging" : "Production"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
