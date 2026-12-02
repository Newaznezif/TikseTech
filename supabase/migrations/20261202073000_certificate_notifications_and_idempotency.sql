BEGIN;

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

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.notifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.notifications TO authenticated;
GRANT UPDATE (read_at) ON public.notifications TO authenticated;

DROP POLICY IF EXISTS "notifications: recipients read own" ON public.notifications;
CREATE POLICY "notifications: recipients read own"
ON public.notifications FOR SELECT TO authenticated
USING (recipient_id = (SELECT public.current_profile_id()));

DROP POLICY IF EXISTS "notifications: recipients mark own read" ON public.notifications;
CREATE POLICY "notifications: recipients mark own read"
ON public.notifications FOR UPDATE TO authenticated
USING (recipient_id = (SELECT public.current_profile_id()))
WITH CHECK (recipient_id = (SELECT public.current_profile_id()));

CREATE INDEX IF NOT EXISTS notifications_recipient_created_idx
ON public.notifications (recipient_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS certificates_participant_program_unique
ON public.certificates (participant_id, program_id);

CREATE OR REPLACE FUNCTION public.notify_certificate_issued()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.notifications (
        recipient_id, title, message, link, dedupe_key, created_at
    ) VALUES (
        NEW.participant_id,
        'Certificate issued',
        'Congratulations! Your certificate has been issued. You can now view and download it from your profile.',
        '/dashboard/certificates',
        'certificate:' || NEW.id::text || ':issued',
        COALESCE(NEW.issued_at, pg_catalog.now())
    )
    ON CONFLICT (dedupe_key) DO NOTHING;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_certificate_issued() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS certificates_notify_issued ON public.certificates;
CREATE TRIGGER certificates_notify_issued
AFTER INSERT ON public.certificates
FOR EACH ROW EXECUTE FUNCTION public.notify_certificate_issued();

COMMIT;