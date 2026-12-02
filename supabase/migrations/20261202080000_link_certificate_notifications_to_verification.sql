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
        '/certificates/verify/' || NEW.verification_code,
        'certificate:' || NEW.id::text || ':issued',
        COALESCE(NEW.issued_at, pg_catalog.now())
    )
    ON CONFLICT (dedupe_key) DO NOTHING;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_certificate_issued() FROM PUBLIC, anon, authenticated;
