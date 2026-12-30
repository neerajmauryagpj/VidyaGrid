-- =============================================================================
-- VidyaGrid School ERP — Migration 0011: Enforce One Role Per User
-- Keeps each user's most recently assigned role, then adds UNIQUE (user_id).
-- =============================================================================

DELETE FROM public.user_roles ur
USING (
  SELECT id
  FROM (
    SELECT
      id,
      row_number() OVER (PARTITION BY user_id ORDER BY created_at DESC, id DESC) AS rn
    FROM public.user_roles
  ) ranked
  WHERE ranked.rn > 1
) dup
WHERE ur.id = dup.id;

ALTER TABLE public.user_roles
  DROP CONSTRAINT IF EXISTS uq_user_role;

ALTER TABLE public.user_roles
  ADD CONSTRAINT uq_user_roles_single_user UNIQUE (user_id);
