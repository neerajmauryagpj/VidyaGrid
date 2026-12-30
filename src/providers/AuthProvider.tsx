import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/services/supabase';
import { authService } from '@/services/api';
import { canPerform, getHomeRouteForRole, getPrimaryRole } from '@/permissions/rbac';
import type { AppRole, PermissionCode } from '@/constants';
import type { Profile } from '@/types/database';
import type { SupportedLocale } from '@/utils/i18n';

interface AuthContextValue {
  session: Session | null;
  profile: Profile | null;
  roles: AppRole[];
  activeRole: AppRole | null;
  permissions: string[];
  locale: SupportedLocale;
  isLoading: boolean;
  isAccessLoading: boolean;
  homeRoute: string;
  setActiveRole: (role: AppRole) => void;
  setLocale: (locale: SupportedLocale) => void;
  hasPermission: (code: PermissionCode | string) => boolean;
  hasRole: (role: AppRole) => boolean;
  refreshAccess: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [activeRole, setActiveRoleState] = useState<AppRole | null>(null);
  const [permissions, setPermissions] = useState<string[]>([]);
  const [locale, setLocale] = useState<SupportedLocale>('en');
  const [isLoading, setIsLoading] = useState(true);
  const [isAccessLoading, setIsAccessLoading] = useState(false);
  const loadedUserIdRef = useRef<string | null>(null);

  const loadAccess = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = Boolean(opts?.silent);
    if (!silent) setIsAccessLoading(true);
    try {
      const ctx = await authService.fetchAccessContext();
      setProfile(ctx.profile);
      setRoles(ctx.roles ?? []);
      setPermissions(ctx.permissions ?? []);
      if (ctx.profile?.auth_user_id) {
        loadedUserIdRef.current = ctx.profile.auth_user_id;
      }
      if (ctx.profile?.preferred_locale === 'hi') {
        setLocale('hi');
      }
      setActiveRoleState((prev) => {
        if (prev && ctx.roles?.includes(prev)) return prev;
        return getPrimaryRole(ctx.roles ?? []);
      });
    } catch (err) {
      console.warn('[VidyaGrid] Failed to load access context:', err);
      if (!silent) {
        setProfile(null);
        setRoles([]);
        setPermissions([]);
        setActiveRoleState(null);
      }
    } finally {
      if (!silent) setIsAccessLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      if (data.session) {
        await loadAccess({ silent: false });
      }
      if (mounted) setIsLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);

      if (!nextSession) {
        loadedUserIdRef.current = null;
        setProfile(null);
        setRoles([]);
        setPermissions([]);
        setActiveRoleState(null);
        return;
      }

      // Never flip isAccessLoading=true on token refresh or same-user background events!
      // Doing so unmounts Expo Router's <Stack> and destroys LinkingContext.
      const isSameUser = loadedUserIdRef.current === nextSession.user.id;
      if (event === 'TOKEN_REFRESHED' || isSameUser) {
        return;
      }
      void loadAccess({ silent: true });
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, [loadAccess]);

  const setActiveRole = useCallback(
    (role: AppRole) => {
      if (roles.includes(role)) {
        setActiveRoleState(role);
      }
    },
    [roles]
  );

  const hasPermission = useCallback(
    (code: PermissionCode | string) => canPerform(permissions, roles, code),
    [permissions, roles]
  );

  const hasRole = useCallback((role: AppRole) => roles.includes(role), [roles]);

  const signOut = useCallback(async () => {
    loadedUserIdRef.current = null;
    await authService.signOut();
    setSession(null);
    setProfile(null);
    setRoles([]);
    setPermissions([]);
    setActiveRoleState(null);
  }, []);

  const refreshAccess = useCallback(async () => {
    await loadAccess({ silent: true });
  }, [loadAccess]);

  const homeRoute = useMemo(() => getHomeRouteForRole(activeRole), [activeRole]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      profile,
      roles,
      activeRole,
      permissions,
      locale,
      isLoading,
      isAccessLoading,
      homeRoute,
      setActiveRole,
      setLocale,
      hasPermission,
      hasRole,
      refreshAccess,
      signOut,
    }),
    [
      session,
      profile,
      roles,
      activeRole,
      permissions,
      locale,
      isLoading,
      isAccessLoading,
      homeRoute,
      setActiveRole,
      hasPermission,
      hasRole,
      refreshAccess,
      signOut,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
