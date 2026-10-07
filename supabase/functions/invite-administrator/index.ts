// ============================================================================
// JWRLCS Edge Function: invite-administrator
// ----------------------------------------------------------------------------
// Invites a new administrator by email. Only a verified, active OWNER may
// call this function.
//
// Flow:
//   1. Accept POST only.
//   2. Validate the caller's Supabase bearer token.
//   3. Load the caller's administrator_profiles row.
//   4. Require a verified, active owner.
//   5. Validate + normalize the submitted email and display name.
//   6. Read privileged credentials ONLY from server-side env vars.
//   7. Call auth.admin.inviteUserByEmail() with a redirect to the
//      reset-password page.
//   8. Create the new administrator_profiles row (administrator_role =
//      administrator, is_verified = true, verified_at = now, disabled_at =
//      null, created_by = owner's user id).
//   9. If creating the profile fails, delete the newly invited Auth user.
//  10. Never return keys, tokens, passwords, or sensitive error details.
//  11. Permit requests from the JWRLCS website domain only (CORS).
//
// Deploy in Supabase: supabase functions deploy invite-administrator
// Required Supabase project env vars (set in the dashboard, NEVER in client):
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY
// ============================================================================

const ALLOWED_ORIGINS = [
  "https://jwrlcs-league.vibepreview.com",
  "https://jwrlcs.vibepreview.com",
  "http://localhost:5173",
];

const RESET_REDIRECT =
  "https://jwrlcs-league.vibepreview.com/admin/reset-password";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function corsHeaders(origin: string | null): Record<string, string> {
  const allow = origin && ALLOWED_ORIGINS.includes(origin) ? origin : "";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, content-type, apikey",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(
  body: unknown,
  status: number,
  origin: string | null,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...corsHeaders(origin),
    },
  });
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");

  // CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(origin) });
  }

  // POST only
  if (req.method !== "POST") {
    return json({ error: "Method not allowed." }, 405, origin);
  }

  // Origin allow-list
  if (!origin || !ALLOWED_ORIGINS.includes(origin)) {
    return json({ error: "Not allowed." }, 403, origin);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");

  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: "Server is not configured." }, 500, origin);
  }

  try {
    // ── 1. Validate the caller's bearer token ──
    const authHeader = req.headers.get("authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (!token) {
      return json({ error: "Unauthorized." }, 401, origin);
    }

    // Resolve the caller's identity using the anon key + their token.
    const meRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: anonKey ?? serviceRoleKey,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!meRes.ok) {
      return json({ error: "Unauthorized." }, 401, origin);
    }
    const me = await meRes.json();
    const callerId: string | undefined = me?.id;
    if (!callerId) {
      return json({ error: "Unauthorized." }, 401, origin);
    }

    // ── 2. Load the caller's administrator_profiles row ──
    const profRes = await fetch(
      `${supabaseUrl}/rest/v1/administrator_profiles?user_id=eq.${encodeURIComponent(
        callerId,
      )}&select=user_id,administrator_role,is_verified,verified_at,disabled_at`,
      {
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
      },
    );
    if (!profRes.ok) {
      return json({ error: "Unauthorized." }, 401, origin);
    }
    const profRows = (await profRes.json()) as Array<{
      administrator_role: string;
      is_verified: boolean;
      verified_at: string | null;
      disabled_at: string | null;
    }>;
    const profile = profRows[0];

    // ── 3. Require a verified, active owner ──
    if (
      !profile ||
      profile.administrator_role !== "owner" ||
      profile.is_verified !== true ||
      !profile.verified_at ||
      profile.disabled_at
    ) {
      return json({ error: "Unauthorized." }, 403, origin);
    }

    // ── 4. Validate + normalize the submitted email and display name ──
    const body = await req.json().catch(() => null);
    const rawEmail = typeof body?.email === "string" ? body.email.trim() : "";
    const rawName =
      typeof body?.displayName === "string" ? body.displayName.trim() : "";

    const email = rawEmail.toLowerCase();
    if (!EMAIL_RE.test(email)) {
      return json({ error: "A valid email address is required." }, 400, origin);
    }
    if (rawName.length < 1 || rawName.length > 80) {
      return json(
        { error: "A display name between 1 and 80 characters is required." },
        400,
        origin,
      );
    }

    // ── 5. Invite the user by email (service-role admin API) ──
    const inviteRes = await fetch(`${supabaseUrl}/auth/v1/invite`, {
      method: "POST",
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email,
        data: { display_name: rawName },
        redirect_to: RESET_REDIRECT,
      }),
    });

    if (!inviteRes.ok) {
      const errBody = await inviteRes.json().catch(() => ({}));
      const code = errBody?.error_code ?? errBody?.code ?? "";
      // Duplicate email / already registered.
      if (
        inviteRes.status === 422 ||
        code === "user_already_exists" ||
        code === "duplicate"
      ) {
        return json(
          { error: "An administrator with that email already exists." },
          409,
          origin,
        );
      }
      return json({ error: "Unable to send the invitation." }, 502, origin);
    }

    const invited = await inviteRes.json();
    const newUserId: string | undefined = invited?.id;

    if (!newUserId) {
      return json({ error: "Unable to send the invitation." }, 502, origin);
    }

    // ── 6. Create the administrator_profiles row ──
    const insertRes = await fetch(
      `${supabaseUrl}/rest/v1/administrator_profiles`,
      {
        method: "POST",
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          "Content-Type": "application/json",
          Prefer: "return=representation",
        },
        body: JSON.stringify({
          user_id: newUserId,
          display_name: rawName,
          administrator_role: "administrator",
          is_verified: true,
          verified_at: new Date().toISOString(),
          disabled_at: null,
          created_by: callerId,
        }),
      },
    );

    if (!insertRes.ok) {
      // ── 7. Roll back: delete the newly invited Auth user ──
      await fetch(`${supabaseUrl}/auth/v1/admin/users/${newUserId}`, {
        method: "DELETE",
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
        },
      });
      return json(
        { error: "Unable to create the administrator profile." },
        502,
        origin,
      );
    }

    // ── 8. Success — never return keys, tokens, or passwords ──
    return json(
      { ok: true, message: `Invitation sent to ${email}.` },
      200,
      origin,
    );
  } catch {
    return json({ error: "An unexpected error occurred." }, 500, origin);
  }
});
