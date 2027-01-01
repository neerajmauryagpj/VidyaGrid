import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Camera,
  CheckCircle2,
  FileText,
  GraduationCap,
  Image as ImageIcon,
  Layers,
  Paperclip,
  Search,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react-native';
import {
  dashboardService,
  homeworkService,
  schoolService,
  staffService,
  type HomeworkSubmissionFeedback,
  type HomeworkSubmissionRow,
} from '@/services/api';
import { PERMISSIONS } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import { useAppToast } from '@/hooks/useAppToast';
import type { HomeworkItem, LearningMaterial } from '@/types/database';
import { formatDate, getErrorMessage, titleCaseStatus, todayIsoDate } from '@/utils/format';
import {
  getHomeworkAttachmentUrl,
  pickHomeworkPhoto,
  uploadHomeworkAttachment,
} from '@/utils/homeworkUpload';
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
  const { profile, activeRole, hasPermission } = useAuth();
  const qc = useQueryClient();
  const appToast = useAppToast();
  const schoolId = profile?.school_id ?? '';
  const canManage = hasPermission(PERMISSIONS.HOMEWORK_MANAGE);
  const isStudent = activeRole === 'student';
  const isTeacher = activeRole === 'teacher';
  const isAdminOrPrincipal =
    activeRole === 'super_admin' || activeRole === 'school_admin' || activeRole === 'principal';

  const [tab, setTab] = useState<HomeworkTab>('assignments');
  const [search, setSearch] = useState('');
  const [teacherFilter, setTeacherFilter] = useState<string>('');
  const [studentStatusFilter, setStudentStatusFilter] = useState<'all' | 'pending' | 'submitted'>('all');
  const teacherFilterInitRef = useRef(false);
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

  // Submissions Viewer Drawer (teacher/admin)
  const [submissionsTarget, setSubmissionsTarget] = useState<HomeworkItem | null>(null);

  // Student Submit Homework Drawer
  const [submitTarget, setSubmitTarget] = useState<HomeworkItem | null>(null);
  const [submitText, setSubmitText] = useState('');
  const [submitLocalPhotoUri, setSubmitLocalPhotoUri] = useState<string | null>(null);
  const [submitExistingPath, setSubmitExistingPath] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [openingFileId, setOpeningFileId] = useState<string | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<{
    url: string;
    title: string;
    subtitle?: string;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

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
  const staffQ = useQuery({
    queryKey: ['staff'],
    queryFn: () => staffService.list(),
    enabled: !isStudent,
    staleTime: 0,
  });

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

  const studentDashQ = useQuery({
    queryKey: ['dashboard', 'student'],
    queryFn: () => dashboardService.getStudentDashboard(),
    enabled: isStudent,
  });
  const studentId = studentDashQ.data?.student?.id;

  const mySubmissionsQ = useQuery({
    queryKey: ['homework-my-submissions', studentId],
    queryFn: () => homeworkService.getMySubmissions(studentId!),
    enabled: isStudent && Boolean(studentId),
    staleTime: 0,
  });

  const mySubByHwId = useMemo(() => {
    const map = new Map<string, HomeworkSubmissionRow>();
    for (const row of mySubmissionsQ.data ?? []) {
      map.set(row.homework_id, row);
    }
    return map;
  }, [mySubmissionsQ.data]);

  const extractFeedback = (sub?: HomeworkSubmissionRow | null): HomeworkSubmissionFeedback | null => {
    if (!sub?.homework_feedback) return null;
    if (Array.isArray(sub.homework_feedback)) return sub.homework_feedback[0] ?? null;
    return sub.homework_feedback;
  };

  const openSubmitDrawer = (hw: HomeworkItem) => {
    const existing = mySubByHwId.get(hw.id);
    setSubmitError(null);
    setSubmitTarget(hw);
    setSubmitText(existing?.content ?? '');
    setSubmitLocalPhotoUri(null);
    setSubmitExistingPath(existing?.file_path ?? null);
  };

  const handleAttachHomeworkPhoto = async (source: 'camera' | 'gallery') => {
    setSubmitError(null);
    try {
      const uri = await pickHomeworkPhoto(source);
      if (uri) setSubmitLocalPhotoUri(uri);
    } catch (err) {
      setSubmitError(getErrorMessage(err));
    }
  };

  const handleOpenAttachment = async (
    id: string,
    filePath: string,
    title = 'Submission Photo',
    subtitle?: string
  ) => {
    setOpeningFileId(id);
    try {
      const url = await getHomeworkAttachmentUrl(filePath);
      setPreviewLoading(true);
      setPreviewAttachment({ url, title, subtitle });
    } catch (err) {
      appToast.error(getErrorMessage(err), 'Unable to Open Attachment');
    } finally {
      setOpeningFileId(null);
    }
  };

  const submitHwMut = useMutation({
    mutationFn: async () => {
      if (!submitTarget) throw new Error('No homework selected.');
      if (!studentId || !profile?.auth_user_id) {
        throw new Error('Your account is not linked to a student profile yet.');
      }
      if (!schoolId) throw new Error('School record not found.');
      const trimmed = submitText.trim();
      if (!trimmed && !submitLocalPhotoUri && !submitExistingPath) {
        throw new Error('Enter your answer or attach a homework photo before submitting.');
      }

      let finalPath = submitExistingPath;
      let sizeKb: number | null = null;
      if (submitLocalPhotoUri) {
        const uploaded = await uploadHomeworkAttachment({
          authUserId: profile.auth_user_id,
          homeworkId: submitTarget.id,
          localUri: submitLocalPhotoUri,
          previousPath: submitExistingPath,
        });
        finalPath = uploaded.path;
        sizeKb = Math.max(1, Math.round(uploaded.sizeBytes / 1024));
      }

      const isLate = Boolean(submitTarget.due_date && todayIsoDate() > submitTarget.due_date);
      await homeworkService.submitHomework({
        school_id: schoolId,
        homework_id: submitTarget.id,
        student_id: studentId,
        content: trimmed || null,
        file_path: finalPath,
        is_late: isLate,
      });
      return { sizeKb, isLate };
    },
    onSuccess: async ({ sizeKb, isLate }) => {
      setSubmitTarget(null);
      setSubmitLocalPhotoUri(null);
      await qc.invalidateQueries({ queryKey: ['homework-my-submissions', studentId] });
      void qc.invalidateQueries({ queryKey: ['dashboard', 'student'] });
      appToast.success(
        sizeKb
          ? `Homework submitted with photo (${sizeKb} KB).`
          : isLate
          ? 'Homework submitted (marked late).'
          : 'Homework submitted successfully!',
        'Submitted'
      );
    },
    onError: (err) => setSubmitError(getErrorMessage(err)),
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
      if (!isStudent && teacherFilter && h.teacher_id !== teacherFilter) return false;
      if (isStudent && studentStatusFilter !== 'all') {
        const hasSub = mySubByHwId.has(h.id);
        if (studentStatusFilter === 'pending' && hasSub) return false;
        if (studentStatusFilter === 'submitted' && !hasSub) return false;
      }
      if (!q) return true;
      return (
        h.title.toLowerCase().includes(q) ||
        (h.subjects?.name ?? '').toLowerCase().includes(q) ||
        (h.classes?.name ?? '').toLowerCase().includes(q) ||
        (h.staff?.name ?? '').toLowerCase().includes(q)
      );
    });
  }, [hwQ.data, search, teacherFilter, isStudent, studentStatusFilter, mySubByHwId]);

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

  const myStaffRecord = useMemo(() => {
    const list = staffQ.data ?? [];
    if (profile?.id) {
      const byProfile = list.find((s) => s.profile_id === profile.id);
      if (byProfile) return byProfile;
    }
    if (profile?.email) {
      const emailLower = profile.email.toLowerCase();
      return list.find((s) => (s.email ?? '').toLowerCase() === emailLower) ?? null;
    }
    return null;
  }, [staffQ.data, profile?.id, profile?.email]);

  useEffect(() => {
    if (teacherFilterInitRef.current || !myStaffRecord?.id) return;
    if (isTeacher) {
      setTeacherFilter(myStaffRecord.id);
    }
    teacherFilterInitRef.current = true;
  }, [isTeacher, myStaffRecord?.id]);

  useEffect(() => {
    if (!hwDrawerOpen || editingHwId || !myStaffRecord?.id) return;
    setHwForm((f) =>
      f.teacher_id === myStaffRecord.id
        ? f
        : isTeacher || !f.teacher_id
        ? { ...f, teacher_id: myStaffRecord.id }
        : f
    );
  }, [hwDrawerOpen, editingHwId, myStaffRecord?.id, isTeacher]);

  const openCreateHw = () => {
    setEditingHwId(null);
    setHwError(null);
    setHwForm({
      title: '',
      description: '',
      teacher_id: myStaffRecord?.id ?? (staffQ.data ?? []).find((s) => s.is_active)?.id ?? '',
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

          {/* Student status pills OR Teacher filter */}
          {isStudent ? (
            <View className="mb-3 flex-row items-center gap-1.5">
              {([
                { key: 'all', label: 'All' },
                { key: 'pending', label: 'Pending' },
                { key: 'submitted', label: 'Submitted' },
              ] as const).map((opt) => {
                const active = studentStatusFilter === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    onPress={() => { setStudentStatusFilter(opt.key); setLimit(PAGE_SIZE); }}
                    className={`rounded-full border px-3.5 py-1 ${
                      active ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'
                    }`}
                  >
                    <Text className={`text-[11px] font-bold ${active ? 'text-white' : 'text-slate-700'}`}>
                      {opt.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <View className="mb-2">
              {isTeacher && myStaffRecord ? (
                <View className="mb-2 flex-row items-center gap-1.5">
                  <TouchableOpacity
                    onPress={() => { setTeacherFilter(myStaffRecord.id); setLimit(PAGE_SIZE); }}
                    className={`rounded-full border px-3 py-1 ${
                      teacherFilter === myStaffRecord.id
                        ? 'border-indigo-700 bg-indigo-700'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    <Text
                      className={`text-[11px] font-bold ${
                        teacherFilter === myStaffRecord.id ? 'text-white' : 'text-slate-700'
                      }`}
                    >
                      My Assignments
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => { setTeacherFilter(''); setLimit(PAGE_SIZE); }}
                    className={`rounded-full border px-3 py-1 ${
                      !teacherFilter
                        ? 'border-indigo-700 bg-indigo-700'
                        : 'border-slate-300 bg-white'
                    }`}
                  >
                    <Text
                      className={`text-[11px] font-bold ${
                        !teacherFilter ? 'text-white' : 'text-slate-700'
                      }`}
                    >
                      All Teachers
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              <PersonSelectField
                label="Filter by Teacher"
                value={teacherFilter}
                onChange={(id) => {
                  setTeacherFilter(id);
                  setLimit(PAGE_SIZE);
                }}
                options={teacherOptions}
                placeholder="All Teachers"
                allowClear
                clearLabel="All Teachers"
              />
            </View>
          )}
          {hwQ.isLoading ? (
            <LoadingState />
          ) : hwQ.error ? (
            <ErrorState message={getErrorMessage(hwQ.error)} onRetry={() => void hwQ.refetch()} />
          ) : filteredHw.length === 0 ? (
            <EmptyState title="No homework assigned" />
          ) : (
            <>
              {filteredHw.slice(0, limit).map((h) => {
                const mySub = isStudent ? mySubByHwId.get(h.id) : undefined;
                const myFb = extractFeedback(mySub);
                const isMine = Boolean(myStaffRecord?.id && h.teacher_id === myStaffRecord.id);
                const canEditThisHw = canManage && (isAdminOrPrincipal || !isTeacher || isMine);
                const submissionCount = h.submission_count ?? 0;
                return (
                  <Card key={h.id} className="mb-3">
                    <View className="flex-row items-start justify-between">
                      <View className="flex-1 pr-2">
                        <Text className="text-sm font-bold text-slate-900">{h.title}</Text>
                        <Text className="text-[11px] text-slate-500">
                          {h.subjects?.name ?? 'Subject'} · {h.classes?.name}
                          {h.sections?.name ? ` - Sec ${h.sections.name}` : ' (All / No Section)'}
                        </Text>
                      </View>
                      <View className="items-end gap-1">
                        {isStudent && mySub ? (
                          <Badge label={titleCaseStatus(mySub.status)} tone={statusTone(mySub.status)} />
                        ) : (
                          <Badge label={`Due ${formatDate(h.due_date)}`} tone="warning" />
                        )}
                      </View>
                    </View>
                    <Text className="mt-1.5 text-xs text-slate-600">{h.description}</Text>

                    {/* Teacher Name & Ownership Pill */}
                    {!isStudent || h.staff?.name ? (
                      <View className="mt-2.5 flex-row items-center justify-between">
                        {h.staff?.name || !isStudent ? (
                          <View className="flex-row items-center gap-1.5">
                            <PersonAvatar name={h.staff?.name ?? 'Teacher'} size={22} />
                            <Text className="text-[11.5px] font-semibold text-slate-700" numberOfLines={1}>
                              {h.staff?.name ?? 'TBA'}
                            </Text>
                            {isTeacher && isMine ? <Badge label="Mine" tone="brand" /> : null}
                          </View>
                        ) : <View />}
                        {!isStudent ? (
                          <Badge
                            label={`${submissionCount} submission${submissionCount === 1 ? '' : 's'}`}
                            tone={submissionCount > 0 ? 'success' : 'neutral'}
                          />
                        ) : null}
                      </View>
                    ) : null}

                    {isStudent && mySub ? (
                      <Text className="mt-1.5 text-[10.5px] font-medium text-emerald-700">
                        Submitted on {formatDate(mySub.submitted_at)}
                        {myFb?.marks !== null && myFb?.marks !== undefined ? ` · Marks: ${myFb.marks}` : ''}
                      </Text>
                    ) : null}
                    <View className="mt-3 flex-row items-center justify-between border-t border-slate-100 pt-2">
                      {isStudent ? (
                        <Button
                          label={
                            mySub
                              ? mySub.status === 'reviewed'
                                ? 'View Feedback'
                                : 'Edit Submission'
                              : 'Submit Homework'
                          }
                          variant={mySub ? 'secondary' : 'primary'}
                          size="sm"
                          icon={
                            mySub ? (
                              <CheckCircle2 size={13} color="#059669" />
                            ) : (
                              <Send size={13} color="#FFFFFF" />
                            )
                          }
                          onPress={() => openSubmitDrawer(h)}
                        />
                      ) : (
                        <Button
                          label={`Submissions (${submissionCount})`}
                          variant="secondary"
                          size="sm"
                          icon={<Users size={13} color="#334155" />}
                          onPress={() => setSubmissionsTarget(h)}
                        />
                      )}
                      {canEditThisHw ? (
                        <RowActions
                          compact
                          onEdit={() => openEditHw(h)}
                          onDelete={() => setDeleteTarget({ kind: 'homework', item: h })}
                        />
                      ) : null}
                    </View>
                  </Card>
                );
              })}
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
        {isTeacher && myStaffRecord ? (
          <View className="mb-3">
            <Text className="mb-1 text-xs font-semibold text-slate-600">Teacher</Text>
            <View className="flex-row items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2.5">
              <View className="flex-row items-center gap-2.5 flex-1 pr-2">
                <PersonAvatar name={myStaffRecord.name} size={32} />
                <View className="flex-1">
                  <Text className="text-xs font-bold text-slate-900" numberOfLines={1}>
                    {myStaffRecord.name}
                  </Text>
                  <Text className="text-[10.5px] text-slate-500" numberOfLines={1}>
                    {myStaffRecord.employee_code}
                  </Text>
                </View>
              </View>
              <Badge label="You" tone="brand" />
            </View>
          </View>
        ) : (
          <PersonSelectField
            label="Teacher *"
            value={hwForm.teacher_id}
            onChange={(id) => setHwForm((f) => ({ ...f, teacher_id: id }))}
            options={teacherOptions}
            placeholder="Select teacher"
          />
        )}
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
        visible={Boolean(submissionsTarget) && !previewAttachment}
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
                {sub.file_path ? (
                  <View className="mt-2">
                    <Button
                      label={openingFileId === sub.id ? 'Opening...' : 'View Attachment'}
                      variant="secondary"
                      size="sm"
                      loading={openingFileId === sub.id}
                      icon={<Paperclip size={13} color="#002776" />}
                      onPress={() =>
                        void handleOpenAttachment(
                          sub.id,
                          sub.file_path!,
                          sName,
                          submissionsTarget?.title
                        )
                      }
                    />
                  </View>
                ) : null}
              </Card>
            );
          })
        )}
      </BottomDrawer>

      {/* STUDENT SUBMIT HOMEWORK DRAWER */}
      <BottomDrawer
        visible={Boolean(submitTarget) && !previewAttachment}
        title={submitTarget?.title ?? 'Submit Homework'}
        subtitle={
          submitTarget
            ? `${submitTarget.subjects?.name ?? 'Subject'} · Due ${formatDate(submitTarget.due_date)}`
            : undefined
        }
        error={submitError}
        onClose={() => {
          setSubmitTarget(null);
          setSubmitLocalPhotoUri(null);
        }}
        footer={
          submitTarget && mySubByHwId.get(submitTarget.id)?.status === 'reviewed' ? (
            <Button
              label="Close"
              variant="secondary"
              size="sm"
              onPress={() => setSubmitTarget(null)}
            />
          ) : (
            <Button
              label={submitTarget && mySubByHwId.has(submitTarget.id) ? 'Update Submission' : 'Submit Homework'}
              size="sm"
              icon={<Send size={14} color="#FFFFFF" />}
              loading={submitHwMut.isPending}
              onPress={() => submitHwMut.mutate()}
            />
          )
        }
      >
        {submitTarget ? (() => {
          const existing = mySubByHwId.get(submitTarget.id);
          const fb = extractFeedback(existing);
          const isReviewed = existing?.status === 'reviewed';
          return (
            <>
              <View className="mb-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <Text className="text-[11px] font-bold uppercase text-slate-500">Instructions</Text>
                <Text className="mt-1 text-xs leading-4 text-slate-700">
                  {submitTarget.description}
                </Text>
              </View>

              {fb ? (
                <View className="mb-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                  <View className="flex-row items-center justify-between">
                    <Text className="text-xs font-extrabold text-emerald-900">Teacher Feedback</Text>
                    {fb.marks !== null && fb.marks !== undefined ? (
                      <Badge
                        label={`${fb.marks}${submitTarget.max_marks ? ` / ${submitTarget.max_marks}` : ''} marks`}
                        tone="success"
                      />
                    ) : null}
                  </View>
                  <Text className="mt-1 text-xs text-emerald-800">{fb.comments}</Text>
                </View>
              ) : null}

              <FormField
                label="Your Answer / Notes"
                placeholder="Write your homework answer or notes here..."
                multiline
                numberOfLines={4}
                editable={!isReviewed}
                value={submitText}
                onChangeText={setSubmitText}
              />

              <Text className="mb-1.5 text-xs font-semibold text-slate-600">
                Attach Photo (optional · compressed to ≤ 150 KB)
              </Text>

              {!isReviewed ? (
                <View className="mb-3 flex-row gap-2">
                  <Button
                    label="Take Photo"
                    variant="secondary"
                    size="sm"
                    className="flex-1"
                    icon={<Camera size={14} color="#002776" />}
                    onPress={() => void handleAttachHomeworkPhoto('camera')}
                  />
                  <Button
                    label="Gallery"
                    variant="secondary"
                    size="sm"
                    className="flex-1"
                    icon={<ImageIcon size={14} color="#002776" />}
                    onPress={() => void handleAttachHomeworkPhoto('gallery')}
                  />
                </View>
              ) : null}

              {submitLocalPhotoUri ? (
                <View className="mb-2 overflow-hidden rounded-xl border border-indigo-200 bg-slate-50 p-2">
                  <Image
                    source={{ uri: submitLocalPhotoUri }}
                    resizeMode="cover"
                    style={{ width: '100%', height: 180, borderRadius: 8 }}
                  />
                  <TouchableOpacity
                    onPress={() => setSubmitLocalPhotoUri(null)}
                    className="mt-2 flex-row items-center justify-center rounded-lg border border-red-200 bg-red-50 py-1.5"
                  >
                    <Trash2 size={13} color="#DC2626" />
                    <Text className="ml-1.5 text-xs font-bold text-red-700">Remove New Photo</Text>
                  </TouchableOpacity>
                </View>
              ) : submitExistingPath && existing ? (
                <View className="mb-2 flex-row items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  <Paperclip size={15} color="#002776" />
                  <Text className="flex-1 text-xs font-semibold text-slate-700" numberOfLines={1}>
                    Photo attached
                  </Text>
                  <TouchableOpacity
                    onPress={() =>
                      void handleOpenAttachment(
                        existing.id,
                        submitExistingPath,
                        'My Submission',
                        submitTarget.title
                      )
                    }
                    className="rounded-lg bg-indigo-50 px-2.5 py-1"
                  >
                    <Text className="text-[11px] font-bold text-indigo-700">
                      {openingFileId === existing.id ? 'Opening...' : 'View'}
                    </Text>
                  </TouchableOpacity>
                  {!isReviewed ? (
                    <TouchableOpacity onPress={() => setSubmitExistingPath(null)} hitSlop={8}>
                      <Trash2 size={15} color="#DC2626" />
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}
            </>
          );
        })() : null}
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

      {/* IN-APP HOMEWORK SUBMISSION IMAGE VIEWER */}
      <Modal
        visible={Boolean(previewAttachment)}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setPreviewAttachment(null)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.96)' }}>
          {/* Top Bar */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingTop: 52,
              paddingHorizontal: 16,
              paddingBottom: 12,
              borderBottomWidth: 1,
              borderBottomColor: 'rgba(255, 255, 255, 0.12)',
            }}
          >
            <View style={{ flex: 1, paddingRight: 12 }}>
              <Text className="text-sm font-extrabold text-white" numberOfLines={1}>
                {previewAttachment?.title ?? 'Attachment'}
              </Text>
              {previewAttachment?.subtitle ? (
                <Text
                  style={{ color: 'rgba(255, 255, 255, 0.72)' }}
                  className="mt-0.5 text-[11px]"
                  numberOfLines={1}
                >
                  {previewAttachment.subtitle}
                </Text>
              ) : null}
            </View>
            <TouchableOpacity
              onPress={() => setPreviewAttachment(null)}
              accessibilityLabel="Close preview"
              style={{
                width: 36,
                height: 36,
                borderRadius: 18,
                backgroundColor: 'rgba(255, 255, 255, 0.18)',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <X size={20} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          {/* Zoomable Image Canvas */}
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{
              flexGrow: 1,
              alignItems: 'center',
              justifyContent: 'center',
              padding: 16,
            }}
            maximumZoomScale={4}
            minimumZoomScale={1}
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
            centerContent
          >
            {previewAttachment ? (
              <Image
                source={{ uri: previewAttachment.url }}
                resizeMode="contain"
                style={{ width: '100%', height: 520 }}
                onLoadStart={() => setPreviewLoading(true)}
                onLoadEnd={() => setPreviewLoading(false)}
                onError={() => {
                  setPreviewLoading(false);
                  appToast.error('Unable to load image preview.');
                }}
              />
            ) : null}
            {previewLoading ? (
              <View style={{ position: 'absolute', alignItems: 'center', justifyContent: 'center' }}>
                <ActivityIndicator size="large" color="#FFFFFF" />
                <Text className="mt-2 text-xs font-semibold text-white">Loading photo...</Text>
              </View>
            ) : null}
          </ScrollView>
        </View>
      </Modal>
    </Screen>
  );
}
