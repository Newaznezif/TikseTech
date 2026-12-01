BEGIN;

-- Certificate signature and seal files are private. Only authenticated
-- administrators may upload, replace, list, read, or remove these assets.
DROP POLICY IF EXISTS "certificate assets: admins manage" ON storage.objects;
CREATE POLICY "certificate assets: admins manage"
ON storage.objects
FOR ALL
TO authenticated
USING (
  bucket_id = 'certificate-assets'
  AND public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN'])
)
WITH CHECK (
  bucket_id = 'certificate-assets'
  AND public.user_has_role(ARRAY['ADMIN', 'SUPER_ADMIN'])
);

COMMIT;
