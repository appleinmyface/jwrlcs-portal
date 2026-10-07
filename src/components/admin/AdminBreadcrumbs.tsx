/**
 * AdminBreadcrumbs — accessible breadcrumb navigation for every admin page.
 *
 * Renders: Admin / [Group] / Page
 * The current page is not a link. Parent group label is shown when the route
 * belongs to a collapsible group.
 */
import { Link, useLocation } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import {
  groupLabelForPath,
  labelForPath,
} from "@/components/admin/adminNavGroups";

export default function AdminBreadcrumbs() {
  const { pathname } = useLocation();
  const groupLabel = groupLabelForPath(pathname);
  const pageLabel = labelForPath(pathname) ?? "Admin";

  return (
    <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-xs">
      <Link
        to="/admin"
        className="text-muted transition-colors hover:text-secondary"
      >
        Admin
      </Link>
      {groupLabel && (
        <>
          <ChevronRight className="h-3 w-3 text-muted" aria-hidden="true" />
          <span className="text-muted">{groupLabel}</span>
        </>
      )}
      <ChevronRight className="h-3 w-3 text-muted" aria-hidden="true" />
      <span className="font-medium text-secondary" aria-current="page">
        {pageLabel}
      </span>
    </nav>
  );
}
