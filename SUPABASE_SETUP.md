# JWRLCS Admin Account Management — Supabase Setup

This guide covers the admin account system: login, password reset, and account
management (including owner-only administrator invitations).

## Already complete in the production database

The following foundation steps have already been performed in the JWRLCS
Supabase project and must **not** be repeated:

- ✅ `administrator_profiles` table created with columns:
  `user_id`, `display_name`, `administrator_role`, `is_verified`,
  `verified_at`, `disabled_at`, `created_by`, `created_at`, `updated_at`.
  Valid `administrator_role` values are `owner` and `administrator`.
- ✅ Row Level Security configured: a user reads only their own profile; a
  verified, active owner can read and update all profiles. No frontend
  INSERT/DELETE — profiles are created only by the Edge Function or manually
  in SQL.
- ✅ Audit logging configured.
- ✅ First Auth user created (`jwrl.1914@gmail.com`).
- ✅ Verified owner profile created (`administrator_role = owner`,
  `is_verified = true`).

**Do not run migrations from this project. The official JWRLCS Supabase
Foundation migrations have already been applied to production.**

## Remaining steps

### 1. Configure the Supabase Auth Site URL and redirect URL

In the Supabase dashboard, go to **Authentication → URL Configuration**:

- **Site URL:** `https://jwrlcs.vibepreview.com` (your production origin).
- **Redirect URLs:** add
  `https://jwrlcs-league.vibepreview.com/admin/reset-password` and
  `https://jwrlcs.vibepreview.com/admin/reset-password`.

This is required for password-recovery and invitation links to land on the
reset-password page.

### 2. Deploy the `invite-administrator` Edge Function

The owner-only "Invite New Administrator" feature calls the
`invite-administrator` Edge Function.

1. Install the Supabase CLI.
2. Set the server-side secrets the function needs (never in client code):

   ```
   supabase secrets set SUPABASE_URL=https://dmaektzfbndubmbrbfjq.supabase.co
   supabase secrets set SUPABASE_SERVICE_ROLE_KEY=eyJ...   # service-role key
   supabase secrets set SUPABASE_ANON_KEY=sb_publishable_jfZMUCTz5q9uVBSRCjjJSA_IRAsOxKs
   ```

3. Deploy:

   ```
   supabase functions deploy invite-administrator
   ```

Until this is deployed, the invite form shows:
"Administrator invitations are not configured yet."

### 3. Test password recovery

1. Open `/admin/login` and click **Forgot password?**.
2. Enter the owner email and submit. A reset link is sent.
3. Open the link — it should land on `/admin/reset-password`.
4. Set a new password (≥ 12 characters) and confirm.

### 4. Test owner invitation

1. Sign in as the owner at `/admin/login`.
2. Open `/admin/account` → **Invite New Administrator**.
3. Enter a display name and email, confirm, and send.
4. The invitee receives an email linking to `/admin/reset-password`, where they
   set their own password. A new `administrator_profiles` row is created with
   `administrator_role = administrator`, `is_verified = true`,
   `verified_at = now`, `disabled_at = null`, `created_by = <owner user id>`.

### 5. Test invited administrator login

1. The invited administrator opens their reset link and sets a password.
2. They sign in at `/admin/login` and reach `/admin/account`.
3. They can change their own password but do **not** see the invite section
   (owner-only).

## Frontend configuration

The frontend uses only these publishable values (safe for the browser):

```
https://dmaektzfbndubmbrbfjq.supabase.co
sb_publishable_jfZMUCTz5q9uVBSRCjjJSA_IRAsOxKs
```

These are embedded as defaults in `src/lib/supabase/config.ts` and may be
overridden by `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` env vars or
the `window.__JWRLCS_CONFIG__` runtime object (`public/runtime-config.example.js`).

**Never** place a service-role key, database password, or Auth password in
frontend code, runtime configuration, documentation, logs, or Git. The
service-role key lives only in the Edge Function's server-side environment.

## Row Level Security summary

- `administrator_profiles`: a user can read **only their own** row; a verified,
  active **owner** can read and update all rows. No frontend INSERT/DELETE —
  profiles are created only by the Edge Function (service-role) or manually in
  SQL.

## Files

- `supabase/functions/invite-administrator/index.ts`
- `src/lib/supabase/accounts.ts`
- `src/lib/supabase/auth.ts`
- `src/lib/supabase/config.ts` (publishable defaults)
- `src/components/admin/AdminLayout.tsx`
- `src/components/admin/PasswordInput.tsx`
- `src/pages/admin/AdminLogin.tsx`
- `src/pages/admin/AdminResetPassword.tsx`
- `src/pages/admin/AdminAccount.tsx`
