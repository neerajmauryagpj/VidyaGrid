import React, { useMemo, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Lock,
  Search,
  Shield,
  ShieldAlert,
  X,
} from 'lucide-react-native';
import {
  usersService,
  type PermissionOption,
  type RoleWithPermissions,
} from '@/services/api';
import { ROLE_ACCENT_COLORS, type AppRole } from '@/constants';
import { getErrorMessage } from '@/utils/format';
import { Badge, Button, EmptyState, LoadingState } from '@/components/ui';
import { BottomDrawer } from '@/components/BottomDrawer';
import { useAppToast } from '@/hooks/useAppToast';

type RoleFilterMode = 'all' | 'allow' | 'deny' | 'unset';

function humanizePermCode(code: string): string {
  const parts = code.split('.');
  const action = parts[parts.length - 1] ?? code;
  return action
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function RolePermissionEditorDrawer({
  role,
  permissions,
  isLoading,
  canEdit,
  isSuperAdmin,
  isCurrentUserRole,
  onRefreshAccess,
  onClose,
}: {
  role: RoleWithPermissions | null;
  permissions: PermissionOption[];
  isLoading: boolean;
  canEdit: boolean;
  isSuperAdmin: boolean;
  isCurrentUserRole: boolean;
  onRefreshAccess: () => Promise<void>;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const appToast = useAppToast();

  const [search, setSearch] = useState('');
  const [filterMode, setFilterMode] = useState<RoleFilterMode>('all');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [localError, setLocalError] = useState<string | null>(null);
  const [busyPermId, setBusyPermId] = useState<string | null>(null);
  const [busyModule, setBusyModule] = useState<string | null>(null);

  const lockedRole = Boolean(role && role.name === 'super_admin' && !isSuperAdmin);
  const editable = Boolean(role && canEdit && !lockedRole);
  const accent = role ? ROLE_ACCENT_COLORS[role.name as AppRole] ?? '#002776' : '#002776';

  const effects = role?.permission_effects ?? {};

  const counts = useMemo(() => {
    let allow = 0;
    let deny = 0;
    let unset = 0;
    for (const p of permissions) {
      const eff = effects[p.id];
      if (eff === 'allow') allow += 1;
      else if (eff === 'deny') deny += 1;
      else unset += 1;
    }
    return { allow, deny, unset };
  }, [permissions, effects]);

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, PermissionOption[]>();
    for (const p of permissions) {
      const eff = effects[p.id] ?? 'unset';
      if (filterMode !== 'all' && eff !== filterMode) continue;
      if (q) {
        const hay = `${p.code} ${p.module} ${p.description ?? ''}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      const list = map.get(p.module) ?? [];
      list.push(p);
      map.set(p.module, list);
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [permissions, effects, search, filterMode]);

  const syncRoleCaches = async () => {
    await qc.invalidateQueries({ queryKey: ['roles-with-permissions'] });
    await qc.refetchQueries({ queryKey: ['roles-with-permissions'], type: 'active' });
    if (isCurrentUserRole) {
      await onRefreshAccess();
    }
  };

  const singleMut = useMutation({
    mutationFn: async ({
      perm,
      next,
    }: {
      perm: PermissionOption;
      next: 'allow' | 'deny' | 'unset';
    }) => {
      if (!role) throw new Error('No role selected.');
      // Protect super_admin from losing permissions.manage lockout
      if (role.name === 'super_admin' && perm.code === 'permissions.manage' && next !== 'allow') {
        throw new Error('Cannot remove permissions.manage from Super Admin.');
      }
      setLocalError(null);
      setBusyPermId(perm.id);
      if (next === 'unset') {
        await usersService.clearRolePermission(role.id, perm.id);
      } else {
        await usersService.setRolePermission({
          role_id: role.id,
          permission_id: perm.id,
          effect: next,
        });
      }
      return { perm, next };
    },
    onSuccess: async ({ perm, next }) => {
      await syncRoleCaches();
      appToast.success(
        `${role?.display_name}: ${perm.code} set to ${next.toUpperCase()}.`
      );
    },
    onError: (e) => {
      const msg = getErrorMessage(e);
      setLocalError(msg);
      appToast.error(msg);
    },
    onSettled: () => setBusyPermId(null),
  });

  const bulkMut = useMutation({
    mutationFn: async ({
      moduleName,
      perms,
      effect,
    }: {
      moduleName: string;
      perms: PermissionOption[];
      effect: 'allow' | 'unset';
    }) => {
      if (!role) throw new Error('No role selected.');
      setLocalError(null);
      setBusyModule(moduleName);
      const ids = perms
        .filter((p) => !(role.name === 'super_admin' && p.code === 'permissions.manage' && effect !== 'allow'))
        .map((p) => p.id);
      await usersService.setRolePermissionsBulk(role.id, ids, effect);
      return { moduleName, count: ids.length, effect };
    },
    onSuccess: async ({ moduleName, count, effect }) => {
      await syncRoleCaches();
      appToast.success(
        effect === 'allow'
          ? `Allowed ${count} permission${count === 1 ? '' : 's'} in ${moduleName}.`
          : `Cleared ${count} permission${count === 1 ? '' : 's'} in ${moduleName}.`
      );
    },
    onError: (e) => {
      const msg = getErrorMessage(e);
      setLocalError(msg);
      appToast.error(msg);
    },
    onSettled: () => setBusyModule(null),
  });

  return (
    <BottomDrawer
      visible={Boolean(role)}
      title={role ? `${role.display_name} Permissions` : 'Role Permissions'}
      subtitle={
        role
          ? `${role.description ?? 'Manage default permissions for all users with this role'}`
          : undefined
      }
      error={localError}
      maxHeightPct="92%"
      onClose={() => {
        setLocalError(null);
        onClose();
      }}
      footer={
        <Button label="Done" variant="secondary" size="sm" onPress={onClose} />
      }
    >
      {role ? (
        <>
          {/* Summary Banner */}
          <View
            className="mb-3 rounded-2xl border p-3"
            style={{ backgroundColor: `${accent}0D`, borderColor: `${accent}33` }}
          >
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-2">
                <View
                  className="h-8 w-8 items-center justify-center rounded-xl"
                  style={{ backgroundColor: accent }}
                >
                  <Shield size={15} color="#FFFFFF" />
                </View>
                <View>
                  <Text className="text-xs font-extrabold text-slate-900">
                    {role.display_name}
                  </Text>
                  <Text className="text-[10.5px] font-medium text-slate-500">
                    Applies to every user assigned this role
                  </Text>
                </View>
              </View>
              {lockedRole ? (
                <View className="flex-row items-center rounded-full bg-amber-100 px-2.5 py-1">
                  <Lock size={11} color="#B45309" />
                  <Text className="ml-1 text-[10px] font-bold text-amber-800">Locked</Text>
                </View>
              ) : null}
            </View>

            <View className="mt-2.5 flex-row gap-2">
              <View className="flex-1 items-center rounded-xl border border-emerald-200 bg-white py-1.5">
                <Text className="text-sm font-extrabold text-emerald-700">{counts.allow}</Text>
                <Text className="text-[9.5px] font-bold uppercase text-emerald-700">Allowed</Text>
              </View>
              <View className="flex-1 items-center rounded-xl border border-red-200 bg-white py-1.5">
                <Text className="text-sm font-extrabold text-red-600">{counts.deny}</Text>
                <Text className="text-[9.5px] font-bold uppercase text-red-600">Denied</Text>
              </View>
              <View className="flex-1 items-center rounded-xl border border-slate-200 bg-white py-1.5">
                <Text className="text-sm font-extrabold text-slate-700">{counts.unset}</Text>
                <Text className="text-[9.5px] font-bold uppercase text-slate-500">Unset</Text>
              </View>
            </View>
          </View>

          {lockedRole ? (
            <View className="mb-3 flex-row items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5">
              <ShieldAlert size={15} color="#B45309" />
              <Text className="flex-1 text-[11px] font-medium text-amber-900">
                Only a Super Admin can modify Super Admin permissions.
              </Text>
            </View>
          ) : null}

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
              { key: 'allow', label: `Allowed (${counts.allow})` },
              { key: 'deny', label: `Denied (${counts.deny})` },
              { key: 'unset', label: `Unset (${counts.unset})` },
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
            <LoadingState message="Loading permission catalog..." />
          ) : grouped.length === 0 ? (
            <EmptyState
              title="No matching permissions"
              description="Try clearing your search or status filter."
            />
          ) : (
            grouped.map(([moduleName, perms]) => {
              const modAllow = perms.filter((p) => effects[p.id] === 'allow').length;
              const modDeny = perms.filter((p) => effects[p.id] === 'deny').length;
              const isCollapsed = Boolean(collapsed[moduleName]);
              const isModBusy = busyModule === moduleName;

              return (
                <View
                  key={moduleName}
                  className="mb-3 overflow-hidden rounded-2xl border border-slate-200 bg-white"
                >
                  {/* Module Accordion Header */}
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
                      <Badge label={`${modAllow}/${perms.length}`} tone="brand" />
                      {modDeny > 0 ? <Badge label={`${modDeny} denied`} tone="danger" /> : null}
                    </View>
                    {isCollapsed ? (
                      <ChevronDown size={16} color="#002776" />
                    ) : (
                      <ChevronUp size={16} color="#002776" />
                    )}
                  </TouchableOpacity>

                  {!isCollapsed ? (
                    <View className="p-2.5">
                      {editable ? (
                        <View className="mb-2 flex-row items-center justify-end gap-2">
                          <TouchableOpacity
                            disabled={isModBusy}
                            onPress={() =>
                              bulkMut.mutate({ moduleName, perms, effect: 'allow' })
                            }
                            className="flex-row items-center rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1"
                          >
                            <Check size={11} color="#047857" />
                            <Text className="ml-1 text-[10px] font-bold text-emerald-800">
                              Allow All
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            disabled={isModBusy}
                            onPress={() =>
                              bulkMut.mutate({ moduleName, perms, effect: 'unset' })
                            }
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1"
                          >
                            <Text className="text-[10px] font-bold text-slate-600">
                              Clear All
                            </Text>
                          </TouchableOpacity>
                        </View>
                      ) : null}

                      <View className="gap-2">
                        {perms.map((perm) => {
                          const current = effects[perm.id] ?? 'unset';
                          const isProtected =
                            role.name === 'super_admin' && perm.code === 'permissions.manage';
                          const isBusy = busyPermId === perm.id || isModBusy;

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
                                </View>
                                {isProtected ? (
                                  <Badge label="Required" tone="success" />
                                ) : null}
                              </View>

                              <View className="mt-2 flex-row gap-1.5">
                                {(['unset', 'allow', 'deny'] as const).map((opt) => {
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
                                      disabled={!editable || isProtected || isBusy}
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
