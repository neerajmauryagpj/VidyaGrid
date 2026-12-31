import React, { useMemo, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Briefcase, Building2, Search, X } from 'lucide-react-native';
import { staffService } from '@/services/api';
import type { DepartmentItem, DesignationItem, StaffMember } from '@/types/database';
import { getErrorMessage } from '@/utils/format';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
} from '@/components/ui';
import { BottomDrawer, ModuleTopBar, RowActions } from '@/components/BottomDrawer';
import { useAppToast } from '@/hooks/useAppToast';

type SubTab = 'departments' | 'designations';
type DeleteTarget =
  | { kind: 'department'; item: DepartmentItem }
  | { kind: 'designation'; item: DesignationItem }
  | null;

interface DepartmentsDesignationsTabProps {
  schoolId: string;
  staffList: StaffMember[];
  canManage: boolean;
}

export function DepartmentsDesignationsTab({
  schoolId,
  staffList,
  canManage,
}: DepartmentsDesignationsTabProps) {
  const qc = useQueryClient();
  const appToast = useAppToast();

  const [subTab, setSubTab] = useState<SubTab>('departments');
  const [search, setSearch] = useState('');

  // Drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [drawerError, setDrawerError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);

  const departmentsQ = useQuery({
    queryKey: ['departments'],
    queryFn: () => staffService.getDepartments(),
    staleTime: 0,
  });

  const designationsQ = useQuery({
    queryKey: ['designations'],
    queryFn: () => staffService.getDesignations(),
    staleTime: 0,
  });

  const deptStaffCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of staffList) {
      if (!s.department_id) continue;
      counts.set(s.department_id, (counts.get(s.department_id) ?? 0) + 1);
    }
    return counts;
  }, [staffList]);

  const desigStaffCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of staffList) {
      if (!s.designation_id) continue;
      counts.set(s.designation_id, (counts.get(s.designation_id) ?? 0) + 1);
    }
    return counts;
  }, [staffList]);

  const filteredDepartments = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = departmentsQ.data ?? [];
    if (!q) return list;
    return list.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.code ?? '').toLowerCase().includes(q) ||
        (d.description ?? '').toLowerCase().includes(q)
    );
  }, [departmentsQ.data, search]);

  const filteredDesignations = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = designationsQ.data ?? [];
    if (!q) return list;
    return list.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.description ?? '').toLowerCase().includes(q)
    );
  }, [designationsQ.data, search]);

  const openCreate = () => {
    setDrawerError(null);
    setEditingId(null);
    setName('');
    setCode('');
    setDescription('');
    setIsActive(true);
    setDrawerOpen(true);
  };

  const openEditDepartment = (item: DepartmentItem) => {
    setDrawerError(null);
    setSubTab('departments');
    setEditingId(item.id);
    setName(item.name);
    setCode(item.code ?? '');
    setDescription(item.description ?? '');
    setIsActive(item.is_active);
    setDrawerOpen(true);
  };

  const openEditDesignation = (item: DesignationItem) => {
    setDrawerError(null);
    setSubTab('designations');
    setEditingId(item.id);
    setName(item.name);
    setCode('');
    setDescription(item.description ?? '');
    setIsActive(item.is_active);
    setDrawerOpen(true);
  };

  const refresh = async (key: 'departments' | 'designations') => {
    await qc.invalidateQueries({ queryKey: [key] });
    await qc.refetchQueries({ queryKey: [key], type: 'active' });
    void qc.invalidateQueries({ queryKey: ['staff'] });
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!schoolId) throw new Error('School record not found.');
      const trimmedName = name.trim();
      if (trimmedName.length < 2) {
        throw new Error(`Enter a ${subTab === 'departments' ? 'department' : 'designation'} name.`);
      }
      if (subTab === 'departments') {
        const payload = {
          name: trimmedName,
          code: code.trim() || null,
          description: description.trim() || null,
          is_active: isActive,
        };
        return editingId
          ? staffService.updateDepartment(editingId, payload)
          : staffService.createDepartment({ school_id: schoolId, ...payload });
      }
      const payload = {
        name: trimmedName,
        description: description.trim() || null,
        is_active: isActive,
      };
      return editingId
        ? staffService.updateDesignation(editingId, payload)
        : staffService.createDesignation({ school_id: schoolId, ...payload });
    },
    onSuccess: async () => {
      setDrawerOpen(false);
      await refresh(subTab);
      const label = subTab === 'departments' ? 'Department' : 'Designation';
      appToast.success(editingId ? `${label} updated.` : `${label} created.`, 'Saved');
    },
    onError: (err) => {
      const msg = getErrorMessage(err);
      setDrawerError(msg);
      appToast.error(msg);
    },
  });

  const deleteMut = useMutation({
    mutationFn: async () => {
      if (!deleteTarget) throw new Error('Nothing selected.');
      if (deleteTarget.kind === 'department') {
        await staffService.deleteDepartment(deleteTarget.item.id);
      } else {
        await staffService.deleteDesignation(deleteTarget.item.id);
      }
      return deleteTarget;
    },
    onSuccess: async (target) => {
      setDeleteTarget(null);
      await refresh(target.kind === 'department' ? 'departments' : 'designations');
      appToast.success(`Deleted "${target.item.name}".`);
    },
    onError: (err) => {
      setDeleteTarget(null);
      appToast.error(getErrorMessage(err, 'Cannot delete because staff members are assigned to it.'));
    },
  });

  const activeError = subTab === 'departments' ? departmentsQ.error : designationsQ.error;
  const activeLoading = subTab === 'departments' ? departmentsQ.isLoading : designationsQ.isLoading;

  return (
    <View>
      <ModuleTopBar
        title={subTab === 'departments' ? 'Departments' : 'Designations'}
        subtitle={
          subTab === 'departments'
            ? `${(departmentsQ.data ?? []).length} department(s)`
            : `${(designationsQ.data ?? []).length} designation(s)`
        }
        actionLabel={subTab === 'departments' ? 'Add Dept' : 'Add Role'}
        onAction={openCreate}
        hideAction={!canManage}
      />

      {/* Sub-tabs */}
      <View className="mb-3 flex-row rounded-xl bg-slate-200 p-1">
        <TouchableOpacity
          onPress={() => { setSubTab('departments'); setSearch(''); }}
          className={`flex-1 flex-row items-center justify-center gap-1.5 rounded-lg py-1.5 ${
            subTab === 'departments' ? 'bg-white' : 'bg-transparent'
          }`}
          style={subTab === 'departments' ? { elevation: 1 } : undefined}
        >
          <Building2 size={13} color={subTab === 'departments' ? '#002776' : '#475569'} />
          <Text className={`text-xs font-bold ${subTab === 'departments' ? 'text-indigo-700' : 'text-slate-600'}`}>
            Departments
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => { setSubTab('designations'); setSearch(''); }}
          className={`flex-1 flex-row items-center justify-center gap-1.5 rounded-lg py-1.5 ${
            subTab === 'designations' ? 'bg-white' : 'bg-transparent'
          }`}
          style={subTab === 'designations' ? { elevation: 1 } : undefined}
        >
          <Briefcase size={13} color={subTab === 'designations' ? '#002776' : '#475569'} />
          <Text className={`text-xs font-bold ${subTab === 'designations' ? 'text-indigo-700' : 'text-slate-600'}`}>
            Designations
          </Text>
        </TouchableOpacity>
      </View>

      {/* Search */}
      <View className="mb-3 flex-row items-center rounded-xl border border-slate-300 bg-white px-3">
        <Search size={15} color="#64748B" />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={`Search ${subTab}...`}
          placeholderTextColor="#94A3B8"
          className="ml-2 h-[38px] flex-1 text-xs text-slate-900"
        />
        {search ? (
          <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
            <X size={15} color="#64748B" />
          </TouchableOpacity>
        ) : null}
      </View>

      {activeLoading ? (
        <LoadingState />
      ) : activeError ? (
        <ErrorState
          message={getErrorMessage(activeError)}
          onRetry={() => {
            void departmentsQ.refetch();
            void designationsQ.refetch();
          }}
        />
      ) : subTab === 'departments' ? (
        filteredDepartments.length === 0 ? (
          <EmptyState
            title="No departments found"
            actionLabel={canManage ? 'Add Department' : undefined}
            onAction={openCreate}
          />
        ) : (
          filteredDepartments.map((dept) => {
            const count = deptStaffCounts.get(dept.id) ?? 0;
            return (
              <Card key={dept.id} className="mb-2 p-3">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="min-w-0 flex-1">
                    <View className="flex-row flex-wrap items-center gap-1.5">
                      <Text className="text-sm font-bold text-slate-900" numberOfLines={1}>
                        {dept.name}
                      </Text>
                      {dept.code ? <Badge label={dept.code} tone="brand" /> : null}
                      {!dept.is_active ? <Badge label="Inactive" tone="neutral" /> : null}
                    </View>
                    <Text className="mt-0.5 text-[11px] text-slate-500" numberOfLines={1}>
                      {count} staff member{count === 1 ? '' : 's'}
                      {dept.description ? ` · ${dept.description}` : ''}
                    </Text>
                  </View>
                  {canManage ? (
                    <RowActions
                      compact
                      onEdit={() => openEditDepartment(dept)}
                      onDelete={() => setDeleteTarget({ kind: 'department', item: dept })}
                    />
                  ) : null}
                </View>
              </Card>
            );
          })
        )
      ) : filteredDesignations.length === 0 ? (
        <EmptyState
          title="No designations found"
          actionLabel={canManage ? 'Add Designation' : undefined}
          onAction={openCreate}
        />
      ) : (
        filteredDesignations.map((desig) => {
          const count = desigStaffCounts.get(desig.id) ?? 0;
          return (
            <Card key={desig.id} className="mb-2 p-3">
              <View className="flex-row items-center justify-between gap-2">
                <View className="min-w-0 flex-1">
                  <View className="flex-row flex-wrap items-center gap-1.5">
                    <Text className="text-sm font-bold text-slate-900" numberOfLines={1}>
                      {desig.name}
                    </Text>
                    {!desig.is_active ? <Badge label="Inactive" tone="neutral" /> : null}
                  </View>
                  <Text className="mt-0.5 text-[11px] text-slate-500" numberOfLines={1}>
                    {count} staff member{count === 1 ? '' : 's'}
                    {desig.description ? ` · ${desig.description}` : ''}
                  </Text>
                </View>
                {canManage ? (
                  <RowActions
                    compact
                    onEdit={() => openEditDesignation(desig)}
                    onDelete={() => setDeleteTarget({ kind: 'designation', item: desig })}
                  />
                ) : null}
              </View>
            </Card>
          );
        })
      )}

      {/* Add / Edit Drawer */}
      <BottomDrawer
        visible={drawerOpen}
        title={
          editingId
            ? `Edit ${subTab === 'departments' ? 'Department' : 'Designation'}`
            : `Add ${subTab === 'departments' ? 'Department' : 'Designation'}`
        }
        error={drawerError}
        onClose={() => setDrawerOpen(false)}
        footer={
          <View className="flex-row gap-2">
            {editingId ? (
              <Button
                label="Delete"
                variant="danger"
                size="sm"
                onPress={() => {
                  const target: DeleteTarget =
                    subTab === 'departments'
                      ? {
                          kind: 'department',
                          item: {
                            id: editingId,
                            name,
                            code: code || null,
                            description: description || null,
                            is_active: isActive,
                          },
                        }
                      : {
                          kind: 'designation',
                          item: {
                            id: editingId,
                            name,
                            description: description || null,
                            is_active: isActive,
                          },
                        };
                  setDrawerOpen(false);
                  setTimeout(() => setDeleteTarget(target), 120);
                }}
              />
            ) : null}
            <Button
              label={editingId ? 'Save Changes' : `Create ${subTab === 'departments' ? 'Department' : 'Designation'}`}
              size="sm"
              className="flex-1"
              onPress={() => saveMut.mutate()}
              loading={saveMut.isPending}
            />
          </View>
        }
      >
        <FormField
          label={subTab === 'departments' ? 'Department Name *' : 'Designation Name *'}
          placeholder={subTab === 'departments' ? 'e.g., Science' : 'e.g., Senior Teacher'}
          value={name}
          onChangeText={setName}
        />
        {subTab === 'departments' ? (
          <FormField
            label="Department Code (optional)"
            placeholder="e.g., SCI"
            autoCapitalize="characters"
            value={code}
            onChangeText={setCode}
          />
        ) : null}
        <FormField
          label="Description (optional)"
          placeholder="Short description..."
          value={description}
          onChangeText={setDescription}
        />
        <Text className="mb-1.5 text-xs font-semibold text-slate-600">Status</Text>
        <View className="mb-2 flex-row gap-2">
          {[true, false].map((val) => {
            const picked = isActive === val;
            return (
              <TouchableOpacity
                key={String(val)}
                onPress={() => setIsActive(val)}
                className={`flex-1 items-center rounded-lg border py-2 ${
                  picked ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'
                }`}
              >
                <Text className={`text-xs font-semibold ${picked ? 'text-white' : 'text-slate-700'}`}>
                  {val ? 'Active' : 'Inactive'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </BottomDrawer>

      <ConfirmDialog
        visible={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.item.name ?? ''}"?`}
        message="This action cannot be undone. Items currently assigned to staff members cannot be deleted."
        confirmLabel="Delete"
        destructive
        loading={deleteMut.isPending}
        onConfirm={() => deleteMut.mutate()}
        onCancel={() => setDeleteTarget(null)}
      />
    </View>
  );
}
