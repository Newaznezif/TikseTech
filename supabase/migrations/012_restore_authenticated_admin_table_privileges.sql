-- Restore the SQL privileges required by authenticated administrator workflows.
-- Row-level security remains enabled and is the authorization boundary:
-- participant policies continue to limit participant access, while admin policies
-- on these tables require public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']).
--
-- GRANT alone does not bypass RLS. These grants allow the authenticated Supabase
-- session used by Next.js Server Actions and admin pages to reach the policies.

BEGIN;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
    public.program_categories,
    public.programs,
    public.profiles,
    public.applications,
    public.cohorts,
    public.enrollments,
    public.completion_records,
    public.certificates,
    public.announcements,
    public.admin_notes,
    public.audit_logs,
    public.challenge_documents,
    public.assignment_submissions,
    public.certificate_templates
TO authenticated;

-- Public program browsing remains read-only for anonymous visitors.
GRANT SELECT ON TABLE public.program_categories, public.programs TO anon;

COMMIT;
