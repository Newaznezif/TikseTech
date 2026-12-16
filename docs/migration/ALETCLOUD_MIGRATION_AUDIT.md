# TIKSE TECH — AletCloud PostgreSQL and Authentication Migration Audit

Date: 2026-12-16
Repository: NewazNezif/TikseTech
Production branch: main (must remain unchanged until approved)
Migration branch: migration/aletcloud-postgres-auth
Production URL: https://tikse-tech.app.aletcloud.com

## Current implementation status — 2026-12-16

The initial audit above records the original Supabase coupling. Since then, the migration branch has been refactored substantially:

- Removed the application runtime Supabase client modules `lib/supabase.ts` and `lib/supabase-server.ts`.
- Replaced the main data-access layer with PostgreSQL-backed operations in `lib/store.ts`.
- Replaced Supabase Auth session resolution with Better Auth and PostgreSQL profile/role/account-status checks.
- Added Better Auth core schema in `database/aletcloud/002_better_auth_schema.sql`, including a foreign key from `profiles.auth_user_id` to Better Auth `user.id`.
- Added bcrypt-compatible credential verification and Google provider account mapping.
- Added conditional Resend email verification, password recovery and email-change flows. Registration/recovery/email changes remain disabled unless `RESEND_API_KEY` and `EMAIL_FROM` are configured.
- Migrated the primary application/admin workflows and dashboard reads to PostgreSQL: programs, applications, enrollments, reviews, participant administration, announcements, notifications, assignments, certificate templates, issuance, verification and revocation.
- Added a private S3-compatible object-storage adapter and a storage migration script. The Supabase JS SDK remains only for the one-time private Storage export script; no Supabase runtime data/auth client remains in application routes/actions.
- Added guarded database and private-storage migration scripts plus `docs/migration/ALETCLOUD_EXECUTION_RUNBOOK.md`.
- Added CI checks for idempotent schema application, certificate notification trigger behavior, migration-script syntax, unit tests, PostgreSQL store integration tests and production build.

**CI status:** The PostgreSQL schema and application-store integration suite have passed on the migration branch. The newest commit is still undergoing CI validation; use the GitHub Actions status for the final head before merging.

**Not yet performed:** no schema has been applied to the actual AletCloud database, no Supabase rows or authentication accounts have been imported, no storage bucket has been created, and no live object has been moved. No production environment variable, Google OAuth redirect, Supabase project or production deployment has been changed.

### Verified source snapshot (2026-12-16)

- 15 public application tables: 7 profile rows, 2 programs, 1 application, 1 audit log, 1 challenge document, 2 certificate templates; all other application tables currently contain zero rows.
- Supabase Auth: 6 users, all confirmed; 4 bcrypt password hashes; 4 email identity rows and 5 Google identity rows. All 6 users have at least one password or Google sign-in method.
- Profile mapping: 6 of 7 profiles have a valid auth-user link. One ADMIN-role profile has no auth ID and no matching auth-user email; it is imported as an unlinked profile and is not attached to another account.
- Private Storage: 9 objects totaling 1,134,324 bytes (8 certificate assets, 1 challenge PDF, 0 assignment submissions).

### Remaining hard gates

1. Arrange an isolated AletCloud runtime. The current Solo account has one application slot and production auto-deploys from `main`; do not use the live app as a staging target.
2. Provision a private AletCloud S3-compatible bucket and obtain endpoint/region/credentials. No bucket was created because storage requires payment and the account balance is currently zero.
3. Configure private environment variables only on the isolated runtime: target DB URL/CA, source Supabase direct DB URL, Supabase Storage service key, S3 credentials, Better Auth secret/URL, Google OAuth credentials and Resend sender.
4. Run the database migration script in dry-run mode, then only after backup and explicit approval use its guarded `--apply` mode. Verify all row counts and profile/auth links.
5. Run the private Storage migration dry-run and then apply; verify all nine objects and every database reference.
6. End-to-end test login with imported bcrypt accounts, Google sign-in, registration and recovery (when Resend is configured), email changes, suspension, role boundaries, applications, assignments, certificates, signed downloads and audit events.
7. Obtain explicit production cutover approval. Only then change the live deployment branch/environment and Google OAuth callback. Keep Supabase available for rollback.

## Migration decisions

- Preserve existing passwords wherever technically possible.
- Keep both email/password and Google OAuth sign-in.
- Require a password reset only for accounts whose existing credential cannot be safely verified or imported.
- Keep Supabase available as the source of truth until validation and explicit cutover approval.
- Do not place database credentials in source control or client-side variables.
- AletCloud PostgreSQL is private; connect only from the AletCloud application network/VPN.
- No production environment variables or database schemas have been changed as part of this audit.

## Confirmed AletCloud target

- Managed PostgreSQL 17
- Instance/database: tiksetech
- Region: Addis Ababa
- Plan: Solo / Free
- Internal host: tiksetech-rw.db-1599.svc.cluster.local
- Port: 5432
- Database user: admin_tiksetech
- Capacity: 1 GiB SSD, up to 256 MiB memory, 250m burst CPU, 10 connections
- Public internet access: disabled
- AletCloud managed database CA is available; use TLS verification as required by provider connection guidance.
- The Solo plan has no managed backups. External encrypted backup and restore verification are mandatory before cutover.

Never add a password or complete connection string to this document.

## Current Supabase source inventory

Project ref: qmuzbdvbteuocdudhapg
Project status previously confirmed healthy; source project remains active.

### Application table counts observed on 2026-12-16

| Table | Rows |
|---|---:|
| program_categories | 0 |
| programs | 2 |
| profiles | 7 |
| applications | 1 |
| cohorts | 0 |
| enrollments | 0 |
| completion_records | 0 |
| certificates | 0 |
| announcements | 0 |
| admin_notes | 0 |
| audit_logs | 1 |
| challenge_documents | 1 |
| assignment_submissions | 0 |
| certificate_templates | 2 |
| notifications | 0 |

All 15 public application tables have RLS enabled. Counts must be rechecked at final freeze/cutover; these are a snapshot, not a guarantee of current counts.

### Supabase Auth snapshot

- Auth users: 6
- Email-confirmed users: 6
- Users with a non-empty password hash: 4
- Existing password hashes have prefix `$2a$10$` (bcrypt format/cost 10); hashes themselves were not retrieved or stored in this audit.
- Email identities: 4
- Google identities: 5
- No currently banned users observed.
- No soft-deleted users observed.

Password preservation is technically plausible because the source hashes are bcrypt, but it is not yet proven. The target auth library must support custom password verification and hash migration. A compatibility test using a controlled test account is required before importing production credentials. Never log or expose hashes.

Identity counts are provider identity rows and may overlap across users; they are not a count of unique people.

### Supabase Storage buckets

All three buckets are private:

- `assignment-submissions`: 10 MiB maximum; PDF, ZIP, text, DOCX.
- `certificate-assets`: 2 MiB maximum; PNG, JPEG, WebP.
- `challenge-pdfs`: 10 MiB maximum; PDF.

A read-only inventory completed on 2026-12-16: 0 objects in `assignment-submissions`, 8 objects / 1,011,920 bytes in `certificate-assets`, and 1 object / 122,404 bytes in `challenge-pdfs` (9 objects / 1,134,324 bytes total). All buckets are private. Object migration remains pending; database migration alone does not move files.

### Supabase migrations and database features

The live migration history includes schema, challenge/submission, role-helper, application-review, certificate-template/asset, notifications, and certificate verification migrations. The source has several Supabase-specific extensions and services. Do not blindly copy all installed extensions or Supabase system schemas. Rebuild only the PostgreSQL features actually required by application code.

## Repository audit findings (initial audit, 2026-12-14)

Stack: Next.js 15, React 19, TypeScript. Production app is deployed on AletCloud and auto-deploys from GitHub main.

Direct Supabase coupling exists in:

- `lib/supabase.ts`: browser/admin Supabase clients and production/local-store selection.
- `lib/supabase-server.ts`: Supabase SSR client and cookie integration.
- `lib/session.ts`: production identity and role lookup through Supabase Auth and profiles; local signed-cookie session is dev/test only.
- `lib/store.ts`: main data-access layer uses Supabase queries across programs, profiles, applications, enrollments, certificates, templates, notifications, and related records.
- `actions/auth.ts`: signup, password login, signout, password update/reset, Google OAuth.
- `actions/admin-account.ts`: admin profile and password/email management with Supabase Auth.
- `actions/participants.ts`: profile/account status and Supabase admin user suspension/update.
- `actions/assignments.ts`: challenge and assignment data plus private Supabase Storage uploads/downloads.
- `actions/certificates.ts`: certificate templates/assets, issuance and notification-related data.
- `actions/announcements.ts`, `actions/application-review.ts`, `actions/notifications.ts`, `actions/profile.ts`, `actions/programs.ts`: direct database operations.
- `app/auth/callback/route.ts` and `app/auth/confirm/route.ts`: Supabase OAuth/email/recovery callback behavior.
- `middleware.ts`: Supabase session refresh.
- `components/auth/social-auth-buttons.tsx` and login/register/recovery screens need provider and redirect review.

Supabase SDK dependencies are present in package.json: `@supabase/ssr` and `@supabase/supabase-js`.

Important: some operations are implemented directly in server actions rather than only through `lib/store.ts`. Replacing the store alone will not complete migration. Authorization and role checks must be audited for every server action and route.

## Target architecture (implementation staged; production validation pending)

- AletCloud managed PostgreSQL for application data and auth tables.
- Server-only PostgreSQL access through a supported Node PostgreSQL driver and a connection pool sized conservatively for the 10-connection Solo limit.
- Better Auth or another self-hosted auth layer only after validating current Next.js compatibility, Google OAuth callback support, custom bcrypt verification, email verification, password reset, and account-linking behavior.
- Server-side authorization on every protected action/route. Browser clients must never receive database credentials.
- AletCloud Object Storage for private files, using signed access URLs or authenticated server-mediated downloads.
- Existing Resend integration can be evaluated for transactional email delivery; credentials remain server-side.
- Independent encrypted backups, restore drills, and monitoring because Solo has no managed backups.

The migration-branch implementation is now staged as described in the current-status section below. It is not yet deployed to an isolated AletCloud runtime or production.

## Required migration sequence

1. Complete source audit: all schema objects, RLS policies, functions/triggers, indexes, auth metadata/identities, storage objects/policies, and every application Supabase call site.
2. Validate AletCloud database connectivity from the AletCloud app network without exposing the DB publicly.
3. Build a schema migration for the 15 application tables, constraints, indexes, functions/triggers that are genuinely needed, and safe server-side authorization. Do not copy Supabase RLS assumptions unchanged.
4. Build a repeatable, encrypted data export/import process. Preserve UUIDs and timestamps; verify row counts and referential integrity.
5. Validate bcrypt password compatibility with a test account. Map email and Google identities without duplicate or incorrectly linked accounts. Preserve provider subject IDs where supported. Reconfigure Google OAuth callback URI only at planned cutover.
6. Migrate private storage objects and preserve/update every referenced object path.
7. Refactor all data access, server actions, middleware, callback routes, account management, email flows, and admin functions.
8. Test build, unit tests, registration, login, logout, reset, verification, Google OAuth, role boundaries, suspension, programs, applications, reviews, assignments, certificates, notifications, file access, and audit logging.
9. Run final source freeze, export, import, compare counts and hashes/checksums, backup target, and obtain user approval.
10. Cut over production environment variables and OAuth callback configuration. Keep Supabase intact and available for rollback until acceptance.

## Explicit safety gates

- No direct production database writes have been performed by this audit.
- No Supabase project has been paused, deleted, or modified.
- No AletCloud database credentials have been placed in GitHub.
- No production environment variables have been removed or replaced.
- Do not merge this branch or switch the live app until the user explicitly approves after staging verification.


## Additional authentication compatibility findings

The live source snapshot reports 6 Auth users, 6 email-confirmed users, 4 users with non-empty password hashes, and 4 email / 5 Google identity rows. The four password hashes have the bcrypt `$2a$10$` prefix; no hash values were retrieved. Better Auth documents custom password `hash` and `verify` functions, so the migration can use bcrypt compatibility rather than switching existing credentials to Better Auth's default scrypt format. New and reset passwords can also continue using bcrypt until a separate controlled hash-upgrade policy is introduced.

Better Auth's Google account model can store the original Google provider subject as the provider account ID. The migration must map each existing Supabase Google identity to the corresponding Better Auth user by stable Supabase user ID and Google provider subject, not by email alone. Do not automatically merge distinct Supabase users just because their email values appear similar. Preserve identity records and verified-email state; re-consent may be required if old OAuth tokens are expired or unusable.

References reviewed on 2026-12-14:
- Better Auth Email & Password: https://better-auth.com/docs/authentication/email-password
- Better Auth Google provider: https://better-auth.com/docs/authentication/google
- Better Auth account linking: https://better-auth.com/docs/concepts/users-accounts

## Data-count consistency note

The Supabase table metadata tool's displayed row estimates/counts differed from direct SQL COUNT(*) results in the same audit session. The SQL COUNT(*) snapshot is used in the inventory table above. Re-run exact COUNT(*) queries immediately before export and after import; never use metadata row estimates as the migration acceptance test.


## Fresh storage inventory — 2026-12-16

A read-only SQL inventory of `storage.objects` and `storage.buckets` was completed:

| Private bucket | Objects | Stored bytes | Approx. size |
|---|---:|---:|---:|
| assignment-submissions | 0 | 0 | 0 B |
| certificate-assets | 8 | 1,011,920 | 0.965 MiB |
| challenge-pdfs | 1 | 122,404 | 0.117 MiB |
| **Total** | **9** | **1,134,324** | **1.082 MiB** |

All three source buckets are private. The current measured object payload is approximately 1.08 MiB, far below AletCloud's smallest 5 GB tier. This is only the current inventory; future uploads and object metadata may increase usage. The user confirmed AletCloud requires payment before bucket creation, so no bucket has been purchased or created. Storage migration is deferred until the application adapter is ready and the service's S3 endpoint, credentials, TLS, signed URL behavior, and cost are validated.

## Fresh source schema and security inventory — 2026-12-14

A read-only catalog snapshot was taken for all 15 public application tables, including column types/defaults/nullability, indexes, constraints, RLS policies, public routines, and triggers. The inventory confirms the existing policies depend on Supabase-specific identity helpers such as `auth.uid()`, `current_profile_id()`, and `user_has_role()`. These policies cannot be copied verbatim to AletCloud PostgreSQL. Equivalent authorization must be implemented and tested in server-side application code (or in a deliberately designed target-side security layer) before the application uses the new database.

The source has a certificate-issued trigger that inserts a deduplicated notification. It also has application-review workflow logic that updates the application, creates an enrollment when accepted, and records an audit event. These behaviors must be retained in the target implementation; moving tables alone would silently lose business logic.

The Supabase extension inventory contains many provider-installed extensions that are not necessarily application dependencies. Only extensions and routines proven necessary by the application code should be considered for the AletCloud target. The target's PostgreSQL 17 compatibility does not imply every Supabase extension is installed or supported.

The exact SQL count snapshot was re-run:
- 15 public application tables
- 6 Auth users (all 6 email-confirmed; 4 with non-empty password hashes)
- 4 email identity rows and 5 Google identity rows
- Public table row counts remain as listed above: programs 2, profiles 7, applications 1, audit_logs 1, challenge_documents 1, certificate_templates 2; all other listed tables 0.

No source data, schema, policies, storage objects, or Auth records were changed by these read-only checks.


## Application integration map — implementation review

A second source review inspected the current migration-branch versions of the central data and action modules. This confirms the migration must be performed across the whole server-side application, not by replacing one database client.

| Area | Existing integration | Required target work |
|---|---|---|
| `lib/store.ts` | 42 KB data layer; reads/writes programs, profiles, applications, enrollments, certificates, certificate templates, and admin notes | Replace query implementation with typed PostgreSQL repository methods while preserving the existing exported function contracts where practical |
| `actions/auth.ts` | Registration, password login, logout, user lookup, password update/reset, Google OAuth | Replace with Better Auth server/client flows; preserve redirect/error behavior and bcrypt verification |
| `lib/session.ts` | Resolves verified Supabase user and profile role; blocks suspended participants | Resolve Better Auth session, then load profile and enforce account status/role server-side |
| `middleware.ts` | Refreshes Supabase session cookies | Remove Supabase refresh; keep pathname forwarding and rely on server-side authorization for protected operations |
| `app/auth/callback/route.ts`, `app/auth/confirm/route.ts` | OAuth, email confirmation, recovery callbacks | Replace with Better Auth callback and verification routes; retain safe local redirect allowlist |
| `actions/admin-account.ts` | Profile update, email change, password change with reauthentication | Implement profile update and Better Auth account/email/password operations |
| `actions/participants.ts` | Profile updates, suspend/unsuspend via Supabase Admin Auth, audit events | Implement role-checked PostgreSQL updates and session/account revocation; retain audit logging |
| `actions/assignments.ts` | Challenge and submission DB operations plus private bucket upload/download/delete | PostgreSQL repository + deferred S3-compatible private storage adapter |
| `actions/certificates.ts` | Certificate/template DB operations, private asset upload, issuance and email | PostgreSQL repository + deferred S3-compatible private storage adapter; preserve issuance idempotency and notifications |
| `actions/announcements.ts`, `actions/notifications.ts`, `actions/profile.ts`, `actions/programs.ts` | Direct server-side data access | Convert to repository methods and preserve existing authorization/revalidation |
| `actions/application-review.ts` | Workflow entry point | Preserve atomic review, enrollment creation, and audit event as one transaction |

Observed Supabase Auth calls include signup, password sign-in, sign-out, get-user, update-user, password-reset email, Google OAuth, and admin user update/suspension. These are all migration requirements, not optional cleanup.

The source also uses private storage buckets directly in the challenge, assignment, and certificate action modules. Storage is deliberately kept behind a separate adapter so database/auth work can proceed without paying for a bucket or changing production storage.

### Implementation constraints

- The AletCloud Solo database permits 10 connections. The app's PostgreSQL pool must therefore be deliberately small and server-only; avoid per-request unbounded pools.
- Keep the database private. The application must connect from the supported AletCloud network path using provider-required TLS verification.
- Do not deploy this migration branch to the production app while its AletCloud environment variables are incomplete. Confirm a separate preview/staging deployment path before running any app-code deployment.
- No application source files have been modified yet. The work completed so far is read-only source inspection plus migration documentation on the migration branch.
