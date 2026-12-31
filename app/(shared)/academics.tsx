import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { schoolService } from '@/services/api';
import { academicSessionSchema, holidaySchema, sectionSchema, subjectSchema } from '@/schemas';
import { PERMISSIONS } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import type { AcademicSession, ClassItem, HolidayItem, SectionItem, SubjectItem } from '@/types/database';
import { formatDate, getErrorMessage, titleCaseStatus } from '@/utils/format';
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
} from '@/components/ui';
import { BottomDrawer, ModuleTopBar, RowActions } from '@/components/BottomDrawer';
import { DatePickerField } from '@/components/DateTimePickerField';
import { useAppToast } from '@/hooks/useAppToast';

type SetupTab = 'sessions' | 'classes' | 'subjects' | 'holidays';
type DrawerKind = 'none' | 'session' | 'class' | 'section' | 'subject' | 'holiday';
type DeleteTarget =
  | { kind: 'session'; id: string; label: string }
  | { kind: 'class'; id: string; label: string }
  | { kind: 'section'; id: string; label: string }
  | { kind: 'subject'; id: string; label: string }
  | { kind: 'holiday'; id: string; label: string }
  | null;

const HOLIDAY_TYPES: HolidayItem['type'][] = ['national', 'festival', 'school', 'exam', 'vacation'];

export default function AcademicsScreen() {
  const { hasPermission } = useAuth();
  const canManage = hasPermission(PERMISSIONS.SETTINGS_MANAGE);
  const qc = useQueryClient();

  const [tab, setTab] = useState<SetupTab>('sessions');
  const [drawer, setDrawer] = useState<DrawerKind>('none');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [drawerError, setDrawerError] = useState<string | null>(null);
  const appToast = useAppToast();
  const setToast = (t: { kind: 'success' | 'error'; text: string } | null) => {
    if (!t) return;
    if (t.kind === 'success') appToast.success(t.text);
    else appToast.error(t.text);
  };
  const showDrawerError = (e: unknown) => {
    const msg = getErrorMessage(e);
    setDrawerError(msg);
    appToast.error(msg);
  };
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);

  // Form states
  const [sessionName, setSessionName] = useState('');
  const [sessionStart, setSessionStart] = useState('2027-04-01');
  const [sessionEnd, setSessionEnd] = useState('2028-03-31');

  const [newClassName, setNewClassName] = useState('');
  const [newClassCode, setNewClassCode] = useState('');

  const [secClassId, setSecClassId] = useState<string>('');
  const [secName, setSecName] = useState('');
  const [secRoom, setSecRoom] = useState('');
  const [secCapacity, setSecCapacity] = useState('40');

  const [subName, setSubName] = useState('');
  const [subCode, setSubCode] = useState('');

  const [holTitle, setHolTitle] = useState('');
  const [holDate, setHolDate] = useState('');
  const [holType, setHolType] = useState<HolidayItem['type']>('school');

  const schoolQ = useQuery({ queryKey: ['school'], queryFn: () => schoolService.getSchool() });
  const sessionsQ = useQuery({ queryKey: ['sessions'], queryFn: () => schoolService.getSessions(), staleTime: 0 });
  const classesQ = useQuery({ queryKey: ['classes'], queryFn: () => schoolService.getClasses(), staleTime: 0 });
  const sectionsQ = useQuery({ queryKey: ['sections'], queryFn: () => schoolService.getSections(), staleTime: 0 });
  const subjectsQ = useQuery({ queryKey: ['subjects'], queryFn: () => schoolService.getSubjects(), staleTime: 0 });
  const holidaysQ = useQuery({ queryKey: ['holidays'], queryFn: () => schoolService.getHolidays(), staleTime: 0 });

  const schoolId = schoolQ.data?.id;
  const activeSession = (sessionsQ.data ?? []).find((s) => s.is_active);
  const effectiveSecClassId = secClassId || classesQ.data?.[0]?.id || '';

  const openCreate = (kind: DrawerKind) => {
    setDrawerError(null);
    setEditingId(null);
    if (kind === 'session') {
      setSessionName('');
      setSessionStart('2027-04-01');
      setSessionEnd('2028-03-31');
    } else if (kind === 'class') {
      setNewClassName('');
      setNewClassCode('');
    } else if (kind === 'section') {
      setSecClassId(classesQ.data?.[0]?.id ?? '');
      setSecName('');
      setSecRoom('');
      setSecCapacity('40');
    } else if (kind === 'subject') {
      setSubName('');
      setSubCode('');
    } else if (kind === 'holiday') {
      setHolTitle('');
      setHolDate('');
      setHolType('school');
    }
    setDrawer(kind);
  };

  const editSession = (s: AcademicSession) => {
    setDrawerError(null);
    setEditingId(s.id);
    setSessionName(s.name);
    setSessionStart(s.start_date);
    setSessionEnd(s.end_date);
    setDrawer('session');
  };

  const editClass = (c: ClassItem) => {
    setDrawerError(null);
    setEditingId(c.id);
    setNewClassName(c.name);
    setNewClassCode(c.code ?? '');
    setDrawer('class');
  };

  const editSection = (sec: SectionItem) => {
    setDrawerError(null);
    setEditingId(sec.id);
    setSecClassId(sec.class_id);
    setSecName(sec.name);
    setSecRoom(sec.room_number ?? '');
    setSecCapacity(sec.capacity ? String(sec.capacity) : '');
    setDrawer('section');
  };

  const editSubject = (sub: SubjectItem) => {
    setDrawerError(null);
    setEditingId(sub.id);
    setSubName(sub.name);
    setSubCode(sub.code);
    setDrawer('subject');
  };

  const editHoliday = (h: HolidayItem) => {
    setDrawerError(null);
    setEditingId(h.id);
    setHolTitle(h.title);
    setHolDate(h.holiday_date);
    setHolType(h.type);
    setDrawer('holiday');
  };

  const refreshKey = async (key: string) => {
    await qc.invalidateQueries({ queryKey: [key] });
    await qc.refetchQueries({ queryKey: [key], type: 'active' });
  };

  const saveSessionMut = useMutation({
    mutationFn: async () => {
      if (!schoolId) throw new Error('School record not found.');
      const parsed = academicSessionSchema.safeParse({ name: sessionName, start_date: sessionStart, end_date: sessionEnd });
      if (!parsed.success) throw new Error(parsed.error.issues[0].message);
      return editingId
        ? schoolService.updateSession(editingId, parsed.data)
        : schoolService.createSession({ school_id: schoolId, ...parsed.data });
    },
    onSuccess: async () => {
      setDrawer('none');
      await refreshKey('sessions');
      setToast({ kind: 'success', text: editingId ? 'Session updated.' : 'Academic session created.' });
    },
    onError: showDrawerError,
  });

  const activateSessionMut = useMutation({
    mutationFn: async (sessionId: string) => {
      if (!schoolId) throw new Error('School record not found.');
      return schoolService.activateSession(schoolId, sessionId);
    },
    onSuccess: async () => {
      await refreshKey('sessions');
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      setToast({ kind: 'success', text: 'Active academic session switched.' });
    },
    onError: (e) => setToast({ kind: 'error', text: getErrorMessage(e) }),
  });

  const saveClassMut = useMutation({
    mutationFn: async () => {
      if (!schoolId) throw new Error('School record not found.');
      if (!newClassName.trim()) throw new Error('Enter a class name.');
      return editingId
        ? schoolService.updateClass(editingId, { name: newClassName.trim(), code: newClassCode.trim() || null })
        : schoolService.createClass({
            school_id: schoolId,
            name: newClassName.trim(),
            code: newClassCode.trim() || undefined,
            sort_order: (classesQ.data?.length ?? 0) + 1,
          });
    },
    onSuccess: async () => {
      setDrawer('none');
      await refreshKey('classes');
      setToast({ kind: 'success', text: editingId ? 'Class updated.' : 'Class created.' });
    },
    onError: showDrawerError,
  });

  const saveSectionMut = useMutation({
    mutationFn: async () => {
      if (!schoolId) throw new Error('School record not found.');
      const parsed = sectionSchema.safeParse({
        class_id: effectiveSecClassId,
        name: secName,
        room_number: secRoom || undefined,
        capacity: secCapacity ? Number(secCapacity) : undefined,
      });
      if (!parsed.success) throw new Error(parsed.error.issues[0].message);
      return editingId
        ? schoolService.updateSection(editingId, {
            class_id: parsed.data.class_id,
            name: parsed.data.name,
            room_number: parsed.data.room_number ?? null,
            capacity: parsed.data.capacity ?? null,
          })
        : schoolService.createSection({ school_id: schoolId, ...parsed.data });
    },
    onSuccess: async () => {
      setDrawer('none');
      await refreshKey('sections');
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      setToast({ kind: 'success', text: editingId ? 'Section updated.' : 'Section added.' });
    },
    onError: showDrawerError,
  });

  const saveSubjectMut = useMutation({
    mutationFn: async () => {
      if (!schoolId) throw new Error('School record not found.');
      const parsed = subjectSchema.safeParse({ name: subName, code: subCode });
      if (!parsed.success) throw new Error(parsed.error.issues[0].message);
      return editingId
        ? schoolService.updateSubject(editingId, parsed.data)
        : schoolService.createSubject({ school_id: schoolId, ...parsed.data });
    },
    onSuccess: async () => {
      setDrawer('none');
      await refreshKey('subjects');
      setToast({ kind: 'success', text: editingId ? 'Subject updated.' : 'Subject created.' });
    },
    onError: showDrawerError,
  });

  const saveHolidayMut = useMutation({
    mutationFn: async () => {
      if (!schoolId) throw new Error('School record not found.');
      const parsed = holidaySchema.safeParse({ title: holTitle, holiday_date: holDate, type: holType });
      if (!parsed.success) throw new Error(parsed.error.issues[0].message);
      return editingId
        ? schoolService.updateHoliday(editingId, parsed.data)
        : schoolService.createHoliday({ school_id: schoolId, session_id: activeSession?.id ?? null, ...parsed.data });
    },
    onSuccess: async () => {
      setDrawer('none');
      await refreshKey('holidays');
      setToast({ kind: 'success', text: editingId ? 'Holiday updated.' : 'Holiday added.' });
    },
    onError: showDrawerError,
  });

  const deleteMut = useMutation({
    mutationFn: async () => {
      if (!deleteTarget) throw new Error('Nothing selected.');
      if (deleteTarget.kind === 'session') await schoolService.deleteSession(deleteTarget.id);
      else if (deleteTarget.kind === 'class') await schoolService.deleteClass(deleteTarget.id);
      else if (deleteTarget.kind === 'section') await schoolService.deleteSection(deleteTarget.id);
      else if (deleteTarget.kind === 'subject') await schoolService.deleteSubject(deleteTarget.id);
      else if (deleteTarget.kind === 'holiday') await schoolService.deleteHoliday(deleteTarget.id);
      return deleteTarget;
    },
    onSuccess: async (target) => {
      setDeleteTarget(null);
      setDrawer('none');
      const keyMap = { session: 'sessions', class: 'classes', section: 'sections', subject: 'subjects', holiday: 'holidays' };
      await refreshKey(keyMap[target.kind]);
      if (target.kind === 'section' || target.kind === 'class') {
        void qc.invalidateQueries({ queryKey: ['dashboard'] });
      }
      setToast({ kind: 'success', text: `Deleted "${target.label}".` });
    },
    onError: (e) => {
      setDeleteTarget(null);
      setToast({ kind: 'error', text: getErrorMessage(e, 'Cannot delete because linked records exist.') });
    },
  });

  if (schoolQ.isLoading || classesQ.isLoading) return <Screen><LoadingState /></Screen>;

  const firstError = schoolQ.error ?? sessionsQ.error ?? classesQ.error ?? sectionsQ.error ?? subjectsQ.error ?? holidaysQ.error;
  if (firstError) {
    return (
      <Screen>
        <ErrorState
          message={getErrorMessage(firstError)}
          onRetry={() => {
            void schoolQ.refetch();
            void sessionsQ.refetch();
            void classesQ.refetch();
            void sectionsQ.refetch();
            void subjectsQ.refetch();
            void holidaysQ.refetch();
          }}
        />
      </Screen>
    );
  }

  const topActionConfig: Record<SetupTab, { label: string; drawer: DrawerKind; subtitle: string }> = {
    sessions: { label: 'New Session', drawer: 'session', subtitle: `${(sessionsQ.data ?? []).length} academic session(s)` },
    classes: { label: 'New Class', drawer: 'class', subtitle: `${(classesQ.data ?? []).length} classes · ${(sectionsQ.data ?? []).length} sections` },
    subjects: { label: 'New Subject', drawer: 'subject', subtitle: `${(subjectsQ.data ?? []).length} subject(s)` },
    holidays: { label: 'New Holiday', drawer: 'holiday', subtitle: `${(holidaysQ.data ?? []).length} scheduled holiday(s)` },
  };

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      <ModuleTopBar
        title={schoolQ.data?.name ?? 'Academic Setup'}
        subtitle={topActionConfig[tab].subtitle}
        actionLabel={topActionConfig[tab].label}
        onAction={() => openCreate(topActionConfig[tab].drawer)}
        secondaryActionLabel={tab === 'classes' && canManage ? 'Section' : undefined}
        onSecondaryAction={tab === 'classes' && canManage ? () => openCreate('section') : undefined}
        hideAction={!canManage}
      />

      <View className="mb-3 flex-row rounded-xl bg-slate-200 p-1">
        {(['sessions', 'classes', 'subjects', 'holidays'] as const).map((t) => (
          <TouchableOpacity
            key={t}
            onPress={() => { setToast(null); setTab(t); }}
            className={`flex-1 items-center rounded-lg py-1.5 ${tab === t ? 'bg-white' : 'bg-transparent'}`}
            style={tab === t ? { elevation: 1 } : undefined}
          >
            <Text className={`text-[11px] font-bold capitalize ${tab === t ? 'text-indigo-700' : 'text-slate-600'}`}>{t}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {tab === 'sessions' ? (
        (sessionsQ.data ?? []).length === 0 ? (
          <EmptyState title="No academic sessions" actionLabel={canManage ? 'New Session' : undefined} onAction={() => openCreate('session')} />
        ) : (
          (sessionsQ.data ?? []).map((s) => (
            <Card key={s.id} className="mb-2.5 p-3">
              <View className="flex-row items-center justify-between">
                <View className="flex-1 pr-2">
                  <Text className="text-sm font-bold text-slate-900">{s.name}</Text>
                  <Text className="text-xs text-slate-500">{formatDate(s.start_date)} — {formatDate(s.end_date)}</Text>
                </View>
                {s.is_active ? (
                  <Badge label="Active" tone="success" />
                ) : canManage ? (
                  <Button label="Set Active" variant="secondary" size="sm" onPress={() => activateSessionMut.mutate(s.id)} loading={activateSessionMut.isPending} />
                ) : (
                  <Badge label="Archived" tone="neutral" />
                )}
              </View>
              {canManage ? (
                <View className="mt-2 flex-row justify-end border-t border-slate-100 pt-2">
                  <RowActions
                    onEdit={() => editSession(s)}
                    onDelete={!s.is_active ? () => setDeleteTarget({ kind: 'session', id: s.id, label: s.name }) : undefined}
                  />
                </View>
              ) : null}
            </Card>
          ))
        )
      ) : null}

      {tab === 'classes' ? (
        (classesQ.data ?? []).length === 0 ? (
          <EmptyState title="No classes configured" actionLabel={canManage ? 'New Class' : undefined} onAction={() => openCreate('class')} />
        ) : (
          (classesQ.data ?? []).map((c) => {
            const clsSections = (sectionsQ.data ?? []).filter((s) => s.class_id === c.id);
            return (
              <Card key={c.id} className="mb-2.5 p-3">
                <View className="flex-row items-center justify-between">
                  <View className="flex-row items-center gap-1.5">
                    <Text className="text-sm font-bold text-slate-900">{c.name}</Text>
                    <Badge label={c.code ?? `#${c.sort_order}`} tone="brand" />
                  </View>
                  {canManage ? (
                    <RowActions
                      compact
                      onEdit={() => editClass(c)}
                      onDelete={() => setDeleteTarget({ kind: 'class', id: c.id, label: c.name })}
                    />
                  ) : null}
                </View>
                <View className="mt-2 gap-1.5">
                  {clsSections.length === 0 ? (
                    <Text className="text-[11px] text-slate-400">No sections yet</Text>
                  ) : (
                    clsSections.map((sec) => (
                      <View
                        key={sec.id}
                        className="flex-row items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5"
                      >
                        <TouchableOpacity
                          className="flex-1 pr-2"
                          disabled={!canManage}
                          onPress={() => editSection(sec)}
                        >
                          <Text className="text-xs font-bold text-slate-800">Section {sec.name}</Text>
                          <Text className="text-[10.5px] text-slate-500">
                            {[
                              sec.room_number ? `Room ${sec.room_number}` : null,
                              sec.capacity ? `Cap ${sec.capacity}` : null,
                            ]
                              .filter(Boolean)
                              .join(' · ') || 'No room assigned'}
                          </Text>
                        </TouchableOpacity>
                        {canManage ? (
                          <RowActions
                            compact
                            onEdit={() => editSection(sec)}
                            onDelete={() =>
                              setDeleteTarget({
                                kind: 'section',
                                id: sec.id,
                                label: `${c.name} - Section ${sec.name}`,
                              })
                            }
                          />
                        ) : null}
                      </View>
                    ))
                  )}
                </View>
              </Card>
            );
          })
        )
      ) : null}

      {tab === 'subjects' ? (
        (subjectsQ.data ?? []).length === 0 ? (
          <EmptyState title="No subjects added" actionLabel={canManage ? 'New Subject' : undefined} onAction={() => openCreate('subject')} />
        ) : (
          (subjectsQ.data ?? []).map((sub) => (
            <Card key={sub.id} className="mb-2 flex-row items-center justify-between p-3">
              <View className="flex-1 pr-2">
                <Text className="text-sm font-bold text-slate-900">{sub.name}</Text>
                <Text className="text-xs text-slate-500">Code: {sub.code}</Text>
              </View>
              {canManage ? (
                <RowActions
                  compact
                  onEdit={() => editSubject(sub)}
                  onDelete={() => setDeleteTarget({ kind: 'subject', id: sub.id, label: sub.name })}
                />
              ) : (
                <Badge label={sub.code} tone="info" />
              )}
            </Card>
          ))
        )
      ) : null}

      {tab === 'holidays' ? (
        (holidaysQ.data ?? []).length === 0 ? (
          <EmptyState title="No holidays scheduled" actionLabel={canManage ? 'New Holiday' : undefined} onAction={() => openCreate('holiday')} />
        ) : (
          (holidaysQ.data ?? []).map((h) => (
            <Card key={h.id} className="mb-2.5">
              <View className="flex-row items-center justify-between">
                <View className="flex-1 pr-2">
                  <Text className="text-sm font-bold text-slate-900">{h.title}</Text>
                  <Text className="text-xs text-slate-500">{formatDate(h.holiday_date)}</Text>
                </View>
                <Badge label={titleCaseStatus(h.type)} tone="warning" />
              </View>
              {canManage ? (
                <View className="mt-2.5 flex-row justify-end border-t border-slate-100 pt-2">
                  <RowActions
                    onEdit={() => editHoliday(h)}
                    onDelete={() => setDeleteTarget({ kind: 'holiday', id: h.id, label: h.title })}
                  />
                </View>
              ) : null}
            </Card>
          ))
        )
      ) : null}

      {/* DRAWERS */}
      <BottomDrawer
        visible={drawer === 'session'}
        title={editingId ? 'Edit Academic Session' : 'New Academic Session'}
        subtitle="Only one session can be active at a time."
        error={drawerError}
        onClose={() => setDrawer('none')}
        footer={<Button label={editingId ? 'Save Session' : 'Create Session'} onPress={() => saveSessionMut.mutate()} loading={saveSessionMut.isPending} />}
      >
        <FormField label="Session Name" placeholder="e.g., 2027-28" value={sessionName} onChangeText={setSessionName} />
        <DatePickerField label="Start Date" value={sessionStart} onChange={setSessionStart} />
        <DatePickerField label="End Date" value={sessionEnd} onChange={setSessionEnd} />
      </BottomDrawer>

      <BottomDrawer
        visible={drawer === 'class'}
        title={editingId ? 'Edit Class' : 'Add New Class'}
        error={drawerError}
        onClose={() => setDrawer('none')}
        footer={<Button label={editingId ? 'Save Class' : 'Create Class'} onPress={() => saveClassMut.mutate()} loading={saveClassMut.isPending} />}
      >
        <FormField label="Class Name" placeholder="e.g., Grade 12" value={newClassName} onChangeText={setNewClassName} />
        <FormField label="Code (optional)" placeholder="e.g., G12" value={newClassCode} onChangeText={setNewClassCode} />
      </BottomDrawer>

      <BottomDrawer
        visible={drawer === 'section'}
        title={editingId ? 'Edit Section' : 'Add Section to Class'}
        error={drawerError}
        onClose={() => setDrawer('none')}
        footer={
          <View className="flex-row gap-2">
            {editingId ? (
              <Button
                label="Delete"
                variant="danger"
                size="sm"
                onPress={() => {
                  const target = { kind: 'section' as const, id: editingId, label: `Section ${secName}` };
                  setDrawer('none');
                  setTimeout(() => setDeleteTarget(target), 120);
                }}
              />
            ) : null}
            <Button
              label={editingId ? 'Save Section' : 'Create Section'}
              size="sm"
              className="flex-1"
              onPress={() => saveSectionMut.mutate()}
              loading={saveSectionMut.isPending}
            />
          </View>
        }
      >
        <Text className="mb-1 text-xs font-semibold text-slate-600">Select Class</Text>
        <View className="mb-4 flex-row flex-wrap gap-1.5">
          {(classesQ.data ?? []).map((c) => {
            const picked = c.id === effectiveSecClassId;
            return (
              <TouchableOpacity
                key={c.id}
                onPress={() => setSecClassId(c.id)}
                className={`rounded-lg border px-3 py-1.5 ${picked ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
              >
                <Text className={`text-xs font-semibold ${picked ? 'text-white' : 'text-slate-700'}`}>{c.name}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <FormField label="Section Name" placeholder="e.g., C" value={secName} onChangeText={setSecName} />
        <FormField label="Room Number (optional)" placeholder="e.g., G10-C" value={secRoom} onChangeText={setSecRoom} />
        <FormField label="Capacity" keyboardType="number-pad" value={secCapacity} onChangeText={setSecCapacity} />
      </BottomDrawer>

      <BottomDrawer
        visible={drawer === 'subject'}
        title={editingId ? 'Edit Subject' : 'Add Subject'}
        error={drawerError}
        onClose={() => setDrawer('none')}
        footer={<Button label={editingId ? 'Save Subject' : 'Create Subject'} onPress={() => saveSubjectMut.mutate()} loading={saveSubjectMut.isPending} />}
      >
        <FormField label="Subject Name" placeholder="e.g., Computer Science" value={subName} onChangeText={setSubName} />
        <FormField label="Subject Code" placeholder="e.g., CS" autoCapitalize="characters" value={subCode} onChangeText={setSubCode} />
      </BottomDrawer>

      <BottomDrawer
        visible={drawer === 'holiday'}
        title={editingId ? 'Edit Holiday' : 'Add School Holiday'}
        error={drawerError}
        onClose={() => setDrawer('none')}
        footer={<Button label={editingId ? 'Save Holiday' : 'Add Holiday'} onPress={() => saveHolidayMut.mutate()} loading={saveHolidayMut.isPending} />}
      >
        <FormField label="Holiday Title" placeholder="e.g., Independence Day" value={holTitle} onChangeText={setHolTitle} />
        <DatePickerField label="Holiday Date" value={holDate} onChange={setHolDate} placeholder="Pick holiday date" />
        <Text className="mb-1 text-xs font-semibold text-slate-600">Type</Text>
        <View className="mb-2 flex-row flex-wrap gap-1.5">
          {HOLIDAY_TYPES.map((t) => (
            <TouchableOpacity
              key={t}
              onPress={() => setHolType(t)}
              className={`rounded-lg border px-3 py-1.5 ${holType === t ? 'border-amber-600 bg-amber-600' : 'border-slate-300 bg-white'}`}
            >
              <Text className={`text-xs font-semibold ${holType === t ? 'text-white' : 'text-slate-700'}`}>{titleCaseStatus(t)}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </BottomDrawer>

      <ConfirmDialog
        visible={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.label ?? 'item'}"?`}
        message="This action cannot be undone. Records referenced by students, attendance, or fees are protected by database constraints."
        confirmLabel="Delete"
        destructive
        loading={deleteMut.isPending}
        onConfirm={() => deleteMut.mutate()}
        onCancel={() => setDeleteTarget(null)}
      />
    </Screen>
  );
}
