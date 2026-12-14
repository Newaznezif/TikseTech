-- TIKSE TECH AletCloud PostgreSQL baseline schema.
-- Target: PostgreSQL 17. Apply only to the NEW AletCloud database.
-- This file intentionally does not create Supabase auth/storage schemas, RLS
-- policies, or provider-specific functions. Authorization belongs in the
-- server-only application layer; private file storage is migrated separately.
-- Existing Supabase UUID auth IDs are stored as text so they remain compatible
-- with Better Auth's string user IDs during the staged identity migration.

BEGIN;

CREATE TABLE IF NOT EXISTS public.program_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.programs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  category text NOT NULL,
  short_description text NOT NULL,
  description text NOT NULL,
  duration text NOT NULL,
  difficulty text NOT NULL CHECK (difficulty IN ('Beginner', 'Intermediate', 'Advanced')),
  delivery_mode text NOT NULL DEFAULT 'REMOTE' CHECK (delivery_mode = 'REMOTE'),
  eligibility text NOT NULL DEFAULT 'WORLDWIDE' CHECK (eligibility = 'WORLDWIDE'),
  start_date date NOT NULL,
  end_date date NOT NULL,
  application_deadline date NOT NULL,
  available_seats integer NOT NULL DEFAULT 0 CHECK (available_seats >= 0),
  current_participants integer NOT NULL DEFAULT 0 CHECK (current_participants >= 0),
  status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'OPEN', 'CLOSED', 'IN_PROGRESS', 'COMPLETED', 'ARCHIVED')),
  skills jsonb NOT NULL DEFAULT '[]'::jsonb,
  learning_outcomes jsonb NOT NULL DEFAULT '[]'::jsonb,
  requirements jsonb NOT NULL DEFAULT '[]'::jsonb,
  application_questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  community_url text,
  community_platform text CHECK (community_platform IN ('DISCORD', 'WHATSAPP', 'TELEGRAM', 'OTHER')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id text UNIQUE,
  full_name text NOT NULL,
  username text,
  email text NOT NULL UNIQUE,
  role text NOT NULL DEFAULT 'PARTICIPANT' CHECK (role IN ('PARTICIPANT', 'MENTOR', 'ADMIN', 'SUPER_ADMIN')),
  country text,
  timezone text,
  profile_photo text,
  short_bio text,
  skills jsonb NOT NULL DEFAULT '[]'::jsonb,
  education text,
  experience text,
  github text,
  linkedin text,
  portfolio text,
  website text,
  participant_number text UNIQUE DEFAULT ('TT-P-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  account_status text NOT NULL DEFAULT 'ACTIVE' CHECK (account_status IN ('ACTIVE', 'SUSPENDED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid NOT NULL REFERENCES public.programs(id) ON DELETE CASCADE,
  applicant_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  full_name text NOT NULL,
  email text NOT NULL,
  country text NOT NULL,
  timezone text NOT NULL,
  education text NOT NULL,
  experience text NOT NULL,
  skills jsonb NOT NULL DEFAULT '[]'::jsonb,
  motivation text NOT NULL,
  github text,
  linkedin text,
  portfolio text,
  availability text DEFAULT 'SELF_PACED',
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED', 'UNDER_REVIEW', 'SHORTLISTED', 'ACCEPTED', 'WAITLISTED', 'REJECTED', 'WITHDRAWN')),
  admin_feedback text,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (program_id, applicant_id)
);

CREATE TABLE IF NOT EXISTS public.cohorts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid NOT NULL REFERENCES public.programs(id) ON DELETE CASCADE,
  name text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  capacity integer NOT NULL CHECK (capacity > 0),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'CLOSED', 'ARCHIVED')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid NOT NULL REFERENCES public.programs(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  cohort_id uuid REFERENCES public.cohorts(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'ENROLLED' CHECK (status IN ('ENROLLED', 'ACTIVE', 'COMPLETED', 'DID_NOT_COMPLETE')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (program_id, participant_id)
);

CREATE TABLE IF NOT EXISTS public.completion_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid NOT NULL REFERENCES public.programs(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'COMPLETED' CHECK (status IN ('COMPLETED', 'DID_NOT_COMPLETE', 'PENDING')),
  completed_at timestamptz NOT NULL DEFAULT now(),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.certificates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  certificate_number text NOT NULL UNIQUE,
  verification_code text NOT NULL UNIQUE,
  participant_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.programs(id) ON DELETE CASCADE,
  cohort_id uuid REFERENCES public.cohorts(id) ON DELETE SET NULL,
  certificate_title text NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REVOKED')),
  pdf_path text,
  verification_url text,
  revoked_at timestamptz,
  revocation_reason text,
  revoked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT certificates_participant_program_unique UNIQUE (participant_id, program_id)
);

CREATE TABLE IF NOT EXISTS public.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  message text NOT NULL,
  author_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
  note text NOT NULL,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text,
  timestamp timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS public.challenge_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid NOT NULL REFERENCES public.programs(id) ON DELETE CASCADE,
  title text NOT NULL,
  field text NOT NULL,
  description text,
  file_path text NOT NULL UNIQUE,
  original_file_name text NOT NULL,
  mime_type text NOT NULL DEFAULT 'application/pdf' CHECK (mime_type = 'application/pdf'),
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760),
  is_published boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.assignment_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_id uuid NOT NULL REFERENCES public.challenge_documents(id) ON DELETE CASCADE,
  program_id uuid NOT NULL REFERENCES public.programs(id) ON DELETE CASCADE,
  applicant_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  file_path text NOT NULL UNIQUE,
  original_file_name text NOT NULL,
  mime_type text NOT NULL,
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760),
  submission_note text,
  status text NOT NULL DEFAULT 'SUBMITTED' CHECK (status IN ('SUBMITTED', 'UNDER_REVIEW', 'NEEDS_REVISION', 'ACCEPTED', 'REJECTED')),
  score numeric(5,2) CHECK (score IS NULL OR score >= 0),
  max_score numeric(5,2) NOT NULL DEFAULT 100 CHECK (max_score > 0),
  feedback text,
  reviewer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assignment_score_within_max CHECK (score IS NULL OR score <= max_score)
);

CREATE TABLE IF NOT EXISTS public.certificate_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id uuid NOT NULL UNIQUE REFERENCES public.programs(id) ON DELETE CASCADE,
  template_name text NOT NULL DEFAULT 'TIKSE TECH Classic',
  certificate_title text NOT NULL DEFAULT 'Certificate of Completion',
  subtitle text NOT NULL DEFAULT 'This certificate is proudly presented to',
  issuer_name text NOT NULL DEFAULT 'TIKSE TECH',
  signer_name text NOT NULL,
  signer_title text NOT NULL DEFAULT 'Authorized Signatory',
  signature_text text NOT NULL,
  primary_color text NOT NULL DEFAULT '#123b68' CHECK (primary_color ~ '^#[0-9A-Fa-f]{6}$'),
  accent_color text NOT NULL DEFAULT '#c49a45' CHECK (accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  show_on_homepage boolean NOT NULL DEFAULT true,
  signature_image_path text,
  stamp_image_path text,
  frame_style text NOT NULL DEFAULT 'classic' CHECK (frame_style IN ('classic', 'minimal', 'ornate', 'modern', 'academic')),
  tikse_logo_path text,
  partner_logo_paths jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(partner_logo_paths) = 'array'),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text NOT NULL,
  link text NOT NULL,
  dedupe_key text NOT NULL UNIQUE,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_programs_status ON public.programs(status);
CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles(email);
CREATE INDEX IF NOT EXISTS idx_profiles_participant_number ON public.profiles(participant_number);
CREATE INDEX IF NOT EXISTS idx_applications_applicant_program ON public.applications(applicant_id, program_id);
CREATE INDEX IF NOT EXISTS idx_applications_status ON public.applications(status);
CREATE INDEX IF NOT EXISTS idx_applications_program_status ON public.applications(program_id, status);
CREATE INDEX IF NOT EXISTS idx_applications_reviewed_queue ON public.applications(status, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_enrollments_participant_program ON public.enrollments(participant_id, program_id);
CREATE INDEX IF NOT EXISTS idx_completion_records_participant_program ON public.completion_records(participant_id, program_id);
CREATE INDEX IF NOT EXISTS idx_admin_notes_application ON public.admin_notes(application_id);
CREATE INDEX IF NOT EXISTS idx_certificates_verification_code ON public.certificates(verification_code);
CREATE INDEX IF NOT EXISTS idx_certificates_participant ON public.certificates(participant_id);
CREATE INDEX IF NOT EXISTS idx_certificates_program ON public.certificates(program_id);
CREATE INDEX IF NOT EXISTS idx_challenge_documents_program ON public.challenge_documents(program_id, is_published);
CREATE INDEX IF NOT EXISTS idx_assignment_submissions_applicant ON public.assignment_submissions(applicant_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_assignment_submissions_review_queue ON public.assignment_submissions(status, submitted_at ASC);
CREATE INDEX IF NOT EXISTS idx_assignment_submissions_challenge ON public.assignment_submissions(challenge_id);
CREATE INDEX IF NOT EXISTS idx_certificate_templates_program ON public.certificate_templates(program_id);
CREATE INDEX IF NOT EXISTS idx_certificate_templates_showcase ON public.certificate_templates(show_on_homepage);
CREATE INDEX IF NOT EXISTS idx_notifications_recipient_created ON public.notifications(recipient_id, created_at DESC);

-- Preserve the existing certificate-issued notification behavior and dedupe key.
CREATE OR REPLACE FUNCTION public.notify_certificate_issued()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  INSERT INTO public.notifications (recipient_id, title, message, link, dedupe_key, created_at)
  VALUES (
    NEW.participant_id,
    'Certificate issued',
    'Congratulations! Your certificate has been issued. You can now view and download it from your profile.',
    '/certificates/verify/' || NEW.verification_code,
    'certificate:' || NEW.id::text || ':issued',
    COALESCE(NEW.issued_at, now())
  )
  ON CONFLICT (dedupe_key) DO NOTHING;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS certificates_notify_issued ON public.certificates;
CREATE TRIGGER certificates_notify_issued
AFTER INSERT ON public.certificates
FOR EACH ROW EXECUTE FUNCTION public.notify_certificate_issued();

-- This schema is intended for a private, server-only database connection.
-- Do not grant application tables to anon/public roles or expose them through a
-- browser API. Add a least-privilege runtime DB role before production cutover.

COMMIT;
