import React, { useMemo, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, GraduationCap, Layers, Search, Users, X } from 'lucide-react-native';
import { homeworkService, schoolService, staffService } from '@/services/api';
import { PERMISSIONS } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import { useAppToast } from '@/hooks/useAppToast';
import type { HomeworkItem, LearningMaterial } from '@/types/database';
import { formatDate, getErrorMessage, titleCaseStatus, todayIsoDate } from '@/utils/format';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
  Screen,
  statusTone,
} from '@/components/ui';
import { BottomDrawer, LoadMoreBar, ModuleTopBar, RowActions } from '@/components/BottomDrawer';
import { DatePickerField } from '@/components/DateTimePickerField';
import { PersonAvatar, PersonSelectField, type PersonOption } from '@/components/PersonSelectField';
import { SelectDropdown, type DropdownOption } from '@/components/SelectDropdown';

type HomeworkTab = 'assignments' | 'materials';
type MaterialType = 'document' | 'video_link' | 'notes' | 'worksheet';
const MATERIAL_TYPES: MaterialType[] = ['document', 'video_link', 'notes', 'worksheet'];
const PAGE_SIZE = 15;

export default function HomeworkScreen() {
  const { profile, hasPermission } = useAuth();
  const qc = useQueryClient();
  const appToast = useAppToast();
  const schoolId = profile?.school_id ?? '';
  const canManage = hasPermission(PERMISSIONS.HOMEWORK_MANAGE);

  const [tab, setTab] = useState<HomeworkTab>('assignments');
  const [search, setSearch] = useState('');
  const [matTypeFilter, setMatTypeFilter] = useState<'all' | MaterialType>('all');
  const [limit, setLimit] = useState(PAGE_SIZE);

  // Homework Drawer
  const [hwDrawerOpen, setHwDrawerOpen] = useState(false);
  const [editingHwId, setEditingHwId] = useState<string | null>(null);
  const [hwError, setHwError] = useState<string | null>(null);
  const [hwForm, setHwForm] = useState({
    title: '',
    description: '',
    teacher_id: '',
    class_id: '',
    section_id: '',
    subject_id: '',
    due_date: todayIsoDate(),
    max_marks: '',
  });

  // Submissions Viewer Drawer
  const [submissionsTarget, setSubmissionsTarget] = useState<HomeworkItem | null>(null);

  // Material Drawer
  const [matDrawerOpen, setMatDrawerOpen] = useState(false);
  const [editingMatId, setEditingMatId] = useState<string | null>(null);
  const [matError, setMatError] = useState<string | null>(null);
  const [matForm, setMatForm] = useState({
    title: '',
    description: '',
    class_id: '',
    subject_id: '',
    material_type: 'document' as MaterialType,
    external_url: '',
  });

  const [deleteTarget, setDeleteTarget] = useState<
    { kind: 'homework'; item: HomeworkItem } | { kind: 'material'; item: LearningMaterial } | null
  >(null);

  // Queries
  const sessionsQ = useQuery({ queryKey: ['sessions'], queryFn: () => schoolService.getSessions(), staleTime: 0 });
  const classesQ = useQuery({ queryKey: ['classes'], queryFn: () => schoolService.getClasses(), staleTime: 0 });
  const sectionsQ = useQuery({ queryKey: ['sections'], queryFn: () => schoolService.getSections(), staleTime: 0 });
  const subjectsQ = useQuery({ queryKey: ['subjects'], queryFn: () => schoolService.getSubjects(), staleTime: 0 });
  const staffQ = useQuery({ queryKey: ['staff'], queryFn: () => staffService.list(), staleTime: 0 });

  const hwQ = useQuery({
    queryKey: ['homework'],
    queryFn: () => homeworkService.list(),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const submissionsQ = useQuery({
    queryKey: ['homework-submissions', submissionsTarget?.id],
    queryFn: () => homeworkService.getSubmissions(submissionsTarget!.id),
    enabled: Boolean(submissionsTarget?.id),
    staleTime: 0,
  });
  const matQ = useQuery({
    queryKey: ['learning-materials'],
    queryFn: () => homeworkService.getMaterials(),
    enabled: tab === 'materials',
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const activeSession = (sessionsQ.data ?? []).find((s) => s.is_active) ?? sessionsQ.data?.[0];

  const classOptions = useMemo<DropdownOption[]>(
    () => (classesQ.data ?? []).map((c) => ({ id: c.id, label: c.name })),
    [classesQ.data]
  );
  const hwSectionOptions = useMemo<DropdownOption[]>(
    () =>
      (sectionsQ.data ?? [])
        .filter((s) => !hwForm.class_id || s.class_id === hwForm.class_id)
        .map((s) => ({ id: s.id, label: `Section ${s.name}` })),
    [sectionsQ.data, hwForm.class_id]
  );
  const subjectOptions = useMemo<DropdownOption[]>(
    () => (subjectsQ.data ?? []).map((s) => ({ id: s.id, label: s.name, badge: s.code })),
    [subjectsQ.data]
  );
  const teacherOptions = useMemo<PersonOption[]>(
    () =>
      (staffQ.data ?? [])
        .filter((st) => st.is_active)
        .map((st) => ({
          id: st.id,
          name: st.name,
          subtitle: `${st.employee_code} · ${st.designations?.name ?? 'Teacher'}`,
        })),
    [staffQ.data]
  );

  const filteredHw = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (hwQ.data ?? []).filter((h) => {
      if (!q) return true;
      return (
        h.title.toLowerCase().includes(q) ||
        (h.subjects?.name ?? '').toLowerCase().includes(q) ||
        (h.classes?.name ?? '').toLowerCase().includes(q)
      );
    });
  }, [hwQ.data, search]);

  const filteredMat = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (matQ.data ?? []).filter((m) => {
      if (matTypeFilter !== 'all' && m.material_type !== matTypeFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        (m.subjects?.name ?? '').toLowerCase().includes(q) ||
        (m.classes?.name ?? '').toLowerCase().includes(q)
      );
    });
  }, [matQ.data, search, matTypeFilter]);

  const refreshAll = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['homework'] }),
      qc.invalidateQueries({ queryKey: ['learning-materials'] }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
  };

  // Mutations
  const saveHwMut = useMutation({
    mutationFn: async () => {
      if (!hwForm.title.trim()) throw new Error('Title is required.');
      if (!hwForm.description.trim()) throw new Error('Description is required.');
      if (!hwForm.teacher_id) throw new Error('Select a teacher.');
      if (!hwForm.class_id) throw new Error('Select a class.');
      if (!hwForm.subject_id) throw new Error('Select a subject.');
      const maxMarks = hwForm.max_marks.trim() ? Number(hwForm.max_marks) : null;
      const payload = {
        teacher_id: hwForm.teacher_id,
        class_id: hwForm.class_id,
        section_id: hwForm.section_id || null,
        subject_id: hwForm.subject_id,
        title: hwForm.title.trim(),
        description: hwForm.description.trim(),
        due_date: hwForm.due_date,
        max_marks: maxMarks,
      };
      if (editingHwId) return homeworkService.updateHomework(editingHwId, payload);
      if (!schoolId) throw new Error('School context missing.');
      return homeworkService.createHomework({
        school_id: schoolId,
        session_id: activeSession?.id ?? null,
        issue_date: todayIsoDate(),
        ...payload,
      });
    },
    onSuccess: async () => {
      const wasEdit = Boolean(editingHwId);
      setHwDrawerOpen(false);
      setEditingHwId(null);
      await refreshAll();
      appToast.success(wasEdit ? 'Homework updated.' : 'Homework assigned.');
    },
    onError: (e) => setHwError(getErrorMessage(e)),
  });

  const saveMatMut = useMutation({
    mutationFn: async () => {
      if (!matForm.title.trim()) throw new Error('Title is required.');
      if (!matForm.class_id) throw new Error('Select a class.');
      if (!matForm.subject_id) throw new Error('Select a subject.');
      const payload = {
        class_id: matForm.class_id,
        subject_id: matForm.subject_id,
        title: matForm.title.trim(),
        description: matForm.description.trim() || null,
        material_type: matForm.material_type,
        external_url: matForm.external_url.trim() || null,
      };
      if (editingMatId) return homeworkService.updateMaterial(editingMatId, payload);
      if (!schoolId) throw new Error('School context missing.');
      return homeworkService.createMaterial({ school_id: schoolId, ...payload });
    },
    onSuccess: async () => {
      const wasEdit = Boolean(editingMatId);
      setMatDrawerOpen(false);
      setEditingMatId(null);
      await refreshAll();
      appToast.success(wasEdit ? 'Material updated.' : 'Study material added.');
    },
    onError: (e) => setMatError(getErrorMessage(e)),
  });

  const deleteMut = useMutation({
    mutationFn: async () => {
      if (!deleteTarget) return;
      if (deleteTarget.kind === 'homework') await homeworkService.deleteHomework(deleteTarget.item.id);
      else await homeworkService.deleteMaterial(deleteTarget.item.id);
    },
    onSuccess: async () => {
      setDeleteTarget(null);
      await refreshAll();
      appToast.success('Deleted.');
    },
    onError: (e) => {
      setDeleteTarget(null);
      appToast.error(getErrorMessage(e));
    },
  });

  const openCreateHw = () => {
    setEditingHwId(null);
    setHwError(null);
    setHwForm({
      title: '',
      description: '',
      teacher_id: (staffQ.data ?? []).find((s) => s.is_active)?.id ?? '',
      class_id: classesQ.data?.[0]?.id ?? '',
      section_id: '',
      subject_id: subjectsQ.data?.[0]?.id ?? '',
      due_date: todayIsoDate(),
      max_marks: '',
    });
    setHwDrawerOpen(true);
  };

  const openEditHw = (h: HomeworkItem) => {
    setEditingHwId(h.id);
    setHwError(null);
    setHwForm({
      title: h.title,
      description: h.description,
      teacher_id: h.teacher_id,
      class_id: h.class_id,
      section_id: h.section_id ?? '',
      subject_id: h.subject_id,
      due_date: h.due_date,
      max_marks: '',
    });
    setHwDrawerOpen(true);
  };

  const openCreateMat = () => {
    setEditingMatId(null);
    setMatError(null);
    setMatForm({
      title: '',
      description: '',
      class_id: classesQ.data?.[0]?.id ?? '',
      subject_id: subjectsQ.data?.[0]?.id ?? '',
      material_type: 'document',
      external_url: '',
    });
    setMatDrawerOpen(true);
  };

  const openEditMat = (m: LearningMaterial) => {
    setEditingMatId(m.id);
    setMatError(null);
    setMatForm({
      title: m.title,
      description: '',
      class_id: m.class_id,
      subject_id: m.subject_id,
      material_type: m.material_type,
      external_url: m.external_url ?? '',
    });
    setMatDrawerOpen(true);
  };

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      {/* Tabs */}
      <View className="mb-4 flex-row rounded-xl bg-slate-200 p-1">
        {[
          { key: 'assignments' as const, label: 'Assignments' },
          { key: 'materials' as const, label: 'Materials' },
        ].map((t) => {
          const active = tab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              onPress={() => { setTab(t.key); setSearch(''); setLimit(PAGE_SIZE); }}
              className={`flex-1 items-center rounded-lg py-2.5 ${active ? 'bg-white' : 'bg-transparent'}`}
              style={active ? { elevation: 1 } : undefined}
            >
              <Text className={`text-xs font-bold ${active ? 'text-indigo-700' : 'text-slate-600'}`}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Search */}
      <View className="mb-3 flex-row items-center rounded-xl border border-slate-300 bg-white px-3">
        <Search size={15} color="#64748B" />
        <TextInput
          value={search}
          onChangeText={(v) => { setSearch(v); setLimit(PAGE_SIZE); }}
          placeholder="Search title, subject, or class..."
          placeholderTextColor="#94A3B8"
          className="ml-2 min-h-[40px] flex-1 text-xs text-slate-900"
        />
        {search ? (
          <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
            <X size={15} color="#64748B" />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* ASSIGNMENTS TAB */}
      {tab === 'assignments' ? (
        <>
          <ModuleTopBar
            title="Homework"
            subtitle={`${filteredHw.length} assignment${filteredHw.length === 1 ? '' : 's'}`}
            actionLabel="Assign"
            onAction={openCreateHw}
            hideAction={!canManage}
          />
          {hwQ.isLoading ? (
            <LoadingState />
          ) : hwQ.error ? (
            <ErrorState message={getErrorMessage(hwQ.error)} onRetry={() => void hwQ.refetch()} />
          ) : filteredHw.length === 0 ? (
            <EmptyState title="No homework assigned" />
          ) : (
            <>
              {filteredHw.slice(0, limit).map((h) => (
                <Card key={h.id} className="mb-3">
                  <View className="flex-row items-start justify-between">
                    <View className="flex-1 pr-2">
                      <Text className="text-sm font-bold text-slate-900">{h.title}</Text>
                      <Text className="text-[11px] text-slate-500">
                        {h.subjects?.name ?? 'Subject'} · {h.classes?.name}
                        {h.sections?.name ? ` - Sec ${h.sections.name}` : ' (All / No Section)'}
                      </Text>
                    </View>
                    <Badge label={`Due ${formatDate(h.due_date)}`} tone="warning" />
                  </View>
                  <Text className="mt-1.5 text-xs text-slate-600">{h.description}</Text>
                  <View className="mt-3 flex-row items-center justify-between border-t border-slate-100 pt-2">
                    <Button
                      label="Submissions"
                      variant="secondary"
                      icon={<Users size={13} color="#334155" />}
                      onPress={() => setSubmissionsTarget(h)}
                      className="min-h-[36px] px-3 py-1"
                    />
                    {canManage ? (
                      <RowActions
                        onEdit={() => openEditHw(h)}
                        onDelete={() => setDeleteTarget({ kind: 'homework', item: h })}
                      />
                    ) : null}
                  </View>
                </Card>
              ))}
              <LoadMoreBar
                shown={Math.min(limit, filteredHw.length)}
                total={filteredHw.length}
                hasMore={limit < filteredHw.length}
                onLoadMore={() => setLimit((n) => n + PAGE_SIZE)}
                label="assignments"
              />
            </>
          )}
        </>
      ) : null}

      {/* MATERIALS TAB */}
      {tab === 'materials' ? (
        <>
          <ModuleTopBar
            title="Learning Materials"
            subtitle={`${filteredMat.length} resource${filteredMat.length === 1 ? '' : 's'}`}
            actionLabel="Add Material"
            onAction={openCreateMat}
            hideAction={!canManage}
          />
          <View className="mb-3 flex-row flex-wrap gap-1.5">
            {(['all', ...MATERIAL_TYPES] as const).map((tp) => (
              <TouchableOpacity
                key={tp}
                onPress={() => { setMatTypeFilter(tp); setLimit(PAGE_SIZE); }}
                className={`rounded-full border px-3 py-1.5 ${matTypeFilter === tp ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
              >
                <Text className={`text-[11px] font-semibold ${matTypeFilter === tp ? 'text-white' : 'text-slate-700'}`}>
                  {tp === 'all' ? 'All' : titleCaseStatus(tp)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {matQ.isLoading ? (
            <LoadingState />
          ) : matQ.error ? (
            <ErrorState message={getErrorMessage(matQ.error)} onRetry={() => void matQ.refetch()} />
          ) : filteredMat.length === 0 ? (
            <EmptyState title="No study materials uploaded" />
          ) : (
            <>
              {filteredMat.slice(0, limit).map((m) => (
                <Card key={m.id} className="mb-2.5">
                  <View className="flex-row items-center justify-between">
                    <View className="flex-1 flex-row items-center pr-2">
                      <FileText size={18} color="#002776" />
                      <View className="ml-2.5 flex-1">
                        <Text className="text-sm font-semibold text-slate-900">{m.title}</Text>
                        <Text className="text-[11px] text-slate-500">{m.subjects?.name} · {m.classes?.name}</Text>
                      </View>
                    </View>
                    <Badge label={titleCaseStatus(m.material_type)} tone="info" />
                  </View>
                  {canManage ? (
                    <View className="mt-2.5 flex-row justify-end border-t border-slate-100 pt-2">
                      <RowActions
                        onEdit={() => openEditMat(m)}
                        onDelete={() => setDeleteTarget({ kind: 'material', item: m })}
                      />
                    </View>
                  ) : null}
                </Card>
              ))}
              <LoadMoreBar
                shown={Math.min(limit, filteredMat.length)}
                total={filteredMat.length}
                hasMore={limit < filteredMat.length}
                onLoadMore={() => setLimit((n) => n + PAGE_SIZE)}
                label="materials"
              />
            </>
          )}
        </>
      ) : null}

      {/* ASSIGN/EDIT HOMEWORK DRAWER */}
      <BottomDrawer
        visible={hwDrawerOpen}
        title={editingHwId ? 'Edit Homework' : 'Assign Homework'}
        error={hwError}
        onClose={() => { setHwDrawerOpen(false); setEditingHwId(null); }}
        footer={<Button label={editingHwId ? 'Update Homework' : 'Publish Homework'} loading={saveHwMut.isPending} onPress={() => saveHwMut.mutate()} />}
      >
        <FormField
          label="Title *"
          value={hwForm.title}
          onChangeText={(v) => setHwForm((f) => ({ ...f, title: v }))}
          placeholder="e.g. Algebra Practice Set 3"
        />
        <PersonSelectField
          label="Teacher *"
          value={hwForm.teacher_id}
          onChange={(id) => setHwForm((f) => ({ ...f, teacher_id: id }))}
          options={teacherOptions}
          placeholder="Select teacher"
        />
        <View className="flex-row gap-2.5">
          <View className="flex-1">
            <SelectDropdown
              label="Class *"
              value={hwForm.class_id}
              onChange={(id) => setHwForm((f) => ({ ...f, class_id: id, section_id: '' }))}
              options={classOptions}
              icon={<GraduationCap size={15} color="#002776" />}
            />
          </View>
          <View className="flex-1">
            <SelectDropdown
              label="Section (Optional)"
              value={hwForm.section_id}
              onChange={(id) => setHwForm((f) => ({ ...f, section_id: id }))}
              options={hwSectionOptions}
              placeholder="No Section"
              allowClear
              clearLabel="No Section (Class-level)"
              icon={<Layers size={15} color={hwForm.section_id ? '#002776' : '#94A3B8'} />}
            />
          </View>
        </View>
        <SelectDropdown
          label="Subject *"
          value={hwForm.subject_id}
          onChange={(id) => setHwForm((f) => ({ ...f, subject_id: id }))}
          options={subjectOptions}
        />
        <DatePickerField
          label="Due Date *"
          value={hwForm.due_date}
          onChange={(v) => setHwForm((f) => ({ ...f, due_date: v }))}
        />
        <FormField
          label="Description *"
          value={hwForm.description}
          onChangeText={(v) => setHwForm((f) => ({ ...f, description: v }))}
          multiline
          placeholder="Instructions for students..."
        />
        <FormField
          label="Max Marks (Optional)"
          value={hwForm.max_marks}
          onChangeText={(v) => setHwForm((f) => ({ ...f, max_marks: v }))}
          keyboardType="numeric"
        />
      </BottomDrawer>

      {/* SUBMISSIONS DRAWER */}
      <BottomDrawer
        visible={Boolean(submissionsTarget)}
        title="Submissions"
        subtitle={submissionsTarget?.title}
        onClose={() => setSubmissionsTarget(null)}
      >
        {submissionsQ.isLoading ? (
          <LoadingState />
        ) : submissionsQ.error ? (
          <ErrorState message={getErrorMessage(submissionsQ.error)} onRetry={() => void submissionsQ.refetch()} />
        ) : (submissionsQ.data ?? []).length === 0 ? (
          <EmptyState title="No submissions yet" description="Student submissions will appear here once turned in." />
        ) : (
          (submissionsQ.data ?? []).map((sub) => {
            const sName = sub.students ? `${sub.students.first_name} ${sub.students.last_name}` : 'Student';
            return (
              <Card key={sub.id} className="mb-2.5">
                <View className="flex-row items-center justify-between">
                  <View className="flex-1 flex-row items-center pr-2">
                    <PersonAvatar name={sName} size={34} />
                    <View className="ml-2.5 flex-1">
                      <Text className="text-xs font-bold text-slate-900">{sName}</Text>
                      <Text className="text-[10px] text-slate-500">Submitted {formatDate(sub.submitted_at)}</Text>
                    </View>
                  </View>
                  <Badge label={titleCaseStatus(sub.status)} tone={statusTone(sub.status)} />
                </View>
                {sub.content ? <Text className="mt-2 text-xs text-slate-600">{sub.content}</Text> : null}
              </Card>
            );
          })
        )}
      </BottomDrawer>

      {/* CREATE/EDIT MATERIAL DRAWER */}
      <BottomDrawer
        visible={matDrawerOpen}
        title={editingMatId ? 'Edit Study Material' : 'Add Study Material'}
        error={matError}
        onClose={() => { setMatDrawerOpen(false); setEditingMatId(null); }}
        footer={<Button label={editingMatId ? 'Update Material' : 'Save Material'} loading={saveMatMut.isPending} onPress={() => saveMatMut.mutate()} />}
      >
        <FormField
          label="Title *"
          value={matForm.title}
          onChangeText={(v) => setMatForm((f) => ({ ...f, title: v }))}
          placeholder="e.g. Chapter 4 Notes"
        />
        <View className="flex-row gap-2.5">
          <View className="flex-1">
            <SelectDropdown
              label="Class *"
              value={matForm.class_id}
              onChange={(id) => setMatForm((f) => ({ ...f, class_id: id }))}
              options={classOptions}
              icon={<GraduationCap size={15} color="#002776" />}
            />
          </View>
          <View className="flex-1">
            <SelectDropdown
              label="Subject *"
              value={matForm.subject_id}
              onChange={(id) => setMatForm((f) => ({ ...f, subject_id: id }))}
              options={subjectOptions}
            />
          </View>
        </View>
        <Text className="mb-1 text-xs font-semibold text-slate-600">Type *</Text>
        <View className="mb-3 flex-row flex-wrap gap-1.5">
          {MATERIAL_TYPES.map((tp) => (
            <TouchableOpacity
              key={tp}
              onPress={() => setMatForm((f) => ({ ...f, material_type: tp }))}
              className={`rounded-lg border px-3 py-1.5 ${
                matForm.material_type === tp ? 'border-indigo-700 bg-indigo-50' : 'border-slate-300 bg-white'
              }`}
            >
              <Text className={`text-xs font-semibold ${matForm.material_type === tp ? 'text-indigo-700' : 'text-slate-600'}`}>
                {titleCaseStatus(tp)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <FormField
          label="External Link / URL (Optional)"
          value={matForm.external_url}
          onChangeText={(v) => setMatForm((f) => ({ ...f, external_url: v }))}
          autoCapitalize="none"
          placeholder="https://..."
        />
        <FormField
          label="Description (Optional)"
          value={matForm.description}
          onChangeText={(v) => setMatForm((f) => ({ ...f, description: v }))}
          multiline
        />
      </BottomDrawer>

      <ConfirmDialog
        visible={Boolean(deleteTarget)}
        title={deleteTarget?.kind === 'homework' ? 'Delete Homework?' : 'Delete Material?'}
        message="This action cannot be undone."
        confirmLabel="Delete"
        destructive
        loading={deleteMut.isPending}
        onConfirm={() => deleteMut.mutate()}
        onCancel={() => setDeleteTarget(null)}
      />
    </Screen>
  );
}
