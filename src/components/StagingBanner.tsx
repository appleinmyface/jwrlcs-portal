/**
 * StagingBanner — visible QA STAGING indicator shown at the top of the public
 * shell and admin shell when the app is running in the QA preview environment.
 *
 * Displays the current Supabase project (production or QA staging) with a
 * toggle button so the user can switch between the two projects. On toggle,
 * the selection is persisted to localStorage and the page reloads so the
 * Supabase client, auth session, and all queries re-initialize against the
 * new project.
 *
 * Hidden entirely in production (when appEnv !== "qa").
 */
import { FlaskConical, ArrowRightLeft } from "lucide-react";
import { isQaStaging, stagingProjectRef } from "@/lib/qaEnv";
import {
  getActiveProject,
  setActiveProject,
  PRODUCTION_PROJECT_REF,
  type ProjectMode,
} from "@/lib/supabase/config";

export default function StagingBanner() {
  if (!isQaStaging) return null;

  const project = getActiveProject();

  const handleToggle = () => {
    const next: ProjectMode = project === "qa" ? "production" : "qa";
    setActiveProject(next);
    // Full reload ensures the module-level Supabase client, auth session,
    // and all React Query caches re-initialize against the new project.
    window.location.reload();
  };

  return (
    <div
      role="status"
      className="flex items-center justify-between gap-2 border-b border-warning/30 bg-warning/10 px-4 py-1.5 text-xs"
    >
      <span className="flex min-w-0 items-center gap-2 font-semibold uppercase tracking-wide text-warning">
        <FlaskConical className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {project === "qa" ? (
          <span className="truncate">
            QA Staging
            {stagingProjectRef ? (
              <>
                {" · Project "}
                <span className="tnum">{stagingProjectRef}</span>
              </>
            ) : null}
          </span>
        ) : (
          <span className="truncate">
            Production
            {" · Project "}
            <span className="tnum">{PRODUCTION_PROJECT_REF}</span>
          </span>
        )}
      </span>
      <button
        type="button"
        onClick={handleToggle}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-warning/40 bg-warning/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-warning transition-colors hover:bg-warning/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ArrowRightLeft className="h-3 w-3" aria-hidden="true" />
        Switch to {project === "qa" ? "Production" : "QA Staging"}
      </button>
    </div>
  );
}
