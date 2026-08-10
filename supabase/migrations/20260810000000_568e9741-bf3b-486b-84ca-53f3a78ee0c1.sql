DROP POLICY IF EXISTS "documents storage read" ON storage.objects;
CREATE POLICY "documents storage read" ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'documents'
  AND (
    public.has_any_role(auth.uid(), ARRAY['super_admin','admin','operations_manager','hr','recruiter']::app_role[])
    OR (storage.foldername(name))[1] = auth.uid()::text
  )
);

DROP POLICY IF EXISTS "documents storage insert" ON storage.objects;
CREATE POLICY "documents storage insert" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'documents');

DROP POLICY IF EXISTS "documents storage delete" ON storage.objects;
CREATE POLICY "documents storage delete" ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'documents'
  AND public.has_any_role(auth.uid(), ARRAY['super_admin','admin','hr']::app_role[])
);