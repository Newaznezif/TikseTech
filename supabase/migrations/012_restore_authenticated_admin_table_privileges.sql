-- Restore the SQL privileges required by authenticated administrator workflows.
-- GRANT controls table reachability; the existing RLS policies remain the row-level
-- authorization boundary. Administrator policies are explicitly scoped to authenticated
-- users because anon visitors must not execute the role-check helper while browsing
-- public program records.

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

-- Anonymous visitors can only read the public catalog.
GRANT SELECT ON TABLE public.program_categories, public.programs TO anon;

-- Scope base administrator policies to authenticated sessions. The helper itself
-- checks auth.uid() and the ADMIN/SUPER_ADMIN role in profiles.
DROP POLICY IF EXISTS "program_categories: admin manage" ON public.program_categories;
CREATE POLICY "program_categories: admin manage"
ON public.program_categories FOR ALL TO authenticated
USING (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']))
WITH CHECK (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']));

DROP POLICY IF EXISTS "programs: admin manage" ON public.programs;
CREATE POLICY "programs: admin manage"
ON public.programs FOR ALL TO authenticated
USING (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']))
WITH CHECK (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']));

DROP POLICY IF EXISTS "profiles: admin manage all" ON public.profiles;
CREATE POLICY "profiles: admin manage all"
ON public.profiles FOR ALL TO authenticated
USING (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']))
WITH CHECK (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']));

DROP POLICY IF EXISTS "applications: admin manage all" ON public.applications;
CREATE POLICY "applications: admin manage all"
ON public.applications FOR ALL TO authenticated
USING (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']))
WITH CHECK (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']));

DROP POLICY IF EXISTS "cohorts: admin manage" ON public.cohorts;
CREATE POLICY "cohorts: admin manage"
ON public.cohorts FOR ALL TO authenticated
USING (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']))
WITH CHECK (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']));

DROP POLICY IF EXISTS "enrollments: admin manage" ON public.enrollments;
CREATE POLICY "enrollments: admin manage"
ON public.enrollments FOR ALL TO authenticated
USING (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']))
WITH CHECK (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']));

DROP POLICY IF EXISTS "completion_records: admin manage" ON public.completion_records;
CREATE POLICY "completion_records: admin manage"
ON public.completion_records FOR ALL TO authenticated
USING (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']))
WITH CHECK (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']));

DROP POLICY IF EXISTS "certificates: admin manage" ON public.certificates;
CREATE POLICY "certificates: admin manage"
ON public.certificates FOR ALL TO authenticated
USING (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']))
WITH CHECK (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']));

DROP POLICY IF EXISTS "announcements: admin manage" ON public.announcements;
CREATE POLICY "announcements: admin manage"
ON public.announcements FOR ALL TO authenticated
USING (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']))
WITH CHECK (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']));

DROP POLICY IF EXISTS "admin_notes: admin manage" ON public.admin_notes;
CREATE POLICY "admin_notes: admin manage"
ON public.admin_notes FOR ALL TO authenticated
USING (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']))
WITH CHECK (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']));

DROP POLICY IF EXISTS "audit_logs: admin manage" ON public.audit_logs;
CREATE POLICY "audit_logs: admin manage"
ON public.audit_logs FOR ALL TO authenticated
USING (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']))
WITH CHECK (public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN']));

COMMIT;
