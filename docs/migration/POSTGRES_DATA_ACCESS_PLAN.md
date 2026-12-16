# TIKSE TECH PostgreSQL data-access implementation plan

Status: design checkpoint; no production code is switched to PostgreSQL by this document.
Target branch: `migration/aletcloud-postgres-auth`.

## 1. Scope discovered in the current application

The existing `lib/store.ts` is the main data-access boundary, but it is not the only Supabase integration. The migration must cover the following surfaces:

| Existing surface | Current responsibilities | PostgreSQL replacement |
|---|---|---|
| `lib/store.ts` | Programs, profiles, applications, enrollments, completion, certificates, notes, dashboard statistics | Server-only repository modules using one shared `pg.Pool` |
| `actions/auth.ts` | Registration, password login, logout, password change/recovery, Google/GitHub OAuth | Better Auth actions and callbacks; preserve current redirects and user-facing error states |
| `lib/session.ts` | Verified identity, profile/role lookup, suspension enforcement | Better Auth session plus fresh profile/role/status lookup |
| `middleware.ts` | Supabase cookie refresh and pathname forwarding | Remove Supabase refresh; retain pathname forwarding; do not treat middleware as the authorization boundary |
| `actions/admin-account.ts` | Admin profile, verified email change, password change | Better Auth account operations plus PostgreSQL profile update |
| `actions/participants.ts` | Profile/status changes and audit event | Transactional profile/status update and audit record; revoke sessions on suspension |
| `actions/assignments.ts` | Challenge documents, submissions, review, audit, two storage buckets | PostgreSQL metadata plus private S3-compatible object storage |
| `actions/certificates.ts` | Templates/assets, completion, issuance, revocation | PostgreSQL metadata and transactional certificate workflows plus private object storage |
| `actions/application-review.ts` | Application review orchestration | One database transaction for review, enrollment/seat effects, and audit event |
| `app/auth/callback/route.ts` | OAuth/email callback, profile repair/creation, suspended-account checks, safe redirect | Better Auth callback/hooks and explicit post-auth profile provisioning |
| `app/auth/confirm/route.ts` | Recovery token verification and redirect | Better Auth password-reset flow with single-use token and allowlisted redirect |

## 2. Data-access API to preserve

The first PostgreSQL repository layer must preserve the existing exported store API so pages and server actions can be migrated incrementally:

- Programs: `listPrograms`, `getProgramBySlug`, `createProgramRecord`.
- Profiles and identity linkage: `createUserProfile`, `getProfileByEmail`, `getUserById`.
- Applications: `getApplicationsByUser`, `getApplicationsForProgram`, `createApplication`, `setApplicationStatus`.
- Enrollment and completion: `getEnrollmentForParticipant`, `canAccessProgramCommunity`, `enrollParticipant`, `markParticipantCompleted`.
- Certificates: `createCertificateForProgram`, `verifyCertificateByCode`, `revokeCertificate`.
- Administration: `getAdminStats`, `addAdminNote`.

Keep domain types and existing page-facing return shapes stable during the first adapter pass. Avoid broad UI rewrites while replacing persistence.

## 3. Transactional invariants

The following operations must be atomic; a partial success is not acceptable:

1. Application acceptance: update review status and reviewer metadata, create or reconcile enrollment, update any program capacity/participant counters, and append the audit event.
2. Assignment review: update submission status, score, feedback, reviewer and timestamp together with its audit event.
3. Certificate issuance: verify completion/eligibility, insert certificate, and create the deduplicated notification in one transaction. The database trigger in `001_application_schema.sql` preserves the notification behavior.
4. Certificate revocation: update certificate status/reason/revoker/timestamp and append audit event together.
5. Account suspension: update account status, append audit event, and revoke active sessions so an existing session cannot continue to authorize requests.

Use parameterized SQL only. Do not recreate the former Supabase service-role behavior as an unrestricted client-side API.

## 4. Authorization requirements

- Every protected server action must resolve the current authenticated user and load their profile from PostgreSQL.
- Admin-only operations must check `ADMIN` or `SUPER_ADMIN` on the server for every request.
- Participant-owned reads and writes must scope by the authenticated profile ID, not an ID supplied by the browser.
- Suspended accounts must be denied on every protected operation, including existing sessions.
- Public certificate verification and published-program discovery may remain public, but must expose only the fields required by those pages.
- Never trust role, profile ID, participant ID, or account status sent by a client component.
- Middleware may forward request metadata but must not be the only authorization control.

## 5. Storage migration boundaries

Current Supabase Storage inventory is small but must remain private:
- `certificate-assets`: 8 objects (~0.965 MiB).
- `challenge-pdfs`: 1 object (~0.117 MiB).
- `assignment-submissions`: 0 objects.

Move object bytes only after the AletCloud S3-compatible endpoint, credentials, TLS, private ACL behavior, and signed URL behavior have been tested. Store object keys in PostgreSQL, not public URLs. Preserve bucket-level file type and size constraints. Do not replace private files with public links.

## 6. Safe implementation sequence

1. Complete Better Auth and PostgreSQL dependency/lockfile setup on this branch only.
2. Add Better Auth schema using the schema generator for the pinned dependency version; test it against PostgreSQL 17 in CI.
3. Add a server-only shared connection pool and health/configuration checks; enforce a small pool because the AletCloud Solo database has a 10-connection limit.
4. Implement PostgreSQL repositories and transaction helpers while leaving the existing Supabase path intact.
5. Add automated tests for ownership, admin roles, suspension, atomic review/enrollment, notification deduplication, and certificate verification.
6. Migrate auth identity data with stable source user IDs and bcrypt verification; do not match or merge identities by email alone.
7. Validate private object storage and migrate the nine existing objects.
8. Perform a rehearsed data export/import with row counts and integrity checks.
9. Only after explicit approval, plan a maintenance-window cutover, Google OAuth callback change, environment-variable update, and rollback window.

## 7. Explicit non-goals for this checkpoint

- No changes to `main` or the live AletCloud app.
- No writes to the real AletCloud PostgreSQL database.
- No Supabase data, users, or storage objects are deleted or modified.
- No production environment variables, OAuth redirect URIs, DNS, or storage settings are changed.
- No branch is merged or deployed to production without explicit approval.


## Implementation progress (migration branch)

The PostgreSQL store and major application workflows have now been implemented:

- `lib/store.ts` uses PostgreSQL queries for program, profile, application, enrollment, completion, certificate, dashboard-statistics and verification reads/writes. JSON fields are serialized and mapped to the existing application types.
- Program and application review workflows use PostgreSQL; admission acceptance and enrollment/audit writes are transactional.
- Participant/admin profile updates, account suspension, notifications, announcements and reporting use PostgreSQL.
- Assignment and certificate workflows use PostgreSQL plus the new private S3-compatible adapter.
- Admin and participant dashboard pages, application review, participant monitoring, certificate studio, challenge library, assignment review, notification inbox and profile pages have been switched to PostgreSQL reads.
- Legacy Supabase auth callback routes are retired on this branch.

The remaining hard gates are actual isolated-runtime integration tests, source data import, private object-storage bucket provisioning, transactional email, full end-to-end testing and explicit production cutover approval.
