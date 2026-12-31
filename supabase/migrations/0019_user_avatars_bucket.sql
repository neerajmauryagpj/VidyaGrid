-- =============================================================================
-- VidyaGrid School ERP — Migration 0019: User Avatars Storage Bucket
-- =============================================================================
-- Public read bucket for profile photos (compressed <= 150 KB client-side).
-- Authenticated users may upload/update/delete only within their own folder
-- (<auth.uid()>/...), and admins with users.manage may manage any avatar.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'user-avatars',
  'user-avatars',
  true,
  524288,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 524288,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

DROP POLICY IF EXISTS storage_user_avatars_read ON storage.objects;
CREATE POLICY storage_user_avatars_read
  ON storage.objects FOR SELECT
  USING (bucket_id = 'user-avatars');

DROP POLICY IF EXISTS storage_user_avatars_insert ON storage.objects;
CREATE POLICY storage_user_avatars_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'user-avatars'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.has_permission('users.manage')
    )
  );

DROP POLICY IF EXISTS storage_user_avatars_update ON storage.objects;
CREATE POLICY storage_user_avatars_update
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'user-avatars'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.has_permission('users.manage')
    )
  )
  WITH CHECK (
    bucket_id = 'user-avatars'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.has_permission('users.manage')
    )
  );

DROP POLICY IF EXISTS storage_user_avatars_delete ON storage.objects;
CREATE POLICY storage_user_avatars_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'user-avatars'
    AND (
      (storage.foldername(name))[1] = auth.uid()::text
      OR public.has_permission('users.manage')
    )
  );
