/**
 * Admin mutation helpers + audit logging.
 *
 * Every create/update/publish/unpublish/delete action records an audit entry.
 * A database trigger also writes audit records server-side, but we write a
 * client-side entry too so the audit log is populated even when the trigger
 * is not present (e.g. partial migration). Both rely on RLS to ensure only
 * admins can insert audit rows.
 */
import { getSupabaseClient } from "./client";
import { isSupabaseConfigured } from "./config";

export type AuditAction =
  "create" | "update" | "publish" | "unpublish" | "delete" | "import";

export interface AuditInput {
  action: AuditAction;
  entity_type: string;
  entity_id?: string;
  before_data?: Record<string, unknown> | null;
  after_data?: Record<string, unknown> | null;
}

export async function writeAudit(entry: AuditInput): Promise<void> {
  if (!isSupabaseConfigured) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { data } = await supabase.auth.getUser();
  const admin_user_id = data.user?.id;
  if (!admin_user_id) return;
  await supabase.from("admin_audit_log").insert({
    admin_user_id,
    action: entry.action,
    entity_type: entry.entity_type,
    entity_id: entry.entity_id ?? null,
    before_data: entry.before_data ?? null,
    after_data: entry.after_data ?? null,
  });
}

/** Generic upsert helper that writes an audit entry on success. */
export async function upsertRecord(
  table: string,
  row: Record<string, unknown>,
  options: { onConflict?: string; audit?: AuditInput } = {},
): Promise<{ error: string | null; data: Record<string, unknown> | null }> {
  if (!isSupabaseConfigured)
    return { error: "Database is not configured.", data: null };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured.", data: null };
  const { data, error } = await supabase
    .from(table)
    .upsert(row, { onConflict: options.onConflict })
    .select()
    .single();
  if (error) return { error: error.message, data: null };
  if (options.audit) await writeAudit(options.audit);
  return { error: null, data: (data as Record<string, unknown>) ?? null };
}

/** Generic delete helper with audit. */
export async function deleteRecord(
  table: string,
  id: string,
  audit?: Omit<AuditInput, "action">,
): Promise<{ error: string | null }> {
  if (!isSupabaseConfigured) return { error: "Database is not configured." };
  const supabase = getSupabaseClient();
  if (!supabase) return { error: "Database is not configured." };
  const { error } = await supabase.from(table).delete().eq("id", id);
  if (error) return { error: error.message };
  if (audit) await writeAudit({ action: "delete", ...audit });
  return { error: null };
}
