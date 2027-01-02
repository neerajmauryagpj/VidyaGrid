import React, { useMemo, useState } from 'react';
import {
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  CheckCircle2,
  Eye,
  KeyRound,
  Mail,
  Pencil,
  Phone,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react-native';
import {
  staffService,
  studentsService,
  usersService,
  type ManagedUserRow,
  type RoleWithPermissions,
} from '@/services/api';
import { PersonSelectField, type PersonOption } from '@/components/PersonSelectField';
import { RolePermissionEditorDrawer } from '@/components/RolePermissionEditorDrawer';
import { UserPermissionEditorDrawer } from '@/components/UserPermissionEditorDrawer';
import { provisionUserSchema } from '@/schemas';
import { PERMISSIONS, ROLE_ACCENT_COLORS, type AppRole } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import { useAppToast } from '@/hooks/useAppToast';
import { formatDate, getErrorMessage, getInitials } from '@/utils/format';
import {
  AppSwitch,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
  Screen,
} from '@/components/ui';
import { PermissionGate, UnauthorizedNotice } from '@/components/PermissionGate';
import { BottomDrawer, LoadMoreBar } from '@/components/BottomDrawer';

type ProvisionForm = z.infer<typeof provisionUserSchema>;
type PageTab = 'users' | 'roles';
type ActiveModal =
  | { type: 'none' }
  | { type: 'create' }
  | { type: 'view'; userId: string }
  | { type: 'edit'; userId: string }
  | { type: 'overrides'; userId: string }
  | { type: 'role_detail'; roleId: string };

function getRoleInfo(user: ManagedUserRow) {
  const role = user.user_roles?.[0]?.roles ?? null;
  const accent = role ? ROLE_ACCENT_COLORS[role.name as AppRole] ?? '#002776' : '#64748B';
  return { role, accent };
}

export default function UsersManagementScreen() {
  const { profile: currentProfile, hasRole, hasPermission, refreshAccess } = useAuth();
  const qc = useQueryClient();
  const isSuperAdmin = hasRole('super_admin');
  const canManageOverrides = hasPermission(PERMISSIONS.PERMISSIONS_MANAGE);

  const [pageTab, setPageTab] = useState<PageTab>('users');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [visibleCount, setVisibleCount] = useState(15);
  const [modal, setModal] = useState<ActiveModal>({ type: 'none' });
  const [deleteTarget, setDeleteTarget] = useState<ManagedUserRow | null>(null);

  // Global floating HeroUI toast notifications + inline modal error
  const appToast = useAppToast();
  const setToast = (t: { kind: 'success' | 'error'; text: string } | null) => {
    if (!t) return;
    if (t.kind === 'success') appToast.success(t.text);
    else appToast.error(t.text);
  };
  const [modalError, setModalError] = useState<string | null>(null);

  // Create state
  const [createRole, setCreateRole] = useState<string>('teacher');
  const [createLinkedStaffId, setCreateLinkedStaffId] = useState('');
  const [createLinkedStudentId, setCreateLinkedStudentId] = useState('');

  // Edit state
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editPassword, setEditPassword] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [editRole, setEditRole] = useState<string>('teacher');
  const [editLinkedStaffId, setEditLinkedStaffId] = useState('');
  const [editLinkedStudentId, setEditLinkedStudentId] = useState('');

  const usersQ = useQuery({
    queryKey: ['managed-users'],
    queryFn: () => usersService.listUsers(),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const rolesQ = useQuery({
    queryKey: ['roles-with-permissions'],
    queryFn: () => usersService.listRolesWithPermissions(),
    staleTime: 0,
  });

  const permsQ = useQuery({
    queryKey: ['permissions-catalog'],
    queryFn: () => usersService.listPermissions(),
    enabled:
      pageTab === 'roles' ||
      modal.type === 'overrides' ||
      modal.type === 'role_detail',
  });

  const overrideCountsQ = useQuery({
    queryKey: ['user-override-counts'],
    queryFn: () => usersService.getUserOverrideCounts(),
    enabled: canManageOverrides,
    staleTime: 0,
  });

  const staffLinkQ = useQuery({
    queryKey: ['staff'],
    queryFn: () => staffService.list(),
    enabled: modal.type === 'create' || modal.type === 'edit' || modal.type === 'view',
    staleTime: 0,
  });

  const studentsLinkQ = useQuery({
    queryKey: ['users-student-options'],
    queryFn: () => studentsService.listPaged({ page: 0, pageSize: 200 }),
    enabled: modal.type === 'create' || modal.type === 'edit' || modal.type === 'view',
    staleTime: 0,
  });

  const activeUserId =
    modal.type === 'view' || modal.type === 'edit' || modal.type === 'overrides'
      ? modal.userId
      : null;

  const activeUser = useMemo(
    () => (activeUserId ? (usersQ.data ?? []).find((u) => u.id === activeUserId) ?? null : null),
    [usersQ.data, activeUserId]
  );

  const activeRoleDetail: RoleWithPermissions | null = useMemo(
    () =>
      modal.type === 'role_detail'
        ? (rolesQ.data ?? []).find((r) => r.id === modal.roleId) ?? null
        : null,
    [rolesQ.data, modal]
  );

  const overridesQ = useQuery({
    queryKey: ['user-overrides', activeUserId],
    queryFn: () => usersService.getUserOverrides(activeUserId!),
    enabled: Boolean(activeUserId && (modal.type === 'overrides' || modal.type === 'view')),
    staleTime: 0,
  });

  const {
    control,
    handleSubmit,
    reset: resetCreateForm,
    formState: { errors: createErrors },
  } = useForm<ProvisionForm>({
    resolver: zodResolver(provisionUserSchema),
    defaultValues: { full_name: '', email: '', password: '', phone: '' },
  });

  const syncAfterMutation = async (affectedUserId?: string) => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['managed-users'] }),
      qc.invalidateQueries({ queryKey: ['roles-with-permissions'] }),
      qc.invalidateQueries({ queryKey: ['staff'] }),
      qc.invalidateQueries({ queryKey: ['students-paged'] }),
      qc.invalidateQueries({ queryKey: ['students-linked-profiles'] }),
      qc.invalidateQueries({ queryKey: ['users-student-options'] }),
      qc.invalidateQueries({ queryKey: ['user-override-counts'] }),
      affectedUserId
        ? qc.invalidateQueries({ queryKey: ['user-overrides', affectedUserId] })
        : Promise.resolve(),
    ]);
    await qc.refetchQueries({ queryKey: ['managed-users'], type: 'active' });
    if (affectedUserId && affectedUserId === currentProfile?.id) {
      await refreshAccess();
    }
  };

  const openCreateModal = () => {
    setModalError(null);
    setToast(null);
    setCreateRole('teacher');
    setCreateLinkedStaffId('');
    setCreateLinkedStudentId('');
    resetCreateForm({ full_name: '', email: '', password: '', phone: '' });
    setModal({ type: 'create' });
  };

  const openViewModal = (user: ManagedUserRow) => {
    setModalError(null);
    setModal({ type: 'view', userId: user.id });
  };

  const openEditModal = (user: ManagedUserRow) => {
    setModalError(null);
    setEditName(user.full_name);
    setEditEmail(user.email);
    setEditPhone(user.phone ?? '');
    setEditPassword('');
    setEditActive(user.is_active);
    setEditRole(user.user_roles?.[0]?.roles?.name ?? 'teacher');
    const currentStaff = (staffLinkQ.data ?? []).find((s) => s.profile_id === user.id);
    const currentStudent = (studentsLinkQ.data?.items ?? []).find((s) => s.profile_id === user.id);
    setEditLinkedStaffId(currentStaff?.id ?? '');
    setEditLinkedStudentId(currentStudent?.id ?? '');
    setModal({ type: 'edit', userId: user.id });
  };

  const getStaffOptionsFor = (targetUserId: string | null): PersonOption[] =>
    (staffLinkQ.data ?? [])
      .filter((s) => !s.profile_id || (targetUserId && s.profile_id === targetUserId))
      .map((s) => ({
        id: s.id,
        name: s.name,
        subtitle: s.employee_code,
        badge: s.designations?.name ?? (s.is_active ? 'Active' : 'Inactive'),
        searchText: `${s.name} ${s.employee_code} ${s.email ?? ''}`,
      }));

  const getStudentOptionsFor = (targetUserId: string | null): PersonOption[] =>
    (studentsLinkQ.data?.items ?? [])
      .filter((s) => !s.profile_id || (targetUserId && s.profile_id === targetUserId))
      .map((s) => ({
        id: s.id,
        name: `${s.first_name} ${s.last_name}`.trim(),
        subtitle: s.admission_number,
        badge: s.status === 'active' ? 'Active' : s.status,
        searchText: `${s.first_name} ${s.last_name} ${s.admission_number} ${s.email ?? ''}`,
      }));

  const linkedRecordForView = useMemo(() => {
    if (!activeUser) return null;
    const st = (staffLinkQ.data ?? []).find((s) => s.profile_id === activeUser.id);
    if (st) return { kind: 'Staff', label: `${st.name} (${st.employee_code})` };
    const stud = (studentsLinkQ.data?.items ?? []).find((s) => s.profile_id === activeUser.id);
    if (stud) return { kind: 'Student', label: `${stud.first_name} ${stud.last_name} (${stud.admission_number})` };
    return null;
  }, [activeUser, staffLinkQ.data, studentsLinkQ.data]);

  const openOverridesModal = (user: ManagedUserRow) => {
    setModalError(null);
    setModal({ type: 'overrides', userId: user.id });
  };

  // Mutations
  const createMut = useMutation({
    mutationFn: async (v: ProvisionForm) => {
      setModalError(null);
      if (!createRole) throw new Error('Select a role.');
      const res = await usersService.provisionUser({
        full_name: v.full_name,
        email: v.email,
        password: v.password || undefined,
        phone: v.phone || undefined,
        role: createRole,
      });
      if (res.profile_id) {
        if (createRole === 'student' && createLinkedStudentId) {
          await studentsService.setProfileLink(res.profile_id, createLinkedStudentId);
        } else if (createRole !== 'student' && createRole !== 'parent' && createLinkedStaffId) {
          await staffService.setProfileLink(res.profile_id, createLinkedStaffId);
        }
      }
      return res;
    },
    onSuccess: async (_res, v) => {
      setModal({ type: 'none' });
      await syncAfterMutation();
      setToast({ kind: 'success', text: `Created user "${v.full_name}" as ${createRole.replace('_', ' ')}.` });
    },
    onError: (e) => {
      const msg = getErrorMessage(e);
      setModalError(msg);
      appToast.error(msg);
    },
  });

  const updateMut = useMutation({
    mutationFn: async () => {
      if (!activeUser) throw new Error('No user selected.');
      if (!editName.trim() || editName.trim().length < 2) {
        throw new Error('Full name must be at least 2 characters.');
      }
      const nextEmail = editEmail.trim().toLowerCase();
      if (!nextEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
        throw new Error('Enter a valid email address.');
      }
      if (editPassword && editPassword.length < 8) {
        throw new Error('New password must be at least 8 characters.');
      }
      if (activeUser.id === currentProfile?.id && !editActive) {
        throw new Error('You cannot deactivate your own account.');
      }
      setModalError(null);
      const res = await usersService.updateUser(activeUser.id, {
        full_name: editName.trim(),
        email: nextEmail !== activeUser.email.trim().toLowerCase() ? nextEmail : undefined,
        phone: editPhone.trim() || null,
        is_active: editActive,
        password: editPassword || undefined,
        role: editRole,
      });
      if (editRole === 'student') {
        await staffService.setProfileLink(activeUser.id, null);
        await studentsService.setProfileLink(activeUser.id, editLinkedStudentId || null);
      } else if (editRole === 'parent') {
        await staffService.setProfileLink(activeUser.id, null);
        await studentsService.setProfileLink(activeUser.id, null);
      } else {
        await studentsService.setProfileLink(activeUser.id, null);
        await staffService.setProfileLink(activeUser.id, editLinkedStaffId || null);
      }
      return res;
    },
    onSuccess: async () => {
      const id = activeUser?.id;
      const name = editName.trim();
      setModal({ type: 'none' });
      await syncAfterMutation(id);
      setToast({ kind: 'success', text: `Updated "${name}" successfully.` });
    },
    onError: (e) => {
      const msg = getErrorMessage(e);
      setModalError(msg);
      appToast.error(msg);
    },
  });

  const deleteMut = useMutation({
    mutationFn: async () => {
      if (!deleteTarget) throw new Error('No user selected.');
      if (deleteTarget.id === currentProfile?.id) {
        throw new Error('You cannot delete your own account.');
      }
      return usersService.deleteUser(deleteTarget.id);
    },
    onSuccess: async (res) => {
      const deletedName = deleteTarget?.full_name ?? 'User';
      const deletedId = deleteTarget?.id;
      setDeleteTarget(null);
      if (activeUserId === deletedId) setModal({ type: 'none' });
      await syncAfterMutation(deletedId);
      setToast({
        kind: 'success',
        text: res.deleted
          ? `Deleted "${deletedName}" permanently.`
          : res.message ?? `Deactivated "${deletedName}" (linked history exists).`,
      });
    },
    onError: (e) => {
      setDeleteTarget(null);
      setToast({ kind: 'error', text: getErrorMessage(e) });
    },
  });

  const allUsers = usersQ.data ?? [];
  const allRoles = rolesQ.data ?? [];
  const assignableRoles = allRoles.filter((r) => isSuperAdmin || r.name !== 'super_admin');
  const currentRoleName = currentProfile ? (allUsers.find((u) => u.id === currentProfile.id)?.user_roles?.[0]?.roles?.name ?? null) : null;

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allUsers.filter((u) => {
      const roleName = u.user_roles?.[0]?.roles?.name ?? 'unassigned';
      if (roleFilter !== 'all' && roleName !== roleFilter) return false;
      if (!q) return true;
      return (
        u.full_name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.phone ?? '').toLowerCase().includes(q)
      );
    });
  }, [allUsers, search, roleFilter]);

  const activeCount = allUsers.filter((u) => u.is_active).length;

  const activeUserRole: RoleWithPermissions | null = useMemo(() => {
    if (!activeUser) return null;
    const roleId = activeUser.user_roles?.[0]?.roles?.id;
    const roleName = activeUser.user_roles?.[0]?.roles?.name;
    return allRoles.find((r) => (roleId && r.id === roleId) || (roleName && r.name === roleName)) ?? null;
  }, [activeUser, allRoles]);

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      <PermissionGate
        permission={PERMISSIONS.USERS_MANAGE}
        fallback={<UnauthorizedNotice message="User & role management requires the users.manage permission." />}
      >
        <View style={{ maxWidth: 920, width: '100%', alignSelf: 'center' }}>
          {/* Hero Header */}
          <Card className="mb-4 border-indigo-100 bg-white p-5">
            <View className="flex-row flex-wrap items-center justify-between gap-3">
              <View className="flex-1 min-w-[200px]">
                <Text className="text-xl font-extrabold text-slate-900">Users & Access Control</Text>
                <Text className="mt-0.5 text-xs text-slate-500">
                  One role per user · Server-enforced RBAC & explicit DENY overrides
                </Text>
              </View>
              <Button
                label="Add User"
                icon={<UserPlus size={16} color="#FFFFFF" />}
                onPress={openCreateModal}
              />
            </View>

            {/* KPI Summary Row */}
            <View className="mt-4 flex-row gap-2.5">
              <View className="flex-1 rounded-xl border border-slate-100 bg-slate-50 p-3">
                <View className="flex-row items-center justify-between">
                  <Text className="text-[11px] font-medium text-slate-500">Total Users</Text>
                  <Users size={14} color="#002776" />
                </View>
                <Text className="mt-1 text-xl font-extrabold text-slate-900">{allUsers.length}</Text>
              </View>
              <View className="flex-1 rounded-xl border border-emerald-100 bg-emerald-50/60 p-3">
                <View className="flex-row items-center justify-between">
                  <Text className="text-[11px] font-medium text-emerald-700">Active</Text>
                  <CheckCircle2 size={14} color="#059669" />
                </View>
                <Text className="mt-1 text-xl font-extrabold text-emerald-800">{activeCount}</Text>
              </View>
              <View className="flex-1 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
                <View className="flex-row items-center justify-between">
                  <Text className="text-[11px] font-medium text-indigo-700">Roles</Text>
                  <ShieldCheck size={14} color="#002776" />
                </View>
                <Text className="mt-1 text-xl font-extrabold text-indigo-900">{allRoles.length}</Text>
              </View>
            </View>
          </Card>

          {/* Main Tab Switcher */}
          <View className="mb-4 flex-row rounded-xl bg-slate-200 p-1">
            {([
              { key: 'users', label: `Users (${allUsers.length})` },
              { key: 'roles', label: `Roles & Permissions (${allRoles.length})` },
            ] as const).map((t) => (
              <TouchableOpacity
                key={t.key}
                onPress={() => setPageTab(t.key)}
                className={`flex-1 items-center rounded-lg py-2.5 ${
                  pageTab === t.key ? 'bg-white' : 'bg-transparent'
                }`}
                style={pageTab === t.key ? { elevation: 1 } : undefined}
              >
                <Text
                  className={`text-xs font-bold ${
                    pageTab === t.key ? 'text-indigo-700' : 'text-slate-600'
                  }`}
                >
                  {t.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {pageTab === 'users' ? (
            <>
              {/* Search & Role Filter */}
              <View className="mb-3 flex-row items-center rounded-xl border border-slate-300 bg-white px-3.5">
                <Search size={17} color="#94A3B8" />
                <TextInput
                  placeholder="Search by name, email, or phone..."
                  placeholderTextColor="#94A3B8"
                  value={search}
                  onChangeText={setSearch}
                  className="ml-2 min-h-[44px] flex-1 text-sm text-slate-900"
                />
                {search ? (
                  <TouchableOpacity onPress={() => setSearch('')}>
                    <X size={16} color="#94A3B8" />
                  </TouchableOpacity>
                ) : null}
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                className="mb-4"
                contentContainerStyle={{ gap: 6, paddingRight: 12 }}
              >
                {[{ name: 'all', display_name: 'All Roles' }, ...allRoles].map((r) => {
                  const active = roleFilter === r.name;
                  return (
                    <TouchableOpacity
                      key={r.name}
                      onPress={() => setRoleFilter(r.name)}
                      className={`rounded-full border px-3.5 py-1.5 ${
                        active
                          ? 'border-indigo-700 bg-indigo-700'
                          : 'border-slate-300 bg-white'
                      }`}
                    >
                      <Text
                        className={`text-xs font-semibold ${
                          active ? 'text-white' : 'text-slate-700'
                        }`}
                      >
                        {r.display_name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {usersQ.isLoading ? (
                <LoadingState message="Loading users..." />
              ) : usersQ.error ? (
                <ErrorState message={getErrorMessage(usersQ.error)} onRetry={() => void usersQ.refetch()} />
              ) : filteredUsers.length === 0 ? (
                <EmptyState
                  title="No matching users"
                  description="Try clearing your search or role filter, or add a new user."
                  actionLabel="Add User"
                  onAction={openCreateModal}
                />
              ) : (
                filteredUsers.slice(0, visibleCount).map((u) => {
                  const { role, accent } = getRoleInfo(u);
                  const isSelf = u.id === currentProfile?.id;
                  const lockedDelete = isSelf || (role?.name === 'super_admin' && !isSuperAdmin);
                  return (
                    <Card key={u.id} className="mb-3 p-4">
                      <View className="flex-row items-start">
                        <View
                          className="mr-3 h-12 w-12 items-center justify-center rounded-2xl"
                          style={{ backgroundColor: `${accent}18` }}
                        >
                          <Text className="text-sm font-extrabold" style={{ color: accent }}>
                            {getInitials(u.full_name)}
                          </Text>
                        </View>

                        <View className="flex-1 pr-2">
                          <View className="flex-row flex-wrap items-center gap-2">
                            <Text className="text-sm font-bold text-slate-900">
                              {u.full_name}
                            </Text>
                            {isSelf ? <Badge label="You" tone="info" /> : null}
                            <Badge
                              label={u.is_active ? 'Active' : 'Disabled'}
                              tone={u.is_active ? 'success' : 'danger'}
                            />
                          </View>

                          <View className="mt-1 flex-row items-center">
                            <Mail size={12} color="#64748B" />
                            <Text className="ml-1.5 text-xs text-slate-600" numberOfLines={1}>
                              {u.email}
                            </Text>
                          </View>

                          {u.phone ? (
                            <View className="mt-0.5 flex-row items-center">
                              <Phone size={12} color="#64748B" />
                              <Text className="ml-1.5 text-xs text-slate-500">{u.phone}</Text>
                            </View>
                          ) : null}

                          <View className="mt-2.5 flex-row flex-wrap items-center justify-between gap-2">
                            <View className="flex-row flex-wrap items-center gap-1.5">
                              <View
                                className="flex-row items-center rounded-full px-2.5 py-1"
                                style={{ backgroundColor: `${accent}15` }}
                              >
                                <Shield size={12} color={accent} />
                                <Text className="ml-1 text-xs font-bold" style={{ color: accent }}>
                                  {role?.display_name ?? 'No role'}
                                </Text>
                              </View>
                              {(() => {
                                const ov = overrideCountsQ.data?.[u.id];
                                if (!ov || (ov.allow === 0 && ov.deny === 0)) return null;
                                return (
                                  <TouchableOpacity
                                    onPress={() => openOverridesModal(u)}
                                    className="flex-row items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5"
                                  >
                                    <KeyRound size={10} color="#B45309" />
                                    <Text className="ml-1 text-[10px] font-bold text-amber-800">
                                      {ov.allow > 0 ? `+${ov.allow}` : ''}
                                      {ov.allow > 0 && ov.deny > 0 ? ' · ' : ''}
                                      {ov.deny > 0 ? `${ov.deny} deny` : ''}
                                    </Text>
                                  </TouchableOpacity>
                                );
                              })()}
                            </View>

                            {/* Direct Action Toolbar */}
                            <View className="flex-row items-center gap-1.5">
                              <TouchableOpacity
                                onPress={() => openViewModal(u)}
                                accessibilityLabel={`View ${u.full_name}`}
                                className="flex-row items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5"
                              >
                                <Eye size={14} color="#334155" />
                                <Text className="ml-1 text-[11px] font-semibold text-slate-700">View</Text>
                              </TouchableOpacity>

                              <TouchableOpacity
                                onPress={() => openEditModal(u)}
                                accessibilityLabel={`Edit ${u.full_name}`}
                                className="flex-row items-center rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5"
                              >
                                <Pencil size={14} color="#002776" />
                                <Text className="ml-1 text-[11px] font-semibold text-indigo-700">Edit</Text>
                              </TouchableOpacity>

                              {canManageOverrides ? (
                                <TouchableOpacity
                                  onPress={() => openOverridesModal(u)}
                                  accessibilityLabel={`Permissions for ${u.full_name}`}
                                  className="flex-row items-center rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5"
                                >
                                  <KeyRound size={14} color="#B45309" />
                                  <Text className="ml-1 text-[11px] font-semibold text-amber-800">Perms</Text>
                                </TouchableOpacity>
                              ) : null}

                              {!lockedDelete ? (
                                <TouchableOpacity
                                  onPress={() => setDeleteTarget(u)}
                                  accessibilityLabel={`Delete ${u.full_name}`}
                                  className="flex-row items-center rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5"
                                >
                                  <Trash2 size={14} color="#DC2626" />
                                </TouchableOpacity>
                              ) : null}
                            </View>
                          </View>
                        </View>
                      </View>
                    </Card>
                  );
                })
              )}
              {filteredUsers.length > 0 ? (
                <LoadMoreBar
                  shown={Math.min(visibleCount, filteredUsers.length)}
                  total={filteredUsers.length}
                  hasMore={visibleCount < filteredUsers.length}
                  onLoadMore={() => setVisibleCount((c) => c + 15)}
                  label="users"
                />
              ) : null}
            </>
          ) : (
            /* Roles & Permissions Setup Tab */
            rolesQ.isLoading ? (
              <LoadingState message="Loading roles..." />
            ) : rolesQ.error ? (
              <ErrorState message={getErrorMessage(rolesQ.error)} onRetry={() => void rolesQ.refetch()} />
            ) : (
              <>
                <View className="mb-3 rounded-2xl border border-indigo-100 bg-[#F4F9FF] p-3.5">
                  <View className="flex-row items-center gap-2">
                    <ShieldCheck size={16} color="#002776" />
                    <Text className="text-xs font-extrabold text-[#002776]">
                      Role & Permission Precedence
                    </Text>
                  </View>
                  <Text className="mt-1 text-[11px] text-slate-600">
                    Tap any role below to grant, deny, or clear permissions. Rules evaluate as:{' '}
                    <Text className="font-bold text-slate-800">
                      User DENY → Role DENY → User ALLOW → Role ALLOW
                    </Text>
                  </Text>
                </View>

                {allRoles.map((r) => {
                  const accent = ROLE_ACCENT_COLORS[r.name as AppRole] ?? '#002776';
                  const memberCount = allUsers.filter(
                    (u) => u.user_roles?.[0]?.roles?.name === r.name
                  ).length;
                  const deniedCount = Object.values(r.permission_effects ?? {}).filter(
                    (e) => e === 'deny'
                  ).length;
                  const totalCatalog = (permsQ.data ?? []).length;
                  const isLockedSuper = r.name === 'super_admin' && !isSuperAdmin;

                  return (
                    <TouchableOpacity
                      key={r.id}
                      activeOpacity={0.82}
                      onPress={() => setModal({ type: 'role_detail', roleId: r.id })}
                    >
                      <Card className="mb-3 overflow-hidden p-4">
                        <View
                          className="absolute bottom-0 left-0 top-0 w-1.5"
                          style={{ backgroundColor: accent }}
                        />
                        <View className="pl-2">
                          <View className="flex-row items-start justify-between gap-2">
                            <View className="flex-1">
                              <View className="flex-row flex-wrap items-center gap-1.5">
                                <Text className="text-sm font-extrabold text-slate-900">
                                  {r.display_name}
                                </Text>
                                {isLockedSuper ? (
                                  <Badge label="Super Admin Only" tone="warning" />
                                ) : null}
                              </View>
                              {r.description ? (
                                <Text className="mt-0.5 text-xs text-slate-500">
                                  {r.description}
                                </Text>
                              ) : null}
                            </View>
                            <Badge
                              label={`${memberCount} user${memberCount === 1 ? '' : 's'}`}
                              tone="brand"
                            />
                          </View>

                          <View className="mt-3 flex-row flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                            <View className="flex-row flex-wrap items-center gap-1.5">
                              <View className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5">
                                <Text className="text-[10.5px] font-bold text-emerald-700">
                                  {r.permission_codes.length}
                                  {totalCatalog > 0 ? `/${totalCatalog}` : ''} allowed
                                </Text>
                              </View>
                              {deniedCount > 0 ? (
                                <View className="rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5">
                                  <Text className="text-[10.5px] font-bold text-red-700">
                                    {deniedCount} denied
                                  </Text>
                                </View>
                              ) : null}
                            </View>

                            <View
                              className="flex-row items-center rounded-lg border px-2.5 py-1"
                              style={{ borderColor: `${accent}44`, backgroundColor: `${accent}10` }}
                            >
                              <KeyRound size={12} color={accent} />
                              <Text className="ml-1 text-[11px] font-bold" style={{ color: accent }}>
                                {canManageOverrides && !isLockedSuper
                                  ? 'Edit Permissions'
                                  : 'View Permissions'}
                              </Text>
                            </View>
                          </View>
                        </View>
                      </Card>
                    </TouchableOpacity>
                  );
                })}
              </>
            )
          )}
        </View>

        {/* CREATE USER DRAWER */}
        <BottomDrawer
          visible={modal.type === 'create'}
          title="Add New User"
          subtitle="Creates login account, profile & single role"
          error={modalError}
          onClose={() => setModal({ type: 'none' })}
          footer={
            <View className="flex-row gap-3">
              <Button label="Cancel" variant="secondary" className="flex-1" onPress={() => setModal({ type: 'none' })} />
              <Button label="Create User" className="flex-1" onPress={handleSubmit((v) => createMut.mutate(v))} loading={createMut.isPending} />
            </View>
          }
        >
          <Controller
            control={control}
            name="full_name"
            render={({ field }) => (
              <FormField label="Full Name *" placeholder="e.g., Priya Nair" value={field.value} onChangeText={field.onChange} error={createErrors.full_name?.message} />
            )}
          />
          <Controller
            control={control}
            name="email"
            render={({ field }) => (
              <FormField label="Email Address *" placeholder="priya@vidyagrid.school" keyboardType="email-address" autoCapitalize="none" value={field.value} onChangeText={field.onChange} error={createErrors.email?.message} />
            )}
          />
          <Controller
            control={control}
            name="phone"
            render={({ field }) => (
              <FormField label="Phone (optional)" placeholder="+91 9876543210" keyboardType="phone-pad" value={field.value ?? ''} onChangeText={field.onChange} />
            )}
          />
          <Controller
            control={control}
            name="password"
            render={({ field }) => (
              <FormField label="Password (leave blank to send invite email)" placeholder="Min 8 characters" secureTextEntry autoCapitalize="none" value={field.value ?? ''} onChangeText={field.onChange} error={createErrors.password?.message} />
            )}
          />

          <Text className="mb-1 text-xs font-semibold text-slate-600">Role (select one) *</Text>
          <View className="mb-3 flex-row flex-wrap gap-2">
            {assignableRoles.map((r) => {
              const picked = createRole === r.name;
              const accent = ROLE_ACCENT_COLORS[r.name as AppRole] ?? '#002776';
              return (
                <TouchableOpacity
                  key={r.id}
                  onPress={() => setCreateRole(r.name)}
                  className="rounded-xl border px-3 py-2"
                  style={{ borderColor: picked ? accent : '#CBD5E1', backgroundColor: picked ? accent : '#FFFFFF' }}
                >
                  <Text className="text-xs font-bold" style={{ color: picked ? '#FFFFFF' : '#334155' }}>
                    {r.display_name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {createRole === 'student' ? (
            <PersonSelectField
              label="Link Student Record (Optional)"
              modalTitle="Select Student to Link"
              value={createLinkedStudentId}
              onChange={setCreateLinkedStudentId}
              options={getStudentOptionsFor(null)}
              placeholder="Select student profile (or leave unlinked)"
              searchPlaceholder="Search by name or admission #..."
              emptyText="No unlinked students available"
              allowClear
              clearLabel="None (unlinked)"
            />
          ) : createRole === 'parent' ? (
            <Text className="mb-2 text-[11px] text-slate-500">
              Parent accounts can be linked to children under Students & Guardians.
            </Text>
          ) : (
            <PersonSelectField
              label="Link Staff / Teacher Record (Optional)"
              modalTitle="Select Staff Member to Link"
              value={createLinkedStaffId}
              onChange={setCreateLinkedStaffId}
              options={getStaffOptionsFor(null)}
              placeholder="Select staff profile (or leave unlinked)"
              searchPlaceholder="Search by name or employee code..."
              emptyText="No unlinked staff records available"
              allowClear
              clearLabel="None (unlinked)"
            />
          )}
        </BottomDrawer>

        {/* VIEW USER DRAWER */}
        <BottomDrawer
          visible={modal.type === 'view' && Boolean(activeUser)}
          title="User Profile"
          subtitle={activeUser?.email}
          onClose={() => setModal({ type: 'none' })}
          footer={
            activeUser ? (
              <View className="flex-row gap-2">
                <Button label="Edit User" className="flex-1" icon={<Pencil size={15} color="#FFFFFF" />} onPress={() => openEditModal(activeUser)} />
                {canManageOverrides ? (
                  <Button label="Overrides" variant="secondary" className="flex-1" icon={<KeyRound size={15} color="#334155" />} onPress={() => openOverridesModal(activeUser)} />
                ) : null}
              </View>
            ) : null
          }
        >
          {activeUser ? (
            (() => {
              const { role, accent } = getRoleInfo(activeUser);
              return (
                <>
                  <View className="mb-4 flex-row items-center rounded-2xl bg-slate-50 p-4">
                    <View className="mr-3.5 h-14 w-14 items-center justify-center rounded-2xl" style={{ backgroundColor: accent }}>
                      <Text className="text-lg font-extrabold text-white">{getInitials(activeUser.full_name)}</Text>
                    </View>
                    <View className="flex-1">
                      <Text className="text-base font-bold text-slate-900">{activeUser.full_name}</Text>
                      <Text className="text-xs text-slate-500">{activeUser.email}</Text>
                      <View className="mt-1.5 flex-row gap-1.5">
                        <Badge label={role?.display_name ?? 'No role'} tone="brand" />
                        <Badge label={activeUser.is_active ? 'Active' : 'Disabled'} tone={activeUser.is_active ? 'success' : 'danger'} />
                      </View>
                    </View>
                  </View>

                  <View className="gap-2 rounded-2xl border border-slate-200 p-3.5">
                    <Text className="text-xs text-slate-600">Phone: <Text className="font-semibold text-slate-900">{activeUser.phone ?? 'Not provided'}</Text></Text>
                    <Text className="text-xs text-slate-600">
                      Linked Record:{' '}
                      <Text className="font-semibold text-indigo-700">
                        {linkedRecordForView ? `${linkedRecordForView.kind}: ${linkedRecordForView.label}` : 'Not linked'}
                      </Text>
                    </Text>
                    <Text className="text-xs text-slate-600">Created: <Text className="font-semibold text-slate-900">{formatDate(activeUser.created_at)}</Text></Text>
                    <Text className="text-xs text-slate-600">
                      Permission Overrides:{' '}
                      <Text className="font-semibold text-slate-900">
                        {overridesQ.isLoading
                          ? 'Loading...'
                          : (overridesQ.data ?? []).length === 0
                          ? 'None (inherits role)'
                          : `${(overridesQ.data ?? []).length} custom rule(s)`}
                      </Text>
                    </Text>
                  </View>
                </>
              );
            })()
          ) : null}
        </BottomDrawer>

        {/* EDIT USER DRAWER */}
        <BottomDrawer
          visible={modal.type === 'edit' && Boolean(activeUser)}
          title="Edit User"
          subtitle={activeUser?.email}
          error={modalError}
          onClose={() => setModal({ type: 'none' })}
          footer={
            <View className="flex-row gap-3">
              <Button label="Cancel" variant="secondary" className="flex-1" onPress={() => setModal({ type: 'none' })} />
              <Button label="Save Changes" className="flex-1" onPress={() => updateMut.mutate()} loading={updateMut.isPending} />
            </View>
          }
        >
          {activeUser ? (
            <>
              <FormField label="Full Name *" value={editName} onChangeText={setEditName} />
              <FormField
                label="Email Address *"
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                value={editEmail}
                onChangeText={setEditEmail}
                placeholder="user@vidyagrid.school"
              />
              <FormField label="Phone" keyboardType="phone-pad" value={editPhone} onChangeText={setEditPhone} placeholder="+91 9876543210" />
              <FormField label="Reset Password (optional)" placeholder="Leave blank to keep current password" secureTextEntry autoCapitalize="none" value={editPassword} onChangeText={setEditPassword} />

              <Text className="mb-1 text-xs font-semibold text-slate-600">Assigned Role (one role only)</Text>
              <View className="mb-3 flex-row flex-wrap gap-2">
                {assignableRoles.map((r) => {
                  const picked = editRole === r.name;
                  const accent = ROLE_ACCENT_COLORS[r.name as AppRole] ?? '#002776';
                  return (
                    <TouchableOpacity
                      key={r.id}
                      onPress={() => setEditRole(r.name)}
                      className="rounded-xl border px-3 py-2"
                      style={{ borderColor: picked ? accent : '#CBD5E1', backgroundColor: picked ? accent : '#FFFFFF' }}
                    >
                      <Text className="text-xs font-bold" style={{ color: picked ? '#FFFFFF' : '#334155' }}>
                        {r.display_name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {editRole === 'student' ? (
                <PersonSelectField
                  label="Linked Student Record (Optional)"
                  modalTitle="Link / Unlink Student Record"
                  value={editLinkedStudentId}
                  onChange={setEditLinkedStudentId}
                  options={getStudentOptionsFor(activeUser.id)}
                  placeholder="Select student profile (or unlink)"
                  searchPlaceholder="Search by name or admission #..."
                  emptyText="No unlinked students available"
                  allowClear
                  clearLabel="None (unlink)"
                />
              ) : editRole === 'parent' ? (
                <Text className="mb-3 text-[11px] text-slate-500">
                  Parent accounts are linked to children under Students & Guardians.
                </Text>
              ) : (
                <PersonSelectField
                  label="Linked Staff / Teacher Record (Optional)"
                  modalTitle="Link / Unlink Staff Record"
                  value={editLinkedStaffId}
                  onChange={setEditLinkedStaffId}
                  options={getStaffOptionsFor(activeUser.id)}
                  placeholder="Select staff profile (or unlink)"
                  searchPlaceholder="Search by name or employee code..."
                  emptyText="No unlinked staff records available"
                  allowClear
                  clearLabel="None (unlink)"
                />
              )}

              <View className="mb-2 flex-row items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                <View className="flex-1 pr-3">
                  <Text className="text-sm font-semibold text-slate-900">Account Active</Text>
                  <Text className="text-[11px] text-slate-500">
                    {activeUser.id === currentProfile?.id
                      ? 'You cannot deactivate your own account.'
                      : 'Toggle off to temporarily block access.'}
                  </Text>
                </View>
                <AppSwitch
                  activeColor="#059669"
                  value={editActive}
                  accessibilityLabel="Account Active"
                  onValueChange={setEditActive}
                  disabled={activeUser.id === currentProfile?.id}
                />
              </View>
            </>
          ) : null}
        </BottomDrawer>

        {/* USER PERMISSION OVERRIDES EDITOR DRAWER */}
        <UserPermissionEditorDrawer
          user={modal.type === 'overrides' ? activeUser : null}
          userRole={activeUserRole}
          permissions={permsQ.data ?? []}
          overrides={overridesQ.data ?? []}
          isLoading={permsQ.isLoading || overridesQ.isLoading}
          isCurrentUser={Boolean(activeUser && activeUser.id === currentProfile?.id)}
          onRefreshAccess={refreshAccess}
          onClose={() => setModal({ type: 'none' })}
        />

        {/* ROLE PERMISSIONS EDITOR DRAWER */}
        <RolePermissionEditorDrawer
          role={modal.type === 'role_detail' ? activeRoleDetail : null}
          permissions={permsQ.data ?? []}
          isLoading={permsQ.isLoading}
          canEdit={canManageOverrides}
          isSuperAdmin={isSuperAdmin}
          isCurrentUserRole={Boolean(activeRoleDetail && activeRoleDetail.name === currentRoleName)}
          onRefreshAccess={refreshAccess}
          onClose={() => setModal({ type: 'none' })}
        />

        {/* DELETE CONFIRMATION */}
        <ConfirmDialog
          visible={Boolean(deleteTarget)}
          title={`Delete "${deleteTarget?.full_name ?? 'user'}"?`}
          message="This permanently removes their login account and profile. If linked history exists, the account will be safely deactivated instead."
          confirmLabel="Delete User"
          destructive
          loading={deleteMut.isPending}
          onConfirm={() => deleteMut.mutate()}
          onCancel={() => setDeleteTarget(null)}
        />
      </PermissionGate>
    </Screen>
  );
}
