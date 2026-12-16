# TIKSE TECH — AletCloud Authentication Implementation Plan

Date: 2026-12-14
Status: staged foundation implemented on the migration branch; not production-ready and not switched on.

## Objective

Move authentication from Supabase Auth to a self-hosted Better Auth instance backed by the private AletCloud PostgreSQL database while preserving existing account identity, email/password access, Google sign-in, verification state, and account suspension behavior.

Production remains on Supabase until all acceptance checks pass and the owner explicitly approves cutover.

## Verified source facts

- Supabase Auth snapshot: 6 users; all 6 email-confirmed.
- Four users have non-empty bcrypt password hashes with the observed prefix `$2a$10$`.
- Identity inventory: 4 email identity rows and 5 Google identity rows. These are identity rows, not unique-user totals.
- Existing profile IDs are UUIDs; profile.auth_user_id references the Supabase Auth user UUID.
- Existing app supports email/password, Google OAuth, GitHub OAuth buttons, email verification, password reset, password change after reauthentication, admin portal checks, and participant suspension.
- The initial migration schema stores `profiles.auth_user_id` as text to preserve the original Supabase user UUID while removing the Supabase Auth foreign key.

## Target design

- Better Auth with PostgreSQL using its supported PostgreSQL adapter and a single server-side `pg.Pool`.
- Pool maximum must be deliberately low (initial target: 3) because the AletCloud Solo database allows 10 connections. Leave capacity for migrations, administrative access, and other services.
- Better Auth API route: `/api/auth/[...all]` using the Next.js App Router handler.
- Enable email/password and Google provider. Do not enable GitHub in the target until its current production use and OAuth credentials are confirmed.
- Configure a custom bcrypt password hash/verify implementation so imported bcrypt hashes can be checked. New passwords and password resets should use the same bcrypt format during the transition.
- Use a long random server-only Better Auth secret. Never expose it through `NEXT_PUBLIC_*` variables.
- Keep PostgreSQL access server-only; do not introduce browser database clients or public DB access.

## Identity migration mapping

For each source Supabase Auth user:

1. Preserve the exact Supabase Auth user UUID as the Better Auth `user.id` string. This keeps `profiles.auth_user_id` stable and avoids reassigning application profile ownership.
2. Copy the normalized email and display name without using email as the sole identity key.
3. Preserve email verification as Better Auth's verified state based on the source's confirmed timestamp.
4. For each user with a password hash, create a Better Auth credential account row with `providerId = 'credential'`, `accountId = user.id`, and the exact source bcrypt hash in the password field.
5. For each Google identity, create an account row with `providerId = 'google'`, `accountId = source provider subject ID`, and `userId = the same source Supabase user UUID`.
6. Never merge users based only on matching email strings. Resolve identity conflicts by stable source user and provider subject IDs.
7. Do not copy stale OAuth access/refresh tokens unless their use, encryption, and expiry semantics are explicitly validated. Google may require a fresh consent flow after cutover.
8. Preserve source users with no password hash as social/email-verified accounts; do not invent a password.

## Account security and application behavior

- Load the participant profile by the Better Auth user ID and enforce profile role and account status on the server.
- Keep roles in the existing `profiles` table; do not trust client-supplied roles or profile IDs.
- Reject suspended participant sessions on every protected server operation, not only at login.
- Admin portal access must require `ADMIN` or `SUPER_ADMIN` in the server-loaded profile.
- Password changes must require current-password reauthentication; password reset must use single-use expiring verification tokens and avoid account enumeration.
- Email change must require re-verification of the new address.
- Google account linking must not silently merge unrelated accounts. Require explicit provider/account linking rules and verify the source user mapping.
- Revoke sessions on password reset and account suspension.
- Preserve safe redirect allowlists; never accept arbitrary callback/redirect URLs from query parameters.

## Required validation before importing production users

- Test bcrypt verification against a controlled test hash using the exact source prefix/cost format.
- Test a successful and unsuccessful credential verification without logging hashes or passwords.
- Test Google callback and stable provider-subject mapping in an isolated environment.
- Test email verification, password reset, password change, sign-out, session expiry, suspended-user rejection, and admin-role enforcement.
- Compare the migrated auth user and account counts with a fresh source snapshot.
- Confirm no duplicate Better Auth users or provider accounts and no identity merges based solely on email.

## Cutover controls

- Keep Supabase Auth active until final cutover approval.
- Do not change Google Cloud OAuth redirect URIs yet. Add the new Better Auth callback URI only during the planned cutover window after the application endpoint and secrets are configured.
- Do not remove existing Supabase environment variables until the rollback window has ended.
- Maintain an encrypted backup of the target database and prove restore before production cutover.
- If any account cannot be mapped confidently, stop and resolve it rather than silently creating a duplicate.
- This plan does not authorize a production import, OAuth configuration change, environment-variable update, or deployment.


## Migration-branch implementation status (2026-12-16)

Implemented and committed on `migration/aletcloud-postgres-auth`:

- `database/aletcloud/002_better_auth_schema.sql`: idempotent Better Auth core tables (`user`, `session`, `account`, `verification)); IDs are text to preserve imported Supabase UUIDs.
- `lib/aletcloud-db.ts`: server-only PostgreSQL pool, max 3 connections, strict TLS certificate validation in production, optional CA supplied through `DATABASE_SSL_CA`.
- `lib/better-auth.ts`: Better Auth PostgreSQL configuration, bcrypt-compatible hash/verify, UUID generation, optional Google provider, and participant-profile creation hook.
- `app/api/auth/[...all]/route.ts`: Next.js App Router handler.
- `lib/better-auth-client.ts`: client helper.
- CI now applies both SQL migrations twice and checks the Better Auth schema, then runs tests and production build.

Important limits:

- The Better Auth route is an isolated migration foundation. Existing production actions, session resolution, Supabase Storage workflows, and data-access functions still use Supabase. No live authentication path has been switched.
- Email/password sign-up is deliberately disabled in the new Better Auth config until a transactional email provider is configured for verification and password-recovery messages. Existing verified users can be migrated and tested, but registration and recovery are not ready.
- Google sign-in is enabled only when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are supplied. These values are not present in this repository and must be configured as server-only AletCloud variables after callback testing.
- The target AletCloud database has not received either migration. The CI PostgreSQL service is disposable and is only a schema/build test.
- The app still needs the complete SQL data-access rewrite, role/suspension enforcement across every protected server action, private object-storage adapter, data export/import validation, email delivery integration, and end-to-end auth tests before cutover.
- Do not deploy this branch to the production AletCloud app: that app currently auto-deploys `main`, and its environment is still configured for Supabase.


## Current code state

- Better Auth route and PostgreSQL adapter are implemented in the migration branch.
- Profile session resolution now trusts Better Auth identity plus the PostgreSQL profile role and account status. Suspended accounts are denied; the suspension action also deletes existing Better Auth sessions.
- Email/password sign-in uses the Better Auth credential provider and custom bcrypt verification so imported Supabase bcrypt hashes can be reused.
- Google OAuth is conditional on server-side Google credentials. Imported Google identity subjects are mapped to Better Auth Google account rows.
- Registration, password recovery, email change and email verification remain closed until a transactional email provider is configured and tested.
- The migration script preserves Supabase Auth UUIDs, bcrypt hashes and Google provider subjects. Existing sessions are not migrated; users will authenticate again.
- The `profiles.auth_user_id` column is text and has a foreign key to Better Auth `user.id`.

See `docs/migration/ALETCLOUD_EXECUTION_RUNBOOK.md` for private-environment requirements and guarded migration commands.
