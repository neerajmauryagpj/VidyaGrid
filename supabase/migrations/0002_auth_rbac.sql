-- =============================================================================
-- VidyaGrid School ERP — Migration 0002: Auth, Profiles, RBAC & Audit Logs
-- Identity convention (§6.3):
--   profiles.auth_user_id -> auth.users(id)
--   ALL application user_id FKs -> profiles(id)
-- =============================================================================

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  school_id uuid REFERENCES public.schools(id) ON DELETE RESTRICT,
  full_name text NOT NULL,
  email text NOT NULL,
  phone text,
  avatar_path text,
  preferred_locale text NOT NULL DEFAULT 'en',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  display_name text NOT NULL,
  description text,
  is_system boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  module text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE RESTRICT,
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_user_role UNIQUE (user_id, role_id)
);

CREATE TABLE public.role_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  effect public.permission_effect NOT NULL DEFAULT 'allow',
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_role_permission UNIQUE (role_id, permission_id)
);

CREATE TABLE public.user_permissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  permission_id uuid NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  effect public.permission_effect NOT NULL,
  reason text,
  granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_user_permission UNIQUE (user_id, permission_id)
);

CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid REFERENCES public.schools(id) ON DELETE RESTRICT,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE public.user_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  push_token text NOT NULL,
  platform text NOT NULL CHECK (platform IN ('ios', 'android', 'web')),
  device_name text,
  is_active boolean NOT NULL DEFAULT true,
  last_seen_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_user_device_token UNIQUE (user_id, push_token)
);

-- Indexes
CREATE INDEX idx_profiles_auth_user ON public.profiles(auth_user_id);
CREATE INDEX idx_profiles_school ON public.profiles(school_id);
CREATE INDEX idx_user_roles_user ON public.user_roles(user_id);
CREATE INDEX idx_user_roles_role ON public.user_roles(role_id);
CREATE INDEX idx_role_permissions_role ON public.role_permissions(role_id);
CREATE INDEX idx_user_permissions_user ON public.user_permissions(user_id);
CREATE INDEX idx_audit_logs_school_created ON public.audit_logs(school_id, created_at DESC);
CREATE INDEX idx_audit_logs_entity ON public.audit_logs(entity, entity_id);
CREATE INDEX idx_user_devices_user ON public.user_devices(user_id) WHERE is_active = true;

-- Triggers
CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_roles_updated_at BEFORE UPDATE ON public.roles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_user_devices_updated_at BEFORE UPDATE ON public.user_devices FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Authorization Helper Functions (SECURITY DEFINER, safe search_path)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_profile_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT p.id
  FROM public.profiles p
  WHERE p.auth_user_id = auth.uid()
    AND p.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.current_school_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT p.school_id
  FROM public.profiles p
  WHERE p.auth_user_id = auth.uid()
    AND p.is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.has_role(p_role_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = public.current_profile_id()
      AND r.name = p_role_name
  );
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT public.has_role('super_admin');
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT public.has_role('super_admin') OR public.has_role('school_admin');
$$;

-- Permission resolver with strict explicit DENY precedence (§4.2):
--   1. Explicit user_permissions = 'deny' -> FALSE (cannot be bypassed!)
--   2. Explicit role_permissions = 'deny' (when no user 'allow' overrides? NO: deny beats role allow!)
--   3. Explicit user_permissions = 'allow' -> TRUE (only if no user 'deny')
--   4. Super Admin -> TRUE
--   5. Any role_permissions = 'allow' -> TRUE
CREATE OR REPLACE FUNCTION public.has_permission(p_code text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_profile_id uuid := public.current_profile_id();
  v_user_effect public.permission_effect;
  v_has_role_deny boolean := false;
  v_has_role_allow boolean := false;
BEGIN
  IF v_profile_id IS NULL THEN
    RETURN false;
  END IF;

  -- Check user-level exception first
  SELECT up.effect INTO v_user_effect
  FROM public.user_permissions up
  JOIN public.permissions p ON p.id = up.permission_id
  WHERE up.user_id = v_profile_id
    AND p.code = p_code
  LIMIT 1;

  IF v_user_effect = 'deny' THEN
    RETURN false;
  END IF;

  IF public.has_role('super_admin') THEN
    RETURN true;
  END IF;

  IF v_user_effect = 'allow' THEN
    RETURN true;
  END IF;

  SELECT
    bool_or(rp.effect = 'deny'),
    bool_or(rp.effect = 'allow')
  INTO v_has_role_deny, v_has_role_allow
  FROM public.user_roles ur
  JOIN public.role_permissions rp ON rp.role_id = ur.role_id
  JOIN public.permissions p ON p.id = rp.permission_id
  WHERE ur.user_id = v_profile_id
    AND p.code = p_code;

  IF COALESCE(v_has_role_deny, false) THEN
    RETURN false;
  END IF;

  RETURN COALESCE(v_has_role_allow, false);
END;
$$;

CREATE OR REPLACE FUNCTION public.write_audit_log(
  p_action text,
  p_entity text,
  p_entity_id uuid DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_log_id uuid;
BEGIN
  INSERT INTO public.audit_logs (school_id, user_id, action, entity, entity_id, metadata)
  VALUES (public.current_school_id(), public.current_profile_id(), p_action, p_entity, p_entity_id, COALESCE(p_metadata, '{}'::jsonb))
  RETURNING id INTO v_log_id;
  RETURN v_log_id;
END;
$$;

-- Return effective role names and permission codes for the signed-in user
CREATE OR REPLACE FUNCTION public.get_my_access_context()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_profile public.profiles;
  v_roles text[];
  v_permissions text[];
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE auth_user_id = auth.uid() LIMIT 1;
  IF v_profile.id IS NULL THEN
    RETURN jsonb_build_object('profile', NULL, 'roles', '[]'::jsonb, 'permissions', '[]'::jsonb);
  END IF;

  SELECT COALESCE(array_agg(r.name ORDER BY r.name), ARRAY[]::text[])
  INTO v_roles
  FROM public.user_roles ur
  JOIN public.roles r ON r.id = ur.role_id
  WHERE ur.user_id = v_profile.id;

  SELECT COALESCE(array_agg(p.code ORDER BY p.code), ARRAY[]::text[])
  INTO v_permissions
  FROM public.permissions p
  WHERE public.has_permission(p.code);

  RETURN jsonb_build_object(
    'profile', to_jsonb(v_profile),
    'roles', to_jsonb(v_roles),
    'permissions', to_jsonb(v_permissions)
  );
END;
$$;

-- Prevent School Admin from escalating anyone to super_admin
CREATE OR REPLACE FUNCTION public.guard_user_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_role_name text;
BEGIN
  -- Allow trusted postgres/service_role operations when auth.uid() IS NULL
  IF auth.uid() IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  SELECT name INTO v_role_name
  FROM public.roles
  WHERE id = COALESCE(NEW.role_id, OLD.role_id);

  IF v_role_name = 'super_admin' AND NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Only a Super Admin may assign or revoke the super_admin role.';
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_guard_user_role_escalation
  BEFORE INSERT OR UPDATE OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.guard_user_role_escalation();

-- Auto-create profile row on auth.users signup (NO role assigned automatically!)
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_default_school_id uuid;
BEGIN
  SELECT id INTO v_default_school_id FROM public.schools WHERE is_active = true ORDER BY created_at ASC LIMIT 1;

  INSERT INTO public.profiles (auth_user_id, school_id, full_name, email, phone)
  VALUES (
    NEW.id,
    v_default_school_id,
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(COALESCE(NEW.email, 'user'), '@', 1)),
    COALESCE(NEW.email, ''),
    NEW.phone
  )
  ON CONFLICT (auth_user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

GRANT EXECUTE ON FUNCTION public.current_profile_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_school_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_permission(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_access_context() TO authenticated;
GRANT EXECUTE ON FUNCTION public.write_audit_log(text, text, uuid, jsonb) TO authenticated;
