import React, { useMemo, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react-native';
import {
  usersService,
  type ManagedUserRow,
  type PermissionOption,
  type RoleWithPermissions,
  type UserPermissionOverride,
} from '@/services/api';
import { ROLE_ACCENT_COLORS, type AppRole } from '@/constants';
import { getErrorMessage } from '@/utils/format';
import { Badge, Button, EmptyState, LoadingState } from '@/components/ui';
import { BottomDrawer } from '@/components/BottomDrawer';
import { useAppToast } from '@/hooks/useAppToast';

type UserFilterMode = 'all' | 'custom' | 'allow' | 'deny' | 'inherit';

function humanizePermCode(code: string): string {
  const parts = code.split('.');
  const action = parts[parts.length - 1] ?? code;
  return action
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function UserPermissionEditorDrawer({
  user,
  userRole,
  permissions,
  overrides,
  isLoading,
  isCurrentUser,
  onRefreshAccess,
  onClose,
}: {
  user: ManagedUserRow | null;
  userRole: RoleWithPermissions | null;
  permissions: PermissionOption[];
  overrides: UserPermissionOverride[];
  isLoading: boolean;
  isCurrentUser: boolean;
  onRefreshAccess: () => Promise<void>;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const appToast = useAppToast();

  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<UserFilterMode>('all');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [localError, setLocalError] = useState<string | null>(null);
  const [busyPermId, setBusyPermId] = useState<string | null>(null);

  const overrideMap = useMemo(() => {
    const map = new Map<string, 'allow' | 'deny'>();
    for (const o of overrides) {
      map.set(o.permission_id, o.effect);
    }
    return map;
  }, [overrides]);

  const roleEffects = userRole?.permission_effects ?? {};
  const accent = userRole
    ? ROLE_ACCENT_COLORS[userRole.name as AppRole] ?? '#002776'
    : '#002776';

  // Exact RBAC precedence: User DENY -> Role DENY -> User ALLOW -> Role ALLOW
  const getEffectiveAccess = (permId: string): boolean => {
    const userEff = overrideMap.get(permId);
    const roleEff = roleEffects[permId];
    if (userEff === 'deny') return false;
    if (roleEff === 'deny') return false;
    if (userEff === 'allow') return true;
    return roleEff === 'allow';
  };

  const counts = useMemo(() => {
    let allow = 0;
    let deny = 0;
    for (const o of overrides) {
      if (o.effect === 'allow') allow += 1;
      else if (o.effect === 'deny') deny += 1;
    }
    return { custom: allow + deny, allow, deny };
  }, [overrides]);

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, PermissionOption[]>();
    for (const p of permissions) {
      const ov = overrideMap.get(p.id) ?? 'inherit';
      if (filterMode === 'custom' && ov === 'inherit') continue;
      if (filterMode !== 'all' && filterMode !== 'custom' && ov !== filterMode) continue;
      if (q) {
        const hay = `${p.code} ${p.module} ${p.description ?? ''}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      const list = map.get(p.module) ?? [];
      list.push(p);
      map.set(p.module, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [permissions, overrideMap, search, filterMode]);

  const syncUserCaches = async (userId: string) => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['user-overrides', userId] }),
      qc.invalidateQueries({ queryKey: ['user-override-counts'] }),
    ]);
    if (isCurrentUser) {
      await onRefreshAccess();
    }
  };

  const singleMut = useMutation({
    mutationFn: async ({
      perm,
      next,
    }: {
      perm: PermissionOption;
      next: 'inherit' | 'allow' | 'deny';
    }) => {
      if (!user) throw new Error('No user selected.');
      setLocalError(null);
      setBusyPermId(perm.id);
      if (next === 'inherit') {
        await usersService.clearUserPermissionOverride(user.id, perm.id);
      } else {
        await usersService.setUserPermissionOverride({
          user_id: user.id,
          permission_id: perm.id,
          effect: next,
          reason: `Admin override (${next})`,
        });
      }
      return { userId: user.id, perm, next };
    },
    onSuccess: async ({ userId, perm, next }) => {
      await syncUserCaches(userId);
      appToast.success(
        next === 'inherit'
          ? `Reset ${perm.code} to role default.`
          : `Set ${perm.code} to ${next.toUpperCase()} for ${user?.full_name}.`
      );
    },
    onError: (e) => {
      const msg = getErrorMessage(e);
      setLocalError(msg);
      appToast.error(msg);
    },
    onSettled: () => setBusyPermId(null),
  });

  const resetAllMut = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error('No user selected.');
      setLocalError(null);
      await usersService.clearAllUserOverrides(user.id);
      return user.id;
    },
    onSuccess: async (userId) => {
      await syncUserCaches(userId);
      appToast.success('Cleared all custom overrides. User now inherits role defaults.');
    },
    onError: (e) => {
      const msg = getErrorMessage(e);
      setLocalError(msg);
      appToast.error(msg);
    },
  });

  return (
    <BottomDrawer
      visible={Boolean(user)}
      title={user ? `${user.full_name} · Permissions` : 'User Permissions'}
      subtitle={
        user
          ? `${userRole?.display_name ?? 'No Role'} · Explicit DENY always beats ALLOW`
          : undefined
      }
      error={localError}
      maxHeightPct="92%"
      onClose={() => {
        setLocalError(null);
        onClose();
      }}
      footer={
        <View className="flex-row gap-2">
          {counts.custom > 0 ? (
            <Button
              label="Reset All"
              variant="secondary"
              size="sm"
              loading={resetAllMut.isPending}
              icon={<RotateCcw size={13} color="#334155" />}
              onPress={() => resetAllMut.mutate()}
            />
          ) : null}
          <View className="flex-1">
            <Button label="Done" size="sm" onPress={onClose} />
          </View>
        </View>
      }
    >
      {user ? (
        <>
          {/* Summary Banner */}
          <View
            className="mb-3 rounded-2xl border p-3"
            style={{ backgroundColor: `${accent}0D`, borderColor: `${accent}33` }}
          >
            <View className="flex-row items-center gap-2">
              <View
                className="h-8 w-8 items-center justify-center rounded-xl"
                style={{ backgroundColor: accent }}
              >
                <ShieldCheck size={15} color="#FFFFFF" />
              </View>
              <View className="flex-1">
                <Text className="text-xs font-extrabold text-slate-900">
                  Base Role: {userRole?.display_name ?? 'Unassigned'}
                </Text>
                <Text className="text-[10.5px] text-slate-500">
                  Precedence: User DENY → Role DENY → User ALLOW → Role ALLOW
                </Text>
              </View>
            </View>

            <View className="mt-2.5 flex-row gap-2">
              <View className="flex-1 items-center rounded-xl border border-indigo-200 bg-white py-1.5">
                <Text className="text-sm font-extrabold text-[#002776]">{counts.custom}</Text>
                <Text className="text-[9.5px] font-bold uppercase text-[#002776]">Custom</Text>
              </View>
              <View className="flex-1 items-center rounded-xl border border-emerald-200 bg-white py-1.5">
                <Text className="text-sm font-extrabold text-emerald-700">{counts.allow}</Text>
                <Text className="text-[9.5px] font-bold uppercase text-emerald-700">Allow</Text>
              </View>
              <View className="flex-1 items-center rounded-xl border border-red-200 bg-white py-1.5">
                <Text className="text-sm font-extrabold text-red-600">{counts.deny}</Text>
                <Text className="text-[9.5px] font-bold uppercase text-red-600">Deny</Text>
              </View>
            </View>
          </View>

          {/* Search */}
          <View className="mb-2.5 flex-row items-center rounded-xl border border-slate-300 bg-white px-3">
            <Search size={15} color="#94A3B8" />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search permission code, module, description..."
              placeholderTextColor="#94A3B8"
              className="ml-2 min-h-[38px] flex-1 text-xs text-slate-900"
            />
            {search ? (
              <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
                <X size={14} color="#94A3B8" />
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Filter Pills */}
          <View className="mb-3 flex-row flex-wrap gap-1.5">
            {([
              { key: 'all', label: `All (${permissions.length})` },
              { key: 'custom', label: `Custom (${counts.custom})` },
              { key: 'allow', label: `Allow (${counts.allow})` },
              { key: 'deny', label: `Deny (${counts.deny})` },
              { key: 'inherit', label: 'Inherited' },
            ] as const).map((f) => {
              const active = filterMode === f.key;
              return (
                <TouchableOpacity
                  key={f.key}
                  onPress={() => setFilterMode(f.key)}
                  className={`rounded-full border px-2.5 py-1 ${
                    active ? 'border-[#002776] bg-[#002776]' : 'border-slate-300 bg-white'
                  }`}
                >
                  <Text
                    className={`text-[11px] font-semibold ${
                      active ? 'text-white' : 'text-slate-600'
                    }`}
                  >
                    {f.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {isLoading ? (
            <LoadingState message="Loading user permissions..." />
          ) : grouped.length === 0 ? (
            <EmptyState
              title="No matching permissions"
              description="Try clearing your search or status filter."
            />
          ) : (
            grouped.map(([moduleName, perms]) => {
              const modCustom = perms.filter((p) => overrideMap.has(p.id)).length;
              const isCollapsed = Boolean(collapsed[moduleName]);
              return (
                <View
                  key={moduleName}
                  className="mb-3 overflow-hidden rounded-2xl border border-slate-200 bg-white"
                >
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() =>
                      setCollapsed((prev) => ({ ...prev, [moduleName]: !prev[moduleName] }))
                    }
                    className="flex-row items-center justify-between border-b border-slate-100 bg-[#F4F9FF] px-3 py-2.5"
                  >
                    <View className="flex-1 flex-row items-center gap-2 pr-2">
                      <Text className="text-xs font-extrabold uppercase tracking-wider text-[#002776]">
                        {moduleName}
                      </Text>
                      {modCustom > 0 ? (
                        <Badge label={`${modCustom} custom`} tone="warning" />
                      ) : null}
                    </View>
                    {isCollapsed ? (
                      <ChevronDown size={16} color="#002776" />
                    ) : (
                      <ChevronUp size={16} color="#002776" />
                    )}
                  </TouchableOpacity>

                  {!isCollapsed ? (
                    <View className="gap-2 p-2.5">
                      {perms.map((perm) => {
                        const current = overrideMap.get(perm.id) ?? 'inherit';
                        const roleEff = roleEffects[perm.id];
                        const effective = getEffectiveAccess(perm.id);
                        const isBusy = busyPermId === perm.id;
                        const roleBlocked = roleEff === 'deny';

                        return (
                          <View
                            key={perm.id}
                            className="rounded-xl border border-slate-200 bg-slate-50/50 p-2.5"
                            style={{ opacity: isBusy ? 0.65 : 1 }}
                          >
                            <View className="flex-row items-start justify-between gap-2">
                              <View className="flex-1">
                                <Text className="text-xs font-bold text-slate-900">
                                  {humanizePermCode(perm.code)}
                                </Text>
                                <Text className="text-[10px] font-semibold text-indigo-700">
                                  {perm.code}
                                </Text>
                                {perm.description ? (
                                  <Text className="mt-0.5 text-[10.5px] text-slate-500">
                                    {perm.description}
                                  </Text>
                                ) : null}
                                <Text className="mt-1 text-[10px] font-medium text-slate-500">
                                  Role default:{' '}
                                  <Text
                                    className={`font-bold ${
                                      roleEff === 'allow'
                                        ? 'text-emerald-700'
                                        : roleEff === 'deny'
                                        ? 'text-red-600'
                                        : 'text-slate-600'
                                    }`}
                                  >
                                    {roleEff === 'allow'
                                      ? `Allowed (${userRole?.display_name ?? 'role'})`
                                      : roleEff === 'deny'
                                      ? `Denied (${userRole?.display_name ?? 'role'})`
                                      : 'Not granted'}
                                  </Text>
                                </Text>
                              </View>
                              <Badge
                                label={effective ? 'Effective: ON' : 'Effective: OFF'}
                                tone={effective ? 'success' : 'danger'}
                              />
                            </View>

                            {roleBlocked && current === 'allow' ? (
                              <Text className="mt-1 text-[10px] font-semibold text-amber-700">
                                Note: Role DENY overrides user ALLOW.
                              </Text>
                            ) : null}

                            <View className="mt-2 flex-row gap-1.5">
                              {(['inherit', 'allow', 'deny'] as const).map((opt) => {
                                const active = current === opt;
                                const activeStyle =
                                  opt === 'allow'
                                    ? { backgroundColor: '#059669', borderColor: '#059669' }
                                    : opt === 'deny'
                                    ? { backgroundColor: '#DC2626', borderColor: '#DC2626' }
                                    : { backgroundColor: '#334155', borderColor: '#334155' };

                                return (
                                  <TouchableOpacity
                                    key={opt}
                                    disabled={isBusy}
                                    onPress={() => {
                                      if (opt === current) return;
                                      singleMut.mutate({ perm, next: opt });
                                    }}
                                    style={active ? activeStyle : undefined}
                                    className={`flex-1 items-center rounded-lg border py-1.5 ${
                                      active ? '' : 'border-slate-300 bg-white'
                                    }`}
                                  >
                                    <Text
                                      className={`text-[11px] font-bold capitalize ${
                                        active ? 'text-white' : 'text-slate-600'
                                      }`}
                                    >
                                      {opt}
                                    </Text>
                                  </TouchableOpacity>
                                );
                              })}
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
        </>
      ) : null}
    </BottomDrawer>
  );
}
