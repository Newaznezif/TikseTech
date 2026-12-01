BEGIN;

ALTER TABLE public.certificate_templates
  ADD COLUMN IF NOT EXISTS frame_style text NOT NULL DEFAULT 'classic',
  ADD COLUMN IF NOT EXISTS tikse_logo_path text,
  ADD COLUMN IF NOT EXISTS partner_logo_paths jsonb NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.certificate_templates
  DROP CONSTRAINT IF EXISTS certificate_templates_frame_style_check;
ALTER TABLE public.certificate_templates
  ADD CONSTRAINT certificate_templates_frame_style_check
  CHECK (frame_style IN ('classic', 'minimal', 'ornate', 'modern', 'academic'));

ALTER TABLE public.certificate_templates
  DROP CONSTRAINT IF EXISTS certificate_templates_partner_logo_paths_array_check;
ALTER TABLE public.certificate_templates
  ADD CONSTRAINT certificate_templates_partner_logo_paths_array_check
  CHECK (jsonb_typeof(partner_logo_paths) = 'array');

COMMIT;
