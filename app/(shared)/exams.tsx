import React, { useMemo, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, GraduationCap, Lock, PenSquare, Search, X } from 'lucide-react-native';
import {
  examsService,
  schoolService,
  studentsService,
  type ExamSubjectRow,
} from '@/services/api';
import { PERMISSIONS } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import { useAppToast } from '@/hooks/useAppToast';
import type { Examination } from '@/types/database';
import { formatDate, getErrorMessage, titleCaseStatus, todayIsoDate } from '@/utils/format';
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
  statusTone,
} from '@/components/ui';
import { BottomDrawer, LoadMoreBar, ModuleTopBar, RowActions } from '@/components/BottomDrawer';
import { DatePickerField } from '@/components/DateTimePickerField';
import { PersonAvatar, PersonSelectField, type PersonOption } from '@/components/PersonSelectField';
import { SelectDropdown, type DropdownOption } from '@/components/SelectDropdown';

type ExamTab = 'exams' | 'marks' | 'cards';
const PAGE_SIZE = 15;

export default function ExamsScreen() {
  const { profile, hasPermission } = useAuth();
  const qc = useQueryClient();
  const appToast = useAppToast();
  const schoolId = profile?.school_id ?? '';
  const canCreate = hasPermission(PERMISSIONS.EXAMS_CREATE);
  const canEnterMarks = hasPermission(PERMISSIONS.EXAMS_ENTER_MARKS) || hasPermission(PERMISSIONS.EXAMS_EDIT_MARKS);
  const canPublish = hasPermission(PERMISSIONS.EXAMS_PUBLISH_RESULTS);

  const [tab, setTab] = useState<ExamTab>('exams');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [limit, setLimit] = useState(PAGE_SIZE);

  // Create/Edit Exam Drawer
  const [examDrawerOpen, setExamDrawerOpen] = useState(false);
  const [editingExamId, setEditingExamId] = useState<string | null>(null);
  const [examError, setExamError] = useState<string | null>(null);
  const [examForm, setExamForm] = useState({
    name: '',
    exam_type_id: '',
    start_date: todayIsoDate(),
    end_date: todayIsoDate(),
  });

  // Add Exam Subject Drawer
  const [esDrawerOpen, setEsDrawerOpen] = useState(false);
  const [esError, setEsError] = useState<string | null>(null);
  const [esForm, setEsForm] = useState({
    examination_id: '',
    class_id: '',
    subject_id: '',
    max_marks: '100',
    pass_marks: '33',
  });

  // Marks Entry Drawer
  const [marksTarget, setMarksTarget] = useState<ExamSubjectRow | null>(null);
  const [marksDraft, setMarksDraft] = useState<Record<string, { score: string; absent: boolean }>>({});
  const [marksError, setMarksError] = useState<string | null>(null);

  // Generate Report Card Drawer
  const [cardDrawerOpen, setCardDrawerOpen] = useState(false);
  const [cardError, setCardError] = useState<string | null>(null);
  const [cardForm, setCardForm] = useState({ examination_id: '', student_id: '' });

  // Publish / Delete confirms
  const [publishExamId, setPublishExamId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<
    { kind: 'exam'; item: Examination } | { kind: 'subject'; item: ExamSubjectRow } | null
  >(null);

  // Queries
  const sessionsQ = useQuery({ queryKey: ['sessions'], queryFn: () => schoolService.getSessions(), staleTime: 0 });
  const classesQ = useQuery({ queryKey: ['classes'], queryFn: () => schoolService.getClasses(), staleTime: 0 });
  const subjectsQ = useQuery({ queryKey: ['subjects'], queryFn: () => schoolService.getSubjects(), staleTime: 0 });
  const examTypesQ = useQuery({ queryKey: ['exam-types'], queryFn: () => examsService.getExamTypes(), staleTime: 0 });
  const examsQ = useQuery({
    queryKey: ['exams'],
    queryFn: () => examsService.list(),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const examSubjectsQ = useQuery({
    queryKey: ['exam-subjects'],
    queryFn: () => examsService.getExamSubjects(),
    enabled: tab === 'marks',
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const rosterQ = useQuery({
    queryKey: ['marks-roster', marksTarget?.class_id],
    queryFn: () => studentsService.getRoster(marksTarget!.class_id, undefined),
    enabled: Boolean(marksTarget?.class_id),
    staleTime: 0,
  });
  const existingMarksQ = useQuery({
    queryKey: ['marks', marksTarget?.id],
    queryFn: () => examsService.getMarks(marksTarget!.id),
    enabled: Boolean(marksTarget?.id),
    staleTime: 0,
  });
  const cardsQ = useQuery({
    queryKey: ['report-cards'],
    queryFn: () => examsService.getReportCards(),
    enabled: tab === 'cards',
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const studentsQ = useQuery({
    queryKey: ['students-picker-exams'],
    queryFn: () => studentsService.listPaged({ status: 'active', page: 0, pageSize: 100 }),
    enabled: cardDrawerOpen,
    staleTime: 0,
  });

  const activeSession = (sessionsQ.data ?? []).find((s) => s.is_active) ?? sessionsQ.data?.[0];

  const examOptions = useMemo<DropdownOption[]>(
    () => (examsQ.data ?? []).map((e) => ({ id: e.id, label: e.name, badge: titleCaseStatus(e.status) })),
    [examsQ.data]
  );
  const examTypeOptions = useMemo<DropdownOption[]>(
    () => (examTypesQ.data ?? []).map((t) => ({ id: t.id, label: t.name, badge: `${t.weightage}%` })),
    [examTypesQ.data]
  );
  const classOptions = useMemo<DropdownOption[]>(
    () => (classesQ.data ?? []).map((c) => ({ id: c.id, label: c.name })),
    [classesQ.data]
  );
  const subjectOptions = useMemo<DropdownOption[]>(
    () => (subjectsQ.data ?? []).map((s) => ({ id: s.id, label: s.name, badge: s.code })),
    [subjectsQ.data]
  );
  const studentOptions = useMemo<PersonOption[]>(
    () =>
      (studentsQ.data?.items ?? []).map((st) => ({
        id: st.id,
        name: `${st.first_name} ${st.last_name}`.trim(),
        subtitle: st.admission_number,
      })),
    [studentsQ.data]
  );

  const filteredExams = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (examsQ.data ?? []).filter((e) => {
      if (statusFilter !== 'all' && e.status !== statusFilter) return false;
      if (!q) return true;
      return e.name.toLowerCase().includes(q);
    });
  }, [examsQ.data, search, statusFilter]);

  const filteredSubjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (examSubjectsQ.data ?? []).filter((es) => {
      if (!q) return true;
      return (
        (es.examinations?.name ?? '').toLowerCase().includes(q) ||
        (es.classes?.name ?? '').toLowerCase().includes(q) ||
        (es.subjects?.name ?? '').toLowerCase().includes(q)
      );
    });
  }, [examSubjectsQ.data, search]);

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (cardsQ.data ?? []).filter((rc) => {
      if (statusFilter !== 'all' && rc.result !== statusFilter) return false;
      if (!q) return true;
      const name = rc.students ? `${rc.students.first_name} ${rc.students.last_name}`.toLowerCase() : '';
      return name.includes(q) || (rc.examinations?.name ?? '').toLowerCase().includes(q);
    });
  }, [cardsQ.data, search, statusFilter]);

  const refreshExams = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['exams'] }),
      qc.invalidateQueries({ queryKey: ['exam-subjects'] }),
      qc.invalidateQueries({ queryKey: ['report-cards'] }),
    ]);
  };

  // Mutations
  const saveExamMut = useMutation({
    mutationFn: async () => {
      if (!examForm.name.trim()) throw new Error('Enter examination name.');
      if (examForm.end_date < examForm.start_date) throw new Error('End date cannot be earlier than start date.');
      const payload = {
        name: examForm.name.trim(),
        exam_type_id: examForm.exam_type_id || null,
        start_date: examForm.start_date,
        end_date: examForm.end_date,
      };
      if (editingExamId) return examsService.updateExam(editingExamId, payload);
      if (!schoolId || !activeSession?.id) throw new Error('Active session missing.');
      return examsService.createExam({ school_id: schoolId, session_id: activeSession.id, ...payload });
    },
    onSuccess: async () => {
      const wasEdit = Boolean(editingExamId);
      setExamDrawerOpen(false);
      setEditingExamId(null);
      await refreshExams();
      appToast.success(wasEdit ? 'Examination updated.' : 'Examination scheduled.');
    },
    onError: (e) => setExamError(getErrorMessage(e)),
  });

  const addEsMut = useMutation({
    mutationFn: async () => {
      if (!schoolId) throw new Error('School context missing.');
      if (!esForm.examination_id) throw new Error('Select an examination.');
      if (!esForm.class_id) throw new Error('Select a class.');
      if (!esForm.subject_id) throw new Error('Select a subject.');
      const maxM = Number(esForm.max_marks);
      const passM = Number(esForm.pass_marks);
      if (!Number.isFinite(maxM) || maxM <= 0) throw new Error('Enter valid max marks.');
      if (!Number.isFinite(passM) || passM < 0 || passM > maxM) throw new Error('Pass marks must be between 0 and max marks.');
      return examsService.createExamSubject({
        school_id: schoolId,
        examination_id: esForm.examination_id,
        class_id: esForm.class_id,
        subject_id: esForm.subject_id,
        max_marks: maxM,
        pass_marks: passM,
      });
    },
    onSuccess: async () => {
      setEsDrawerOpen(false);
      await refreshExams();
      appToast.success('Exam subject configured.');
    },
    onError: (e) => setEsError(getErrorMessage(e)),
  });

  const saveMarksMut = useMutation({
    mutationFn: async () => {
      if (!marksTarget) throw new Error('No exam subject selected.');
      const entries = (rosterQ.data ?? []).map((enr) => {
        const sid = enr.student_id;
        const existing = existingMarksQ.data?.find((m) => m.student_id === sid);
        const draft = marksDraft[sid];
        const isAbsent = draft ? draft.absent : Boolean(existing?.is_absent);
        const rawScore = draft ? draft.score : existing?.obtained_marks != null ? String(existing.obtained_marks) : '';
        return {
          student_id: sid,
          is_absent: isAbsent,
          obtained_marks: isAbsent || rawScore === '' ? null : Number(rawScore),
        };
      });
      return examsService.saveMarks(marksTarget.id, entries);
    },
    onSuccess: async (res) => {
      setMarksTarget(null);
      await refreshExams();
      appToast.success(`Saved marks for ${res.saved_count} student(s).`);
    },
    onError: (e) => setMarksError(getErrorMessage(e)),
  });

  const publishMut = useMutation({
    mutationFn: (examId: string) => examsService.publishResults(examId),
    onSuccess: async () => {
      setPublishExamId(null);
      await refreshExams();
      appToast.success('Results locked and report cards generated.', 'Published');
    },
    onError: (e) => {
      setPublishExamId(null);
      appToast.error(getErrorMessage(e), 'Publish Failed');
    },
  });

  const genCardMut = useMutation({
    mutationFn: async () => {
      if (!cardForm.examination_id) throw new Error('Select an examination.');
      if (!cardForm.student_id) throw new Error('Select a student.');
      return examsService.generateReportCard(cardForm.examination_id, cardForm.student_id);
    },
    onSuccess: async () => {
      setCardDrawerOpen(false);
      await refreshExams();
      appToast.success('Report card generated.');
    },
    onError: (e) => setCardError(getErrorMessage(e)),
  });

  const deleteMut = useMutation({
    mutationFn: async () => {
      if (!deleteTarget) return;
      if (deleteTarget.kind === 'exam') await examsService.deleteExam(deleteTarget.item.id);
      else await examsService.deleteExamSubject(deleteTarget.item.id);
    },
    onSuccess: async () => {
      setDeleteTarget(null);
      await refreshExams();
      appToast.success('Record deleted.');
    },
    onError: (e) => {
      setDeleteTarget(null);
      appToast.error(getErrorMessage(e));
    },
  });

  const openCreateExam = () => {
    setEditingExamId(null);
    setExamError(null);
    setExamForm({
      name: '',
      exam_type_id: examTypesQ.data?.[0]?.id ?? '',
      start_date: todayIsoDate(),
      end_date: todayIsoDate(),
    });
    setExamDrawerOpen(true);
  };

  const openEditExam = (ex: Examination) => {
    setEditingExamId(ex.id);
    setExamError(null);
    setExamForm({
      name: ex.name,
      exam_type_id: '',
      start_date: ex.start_date,
      end_date: ex.end_date,
    });
    setExamDrawerOpen(true);
  };

  const openMarksEntry = (es: ExamSubjectRow) => {
    setMarksError(null);
    setMarksDraft({});
    setMarksTarget(es);
  };

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      {/* Tabs */}
      <View className="mb-4 flex-row rounded-xl bg-slate-200 p-1">
        {[
          { key: 'exams' as const, label: 'Exams' },
          { key: 'marks' as const, label: 'Marks' },
          { key: 'cards' as const, label: 'Report Cards' },
        ].map((t) => {
          const active = tab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              onPress={() => { setTab(t.key); setSearch(''); setStatusFilter('all'); setLimit(PAGE_SIZE); }}
              className={`flex-1 items-center rounded-lg py-2.5 ${active ? 'bg-white' : 'bg-transparent'}`}
              style={active ? { elevation: 1 } : undefined}
            >
              <Text className={`text-[11px] font-bold ${active ? 'text-indigo-700' : 'text-slate-600'}`}>{t.label}</Text>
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
          placeholder="Search exams, classes, subjects, or students..."
          placeholderTextColor="#94A3B8"
          className="ml-2 min-h-[40px] flex-1 text-xs text-slate-900"
        />
        {search ? (
          <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
            <X size={15} color="#64748B" />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* EXAMS TAB */}
      {tab === 'exams' ? (
        <>
          <ModuleTopBar
            title="Examinations"
            subtitle={`${filteredExams.length} scheduled`}
            actionLabel="New Exam"
            onAction={openCreateExam}
            hideAction={!canCreate}
          />
          <View className="mb-3 flex-row flex-wrap gap-1.5">
            {['all', 'scheduled', 'ongoing', 'published'].map((st) => (
              <TouchableOpacity
                key={st}
                onPress={() => { setStatusFilter(st); setLimit(PAGE_SIZE); }}
                className={`rounded-full border px-3 py-1.5 ${statusFilter === st ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
              >
                <Text className={`text-[11px] font-semibold capitalize ${statusFilter === st ? 'text-white' : 'text-slate-700'}`}>{st}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {examsQ.isLoading ? (
            <LoadingState />
          ) : examsQ.error ? (
            <ErrorState message={getErrorMessage(examsQ.error)} onRetry={() => void examsQ.refetch()} />
          ) : filteredExams.length === 0 ? (
            <EmptyState title="No examinations scheduled" />
          ) : (
            <>
              {filteredExams.slice(0, limit).map((ex) => (
                <Card key={ex.id} className="mb-3">
                  <View className="flex-row items-start justify-between">
                    <View className="flex-1 pr-2">
                      <Text className="text-sm font-bold text-slate-900">{ex.name}</Text>
                      <Text className="text-[11px] text-slate-500">
                        {formatDate(ex.start_date)} – {formatDate(ex.end_date)}
                      </Text>
                    </View>
                    <Badge label={titleCaseStatus(ex.status)} tone={statusTone(ex.status)} />
                  </View>
                  <View className="mt-3 flex-row items-center justify-between gap-2 border-t border-slate-100 pt-2.5">
                    {ex.status !== 'published' && canPublish ? (
                      <Button
                        label="Publish & Lock"
                        variant="secondary"
                        icon={<Lock size={13} color="#334155" />}
                        onPress={() => setPublishExamId(ex.id)}
                        className="min-h-[36px] px-3 py-1"
                      />
                    ) : <View />}
                    {canCreate && ex.status !== 'published' ? (
                      <RowActions
                        onEdit={() => openEditExam(ex)}
                        onDelete={() => setDeleteTarget({ kind: 'exam', item: ex })}
                      />
                    ) : null}
                  </View>
                </Card>
              ))}
              <LoadMoreBar
                shown={Math.min(limit, filteredExams.length)}
                total={filteredExams.length}
                hasMore={limit < filteredExams.length}
                onLoadMore={() => setLimit((n) => n + PAGE_SIZE)}
                label="exams"
              />
            </>
          )}
        </>
      ) : null}

      {/* SUBJECTS & MARKS TAB */}
      {tab === 'marks' ? (
        <>
          <ModuleTopBar
            title="Exam Subjects & Marks"
            subtitle={`${filteredSubjects.length} configured`}
            actionLabel="Add Subject"
            onAction={() => {
              setEsError(null);
              setEsForm({
                examination_id: examsQ.data?.[0]?.id ?? '',
                class_id: classesQ.data?.[0]?.id ?? '',
                subject_id: subjectsQ.data?.[0]?.id ?? '',
                max_marks: '100',
                pass_marks: '33',
              });
              setEsDrawerOpen(true);
            }}
            hideAction={!canCreate}
          />

          {examSubjectsQ.isLoading ? (
            <LoadingState />
          ) : examSubjectsQ.error ? (
            <ErrorState message={getErrorMessage(examSubjectsQ.error)} onRetry={() => void examSubjectsQ.refetch()} />
          ) : filteredSubjects.length === 0 ? (
            <EmptyState title="No exam subjects added" description="Add subjects to an examination to start entering marks." />
          ) : (
            <>
              {filteredSubjects.slice(0, limit).map((es) => {
                const locked = es.examinations?.status === 'published';
                return (
                  <Card key={es.id} className="mb-3">
                    <View className="flex-row items-start justify-between">
                      <View className="flex-1 pr-2">
                        <Text className="text-sm font-bold text-slate-900">
                          {es.subjects?.name ?? 'Subject'} · {es.classes?.name ?? 'Class'}
                        </Text>
                        <Text className="text-[11px] text-slate-500">
                          {es.examinations?.name ?? 'Exam'} · Max {es.max_marks} · Pass {es.pass_marks}
                        </Text>
                      </View>
                      <Badge label={locked ? 'Locked' : 'Open'} tone={locked ? 'neutral' : 'success'} />
                    </View>
                    <View className="mt-2.5 flex-row items-center justify-between border-t border-slate-100 pt-2">
                      {canEnterMarks && !locked ? (
                        <Button
                          label="Enter Marks"
                          onPress={() => openMarksEntry(es)}
                          icon={<PenSquare size={13} color="#FFFFFF" />}
                          className="min-h-[36px] px-3 py-1"
                        />
                      ) : <View />}
                      {canCreate && !locked ? (
                        <RowActions compact onDelete={() => setDeleteTarget({ kind: 'subject', item: es })} />
                      ) : null}
                    </View>
                  </Card>
                );
              })}
              <LoadMoreBar
                shown={Math.min(limit, filteredSubjects.length)}
                total={filteredSubjects.length}
                hasMore={limit < filteredSubjects.length}
                onLoadMore={() => setLimit((n) => n + PAGE_SIZE)}
                label="subjects"
              />
            </>
          )}
        </>
      ) : null}

      {/* REPORT CARDS TAB */}
      {tab === 'cards' ? (
        <>
          <ModuleTopBar
            title="Report Cards"
            subtitle={`${filteredCards.length} generated`}
            actionLabel="Generate Card"
            onAction={() => {
              setCardError(null);
              setCardForm({ examination_id: examsQ.data?.[0]?.id ?? '', student_id: '' });
              setCardDrawerOpen(true);
            }}
            hideAction={!canPublish}
          />
          <View className="mb-3 flex-row gap-1.5">
            {['all', 'pass', 'fail'].map((st) => (
              <TouchableOpacity
                key={st}
                onPress={() => { setStatusFilter(st); setLimit(PAGE_SIZE); }}
                className={`rounded-full border px-3 py-1.5 ${statusFilter === st ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
              >
                <Text className={`text-[11px] font-semibold capitalize ${statusFilter === st ? 'text-white' : 'text-slate-700'}`}>{st}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {cardsQ.isLoading ? (
            <LoadingState />
          ) : cardsQ.error ? (
            <ErrorState message={getErrorMessage(cardsQ.error)} onRetry={() => void cardsQ.refetch()} />
          ) : filteredCards.length === 0 ? (
            <EmptyState title="No report cards yet" />
          ) : (
            <>
              {filteredCards.slice(0, limit).map((rc) => {
                const sName = rc.students ? `${rc.students.first_name} ${rc.students.last_name}` : 'Student';
                return (
                  <Card key={rc.id} className="mb-3 flex-row items-center justify-between">
                    <View className="flex-1 flex-row items-center pr-2">
                      <PersonAvatar name={sName} size={36} />
                      <View className="ml-2.5 flex-1">
                        <Text className="text-sm font-bold text-slate-900">{sName}</Text>
                        <Text className="text-[11px] text-slate-500">
                          {rc.examinations?.name} · {rc.total_marks}/{rc.total_max_marks} ({rc.percentage}%)
                        </Text>
                      </View>
                    </View>
                    <View className="items-end">
                      <Text className="text-base font-extrabold text-indigo-700">{rc.grade ?? '—'}</Text>
                      <Badge label={titleCaseStatus(rc.result)} tone={statusTone(rc.result)} />
                    </View>
                  </Card>
                );
              })}
              <LoadMoreBar
                shown={Math.min(limit, filteredCards.length)}
                total={filteredCards.length}
                hasMore={limit < filteredCards.length}
                onLoadMore={() => setLimit((n) => n + PAGE_SIZE)}
                label="report cards"
              />
            </>
          )}
        </>
      ) : null}

      {/* CREATE/EDIT EXAM DRAWER */}
      <BottomDrawer
        visible={examDrawerOpen}
        title={editingExamId ? 'Edit Examination' : 'New Examination'}
        error={examError}
        onClose={() => { setExamDrawerOpen(false); setEditingExamId(null); }}
        footer={<Button label={editingExamId ? 'Update Exam' : 'Create Exam'} loading={saveExamMut.isPending} onPress={() => saveExamMut.mutate()} />}
      >
        <FormField
          label="Examination Name *"
          value={examForm.name}
          onChangeText={(v) => setExamForm((f) => ({ ...f, name: v }))}
          placeholder="e.g. Term 1 Examination"
        />
        <SelectDropdown
          label="Exam Type"
          modalTitle="Select Exam Type"
          value={examForm.exam_type_id}
          onChange={(id) => setExamForm((f) => ({ ...f, exam_type_id: id }))}
          options={examTypeOptions}
          allowClear
          clearLabel="General / Custom"
          icon={<Award size={15} color="#002776" />}
        />
        <DatePickerField
          label="Start Date *"
          value={examForm.start_date}
          onChange={(v) => setExamForm((f) => ({ ...f, start_date: v }))}
        />
        <DatePickerField
          label="End Date *"
          value={examForm.end_date}
          onChange={(v) => setExamForm((f) => ({ ...f, end_date: v }))}
        />
      </BottomDrawer>

      {/* ADD EXAM SUBJECT DRAWER */}
      <BottomDrawer
        visible={esDrawerOpen}
        title="Add Exam Subject"
        error={esError}
        onClose={() => setEsDrawerOpen(false)}
        footer={<Button label="Save Exam Subject" loading={addEsMut.isPending} onPress={() => addEsMut.mutate()} />}
      >
        <SelectDropdown
          label="Examination *"
          value={esForm.examination_id}
          onChange={(id) => setEsForm((f) => ({ ...f, examination_id: id }))}
          options={examOptions}
          icon={<Award size={15} color="#002776" />}
        />
        <SelectDropdown
          label="Class *"
          value={esForm.class_id}
          onChange={(id) => setEsForm((f) => ({ ...f, class_id: id }))}
          options={classOptions}
          icon={<GraduationCap size={15} color="#002776" />}
        />
        <SelectDropdown
          label="Subject *"
          value={esForm.subject_id}
          onChange={(id) => setEsForm((f) => ({ ...f, subject_id: id }))}
          options={subjectOptions}
        />
        <View className="flex-row gap-2.5">
          <View className="flex-1">
            <FormField label="Max Marks *" value={esForm.max_marks} onChangeText={(v) => setEsForm((f) => ({ ...f, max_marks: v }))} keyboardType="numeric" />
          </View>
          <View className="flex-1">
            <FormField label="Pass Marks *" value={esForm.pass_marks} onChangeText={(v) => setEsForm((f) => ({ ...f, pass_marks: v }))} keyboardType="numeric" />
          </View>
        </View>
      </BottomDrawer>

      {/* MARKS ENTRY DRAWER */}
      <BottomDrawer
        visible={Boolean(marksTarget)}
        title={`Marks · ${marksTarget?.subjects?.name ?? ''}`}
        subtitle={`${marksTarget?.classes?.name ?? ''} · Max ${marksTarget?.max_marks ?? 100} marks`}
        error={marksError}
        onClose={() => setMarksTarget(null)}
        footer={<Button label="Save All Marks" loading={saveMarksMut.isPending} onPress={() => saveMarksMut.mutate()} />}
      >
        {rosterQ.isLoading || existingMarksQ.isLoading ? (
          <LoadingState />
        ) : (rosterQ.data ?? []).length === 0 ? (
          <EmptyState title="No enrolled students in this class" />
        ) : (
          (rosterQ.data ?? []).map((enr) => {
            const sid = enr.student_id;
            const name = `${enr.students?.first_name ?? ''} ${enr.students?.last_name ?? ''}`.trim();
            const existing = existingMarksQ.data?.find((m) => m.student_id === sid);
            const cur = marksDraft[sid] ?? {
              score: existing?.obtained_marks != null ? String(existing.obtained_marks) : '',
              absent: Boolean(existing?.is_absent),
            };
            return (
              <View key={enr.id} className="mb-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <View className="mb-2 flex-row items-center justify-between">
                  <View className="flex-1 flex-row items-center pr-2">
                    <PersonAvatar name={name} size={32} />
                    <View className="ml-2 flex-1">
                      <Text className="text-xs font-bold text-slate-900">{name}</Text>
                      <Text className="text-[10px] text-slate-500">Roll #{enr.roll_number ?? '—'}</Text>
                    </View>
                  </View>
                  <View className="flex-row items-center gap-1.5">
                    <Text className="text-[11px] font-semibold text-slate-600">Absent</Text>
                    <AppSwitch
                      size="sm"
                      activeColor="#DC2626"
                      value={cur.absent}
                      accessibilityLabel={`Mark ${name} absent`}
                      onValueChange={(v) =>
                        setMarksDraft((d) => ({ ...d, [sid]: { ...cur, absent: v } }))
                      }
                    />
                  </View>
                </View>
                {!cur.absent ? (
                  <TextInput
                    value={cur.score}
                    onChangeText={(v) => setMarksDraft((d) => ({ ...d, [sid]: { ...cur, score: v } }))}
                    placeholder={`Score (0 – ${marksTarget?.max_marks ?? 100})`}
                    placeholderTextColor="#94A3B8"
                    keyboardType="numeric"
                    className="min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900"
                  />
                ) : null}
              </View>
            );
          })
        )}
      </BottomDrawer>

      {/* GENERATE REPORT CARD DRAWER */}
      <BottomDrawer
        visible={cardDrawerOpen}
        title="Generate Report Card"
        error={cardError}
        onClose={() => setCardDrawerOpen(false)}
        footer={<Button label="Generate Card" loading={genCardMut.isPending} onPress={() => genCardMut.mutate()} />}
      >
        <SelectDropdown
          label="Examination *"
          value={cardForm.examination_id}
          onChange={(id) => setCardForm((f) => ({ ...f, examination_id: id }))}
          options={examOptions}
          icon={<Award size={15} color="#002776" />}
        />
        <PersonSelectField
          label="Student *"
          value={cardForm.student_id}
          onChange={(id) => setCardForm((f) => ({ ...f, student_id: id }))}
          options={studentOptions}
          placeholder="Select student"
        />
      </BottomDrawer>

      <ConfirmDialog
        visible={Boolean(publishExamId)}
        title="Publish examination results?"
        message="This will lock marks against unauthorized edits and generate published report cards visible to parents and students."
        confirmLabel="Publish Results"
        loading={publishMut.isPending}
        onConfirm={() => publishExamId && publishMut.mutate(publishExamId)}
        onCancel={() => setPublishExamId(null)}
      />

      <ConfirmDialog
        visible={Boolean(deleteTarget)}
        title={deleteTarget?.kind === 'exam' ? 'Delete Examination?' : 'Remove Exam Subject?'}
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
