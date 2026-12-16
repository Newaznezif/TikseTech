# AletCloud migration execution runbook

**Status:** scripts and application adapters are prepared on `migration/aletcloud-postgres-auth`. No production cutover or live-data import has been performed.

## Current safety state

- Production remains on `main` and continues to use Supabase.
- The AletCloud PostgreSQL database has been created but has not received application data.
- The database is private-network only. Run migration commands from an AletCloud runtime that can reach its internal database hostname; do not run them from GitHub-hosted CI or an ordinary laptop.
- No AletCloud Object Storage bucket has been created or paid for. The source storage inventory is small (nine objects, approximately 1.08 MiB), but storage migration cannot run until a private S3-compatible bucket exists.
- Supabase remains the source of truth until a separately approved cutover.

## Latest Supabase source inventory (2026-12-16)

Exact SQL counts from the source project:

| Source table | Rows |
| --- | ---: |
| `program_categories` | 0 |
| `programs` | 2 |
| `profiles` | 7 |
| `applications` | 1 |
| `cohorts` | 0 |
| `enrollments` | 0 |
| `completion_records` | 0 |
| `certificates` | 0 |
| `announcements` | 0 |
| `admin_notes` | 0 |
| `audit_logs` | 1 |
| `challenge_documents` | 1 |
| `assignment_submissions` | 0 |
| `certificate_templates` | 2 |
| `notifications` | 0 |

Authentication inventory: 6 users, all 6 email-confirmed, 4 users with password hashes, 9 identity rows (4 email and 5 Google), and no currently banned users. The 4 password hashes were previously confirmed as bcrypt cost 10; the migration script validates bcrypt format again during import.
A further aggregate check confirmed that all 6 users have at least one supported sign-in method (password or Google). Three users have both a password and Google identity; no account was found without either method.

Storage inventory: 9 private objects across the three buckets, totaling 1,134,324 bytes (approximately 1.08 MiB): 8 certificate assets, 1 challenge PDF and 0 assignment submissions.

These are pre-migration source counts, not target counts. The migration script performs exact source/target row-count checks at execution time; do not rely on this snapshot as a substitute for that verification.

Profile-to-auth mapping check: 6 of the 7 profiles have a valid `auth_user_id` link to one of the 6 Supabase Auth users. The remaining profile is an ADMIN-role profile with no auth ID and no matching auth-user email. It will be copied as an unlinked profile; the migration script will not attach it to another user by email. It cannot sign in until an administrator separately verifies and links it.

## Required private runtime variables

Set these only on an isolated migration/staging runtime first. Do not commit them to GitHub or paste them into chat.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | AletCloud PostgreSQL internal connection URL. Use the provider's TLS verification mode. |
| `DATABASE_SSL_CA` | AletCloud database CA certificate, if required by the endpoint. |
| `SUPABASE_DB_URL` | Direct PostgreSQL connection URL for the source Supabase project; this is not the public API URL. |
| `SUPABASE_URL` | Supabase project API URL, used only for Storage export. |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service-role key for private Storage downloads. Keep server-only. |
| `AWS_ENDPOINT_URL` | AletCloud S3-compatible endpoint. |
| `AWS_REGION` | Region supplied by AletCloud Object Storage. |
| `S3_BUCKET` | Name of the private AletCloud bucket. |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | AletCloud Object Storage credentials. |
| `BETTER_AUTH_SECRET` | Random secret of at least 32 characters. |
| `RESEND_API_KEY` / `EMAIL_FROM` | Verified Resend sender for email verification, password recovery and email changes. |
| `BETTER_AUTH_URL` | Base URL of the isolated migration deployment. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google OAuth credentials for the new Better Auth callback. |
| `MIGRATION_CONFIRMATION` | One-time execution confirmation value required for write runs. |

Email verification, password recovery and email-address changes are enabled only when `RESEND_API_KEY` and `EMAIL_FROM` are configured and the sender domain has been verified.

Google OAuth callback: Better Auth expects `https://<deployment-host>/api/auth/callback/google`. The app then routes the authenticated user through `/auth/complete` so PostgreSQL roles determine the correct dashboard. Add the exact isolated deployment callback to Google Cloud only when an isolated domain exists; do not replace the current production callback until the approved cutover.

## Database migration

The guarded script applies the two schema files, requires all target tables to be empty, copies the 15 public application tables, and migrates authentication identities.

- It preserves Supabase user UUIDs as Better Auth user IDs.
- It imports bcrypt password hashes into Better Auth credential accounts without exposing them in logs.
- It maps Google provider subject IDs to Google accounts.
- It imports profiles before dependent application data and verifies profile-to-auth identity links.
- It temporarily disables only the certificate-issued notification trigger during import so it does not create duplicate notifications; the trigger is re-enabled before commit.
- It does not migrate existing sessions. Users will sign in again after cutover.
- It aborts if password hashes are not bcrypt or row counts do not match.

First run a read-only connection check:

```bash
npm run migrate:supabase:db
```

Only after a verified backup, isolated runtime validation and explicit migration approval, set `MIGRATION_CONFIRMATION=MIGRATE_TIKSE_TECH_DATA_TO_ALETCLOUD` in the private runtime and run:

```bash
npm run migrate:supabase:db -- --apply
```

## Private object storage migration

The storage script copies the private Supabase buckets into one private AletCloud S3 bucket using these prefixes:

- `assignment-submissions/`
- `certificate-assets/`
- `challenge-pdfs/`

It verifies target objects before changing any PostgreSQL file paths. Uploads are retryable; database path updates are transactional. No public ACL is assigned. Download access is through short-lived signed URLs.

First run:

```bash
npm run migrate:supabase:storage
```

After the private bucket and credentials have been verified, set `MIGRATION_CONFIRMATION=MIGRATE_TIKSE_TECH_PRIVATE_STORAGE_TO_ALETCLOUD` and run:

```bash
npm run migrate:supabase:storage -- --apply
```

## Cutover gate

Do not merge this branch into `main`, change the production AletCloud app branch, remove Supabase variables, or change Google OAuth redirect URIs until all of the following are complete:

1. A restorable Supabase backup exists and the source row counts are recorded.
2. The migration has completed and every source/target table count matches.
3. All six authentication accounts, bcrypt credentials and Google identities have been verified without merging users by email alone.
4. All nine storage objects are present in the private AletCloud bucket and every database object path resolves.
5. Email verification, password recovery, Google OAuth, suspension, role enforcement, application review, assignment review, certificate issue/revocation and admin reports pass end-to-end tests.
6. A production rollback plan and a maintenance window are agreed.

The current Solo AletCloud account has one application slot, and the database is private. An isolated runtime path must be arranged before these scripts can be executed safely. Do not use the production application as a test environment.
