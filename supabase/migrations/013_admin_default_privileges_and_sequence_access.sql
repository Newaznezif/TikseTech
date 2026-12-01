-- Keep administrator workflows functional as the schema evolves.
-- Table grants only permit the operation to reach RLS; row access remains
-- restricted by each table's policies. Do not grant anonymous write access.

BEGIN;

GRANT USAGE ON SCHEMA public TO authenticated;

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

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- Ensure future tables and sequences created by the migration owner do not
-- silently lose authenticated access. New tables must still enable RLS and
-- define least-privilege policies before they are exposed to the Data API.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO authenticated;

-- Keep public catalog browsing read-only.
GRANT SELECT ON TABLE public.program_categories, public.programs TO anon;

COMMIT;
