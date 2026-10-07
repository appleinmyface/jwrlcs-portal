/**
 * Audit-log data layer for the admin dashboard — read-only.
 *
 * Loads audit records and maps actor_user_id to administrator display names by
 * querying administrator_profiles separately (no direct FK relationship and no
 * access to auth.users from the frontend). All reads use the authenticated
 * Supabase client and rely on existing Row Level Security policies.
 *
 * Uses the existing production tables exactly:
 *   audit_log, administrator_profiles
 *
 * The audit log is strictly read-only. No insert/update/delete is exposed.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";

export type AuditAction = "insert" | "update" | "delete";

export const AUDIT_ACTIONS: AuditAction[] = ["insert", "update", "delete"];

export interface AuditRow {
  id: string;
  actor_user_id: string | null;
  action: string;
  table_schema: string | null;
  table_name: string | null;
  record_id: string | null;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
  request_id: string | null;
  database_transaction_id: string | null;
  occurred_at: string;
}

export interface AdminProfileRef {
  user_id: string;
  display_name: string | null;
}

export interface AuditFilters {
  actorUserId?: string;
  action?: string;
  table_name?: string;
  record_id?: string;
  search?: string;
  from?: string;
  to?: string;
}

export const PAGE_SIZE = 25;

export async function fetchAdminProfiles(): Promise<{
  profiles: AdminProfileRef[];
  error: string | null;
}> {
  if (!isSupabaseConfigured)
    return { profiles: [], error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { profiles: [], error: "Database is not configured." };

  const { data, error } = await supabase
    .from("administrator_profiles")
    .select("user_id, display_name")
    .order("display_name", { ascending: true });
  if (error) return { profiles: [], error: error.message };
  return { profiles: (data as AdminProfileRef[]) ?? [], error: null };
}

export async function fetchAuditLog(
  filters: AuditFilters,
  page: number,
): Promise<{ rows: AuditRow[]; total: number; error: string | null }> {
  if (!isSupabaseConfigured)
    return { rows: [], total: 0, error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase)
    return { rows: [], total: 0, error: "Database is not configured." };

  let q = supabase
    .from("audit_log")
    .select(
      "id, actor_user_id, action, table_schema, table_name, record_id, old_values, new_values, request_id, database_transaction_id, occurred_at",
      { count: "exact" },
    )
    .order("occurred_at", { ascending: false });

  if (filters.actorUserId) q = q.eq("actor_user_id", filters.actorUserId);
  if (filters.action) q = q.eq("action", filters.action);
  if (filters.table_name) q = q.ilike("table_name", filters.table_name);
  if (filters.record_id) q = q.eq("record_id", filters.record_id);
  if (filters.from)
    q = q.gte("occurred_at", new Date(filters.from).toISOString());
  if (filters.to)
    q = q.lte("occurred_at", new Date(filters.to + "T23:59:59").toISOString());

  q = q.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

  const { data, count, error } = await q;
  if (error) return { rows: [], total: 0, error: error.message };

  let rows = (data as AuditRow[]) ?? [];

  // Client-side search across action/table/record text (server-side ilike on
  // multiple columns is awkward; keep it simple and deterministic).
  if (filters.search) {
    const s = filters.search.toLowerCase();
    rows = rows.filter((r) =>
      `${r.action} ${r.table_name ?? ""} ${r.record_id ?? ""}`
        .toLowerCase()
        .includes(s),
    );
  }

  return { rows, total: count ?? 0, error: null };
}

/** Pretty-print JSON values for expandable detail rows. */
export function formatJson(values: Record<string, unknown> | null): string {
  if (!values) return "—";
  try {
    return JSON.stringify(values, null, 2);
  } catch {
    return String(values);
  }
}
