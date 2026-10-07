/**
 * ProjectCrossingGuard — ensures the Supabase client re-initializes when
 * crossing between an Admin QA context and a public Production context.
 *
 * The Supabase client is a module-level singleton resolved once at load from
 * `getActiveProject()`. If an administrator is in QA mode inside `/admin/*`
 * and navigates to a public route (or vice-versa), the active project changes
 * but the singleton client + React Query caches would still point at the old
 * project. To prevent stale QA data from rendering on a public Production
 * page, we force a full browser reload whenever the route crosses the
 * admin/public boundary AND the resolved project would differ.
 *
 * This guard is cheap: it only acts on pathname changes and only reloads when
 * the project actually differs.
 */
import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { getActiveProject } from "@/lib/supabase/config";

function isAdminPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

export default function ProjectCrossingGuard() {
  const location = useLocation();
  // The project that was active when the current SPA session loaded.
  const loadedProjectRef = useRef<ProjectMode | null>(null);
  // The route type (admin vs public) at load time.
  const loadedIsAdminRef = useRef<boolean | null>(null);

  useEffect(() => {
    const currentProject = getActiveProject();
    const currentIsAdmin = isAdminPath(location.pathname);

    if (loadedProjectRef.current === null) {
      // First run — record the load-time state.
      loadedProjectRef.current = currentProject;
      loadedIsAdminRef.current = currentIsAdmin;
      return;
    }

    const loadedProject = loadedProjectRef.current;
    const loadedIsAdmin = loadedIsAdminRef.current;

    // If we crossed the admin/public boundary AND the project differs, reload
    // so the singleton client + caches re-initialize against the new project.
    const crossedBoundary = loadedIsAdmin !== currentIsAdmin;
    const projectDiffers = loadedProject !== currentProject;

    if (crossedBoundary && projectDiffers) {
      window.location.reload();
      return;
    }

    // Even within the same boundary type, if the project somehow differs
    // (e.g. admin toggled QA then navigated to another admin route that
    // resolves differently), reload to stay safe.
    if (projectDiffers) {
      window.location.reload();
      return;
    }

    // Update the recorded admin/public boundary as we move within the same
    // project so subsequent crossings are detected correctly.
    loadedIsAdminRef.current = currentIsAdmin;
  }, [location.pathname]);

  return null;
}

type ProjectMode = ReturnType<typeof getActiveProject>;
