import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowUpRight,
  Calendar,
  Check,
  ChevronRight,
  GraduationCap,
  Hash,
  MapPin,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  UserRound,
  Users,
  X,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { schoolService, studentsService, usersService, type StudentListItem } from '@/services/api';
import { studentSchema } from '@/schemas';
import { BLOOD_GROUP_OPTIONS, PERMISSIONS } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import { formatDate, getErrorMessage, titleCaseStatus } from '@/utils/format';
import type { Student } from '@/types/database';
import {
  Badge,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
  statusTone,
} from '@/components/ui';
import { BottomDrawer, LoadMoreBar } from '@/components/BottomDrawer';
import { FormSection } from '@/components/FormSection';
import { DatePickerField } from '@/components/DateTimePickerField';
import { SelectDropdown } from '@/components/SelectDropdown';
import { PersonAvatar, PersonSelectField, type PersonOption } from '@/components/PersonSelectField';
import { useAppToast } from '@/hooks/useAppToast';

const STATUS_OPTIONS: Student['status'][] = [
  'active',
  'promoted',
  'transferred',
  'withdrawn',
];

const GENDERS: Student['gender'][] = ['male', 'female', 'other'];

type DrawerMode =
  | { type: 'none' }
  | { type: 'create' }
  | { type: 'view'; studentId: string }
  | { type: 'edit'; studentId: string }
  | { type: 'promote'; studentId: string };

function studentBadgeStyle(status: Student['status']) {
  switch (status) {
    case 'active':
      return { bg: 'bg-emerald-50', border: 'border-emerald-200', text: 'text-emerald-700' };
    case 'promoted':
    case 'transferred':
      return { bg: 'bg-amber-50', border: 'border-amber-200', text: 'text-amber-700' };
    case 'withdrawn':
    case 'alumni':
    default:
      return { bg: 'bg-slate-100', border: 'border-slate-200', text: 'text-slate-600' };
  }
}

export default function StudentsScreen() {
  const { profile, hasPermission } = useAuth();
  const routeParams = useLocalSearchParams<{ classId?: string; sectionId?: string }>();
  const qc = useQueryClient();
  const canCreate = hasPermission(PERMISSIONS.STUDENTS_CREATE);
  const canUpdate = hasPermission(PERMISSIONS.STUDENTS_UPDATE);
  const canArchive = hasPermission(PERMISSIONS.STUDENTS_ARCHIVE);

  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await qc.refetchQueries({ type: 'active' });
    } finally {
      setRefreshing(false);
    }
  }, [qc]);
  // Applied multi-select filters
  const [appliedStatuses, setAppliedStatuses] = useState<Student['status'][]>([]);
  const [appliedClassIds, setAppliedClassIds] = useState<string[]>(() =>
    routeParams.classId ? [routeParams.classId] : []
  );
  const [appliedSectionIds, setAppliedSectionIds] = useState<string[]>(() =>
    routeParams.sectionId ? [routeParams.sectionId] : []
  );

  useEffect(() => {
    if (routeParams.classId) {
      setAppliedClassIds([routeParams.classId]);
      setAppliedSectionIds(routeParams.sectionId ? [routeParams.sectionId] : []);
    }
  }, [routeParams.classId, routeParams.sectionId]);

  // Draft filters inside Filter Bottom Sheet
  const [filterOpen, setFilterOpen] = useState(false);
  const [draftStatuses, setDraftStatuses] = useState<Student['status'][]>([]);
  const [draftClassIds, setDraftClassIds] = useState<string[]>([]);
  const [draftSectionIds, setDraftSectionIds] = useState<string[]>([]);

  // Action sheet (3-dot menu)
  const [menuStudent, setMenuStudent] = useState<StudentListItem | null>(null);

  const [drawer, setDrawer] = useState<DrawerMode>({ type: 'none' });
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
  const [deleteTarget, setDeleteTarget] = useState<Student | null>(null);

  // Add / Edit form state
  const [profileId, setProfileId] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dob, setDob] = useState('2015-06-15');
  const [gender, setGender] = useState<Student['gender']>('male');
  const [bloodGroup, setBloodGroup] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [editStatus, setEditStatus] = useState<Student['status']>('active');
  const [classId, setClassId] = useState('');
  const [sectionId, setSectionId] = useState('');

  // Promote state
  const [toSessionId, setToSessionId] = useState('');
  const [toClassId, setToClassId] = useState('');
  const [toSectionId, setToSectionId] = useState('');

  // Summary counts from backend
  const summaryQ = useQuery({
    queryKey: ['students-summary'],
    queryFn: () => studentsService.getStatusSummary(),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  // Paginated infinite query with Load More & multi-select server filters
  const studentsQ = useInfiniteQuery({
    queryKey: ['students-paged', search, appliedStatuses, appliedClassIds, appliedSectionIds],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      studentsService.listPaged({
        search,
        statuses: appliedStatuses,
        classIds: appliedClassIds,
        sectionIds: appliedSectionIds,
        page: pageParam,
        pageSize: 20,
      }),
    getNextPageParam: (lastPage, allPages) => (lastPage.hasMore ? allPages.length : undefined),
    staleTime: 0,
  });

  const allStudents = useMemo(
    () => (studentsQ.data?.pages ?? []).flatMap((p) => p.items),
    [studentsQ.data]
  );
  const filteredTotal = studentsQ.data?.pages?.[0]?.total ?? allStudents.length;

  const activeStudentId =
    drawer.type === 'view' || drawer.type === 'edit' || drawer.type === 'promote'
      ? drawer.studentId
      : null;

  const activeStudent = useMemo(
    () => (activeStudentId ? allStudents.find((s) => s.id === activeStudentId) ?? null : null),
    [allStudents, activeStudentId]
  );

  const sessionsQ = useQuery({ queryKey: ['sessions'], queryFn: () => schoolService.getSessions() });
  const classesQ = useQuery({ queryKey: ['classes'], queryFn: () => schoolService.getClasses() });
  const sectionsQ = useQuery({ queryKey: ['sections'], queryFn: () => schoolService.getSections() });

  const enrollmentsQ = useQuery({
    queryKey: ['student-enrollments', activeStudentId],
    queryFn: () => studentsService.getEnrollments(activeStudentId!),
    enabled: Boolean(activeStudentId),
    staleTime: 0,
  });

  const guardiansQ = useQuery({
    queryKey: ['student-guardians', activeStudentId],
    queryFn: () => studentsService.getGuardians(activeStudentId!),
    enabled: Boolean(activeStudentId && drawer.type === 'view'),
    staleTime: 0,
  });

  const usersQ = useQuery({
    queryKey: ['managed-users-link'],
    queryFn: () => usersService.listUsers(),
    enabled: drawer.type === 'create' || drawer.type === 'edit' || drawer.type === 'view',
    staleTime: 0,
  });

  const linkedProfilesQ = useQuery({
    queryKey: ['students-linked-profiles'],
    queryFn: () => studentsService.getLinkedProfileIds(),
    enabled: drawer.type === 'create' || drawer.type === 'edit',
    staleTime: 0,
  });

  const studentUserOptions = useMemo<PersonOption[]>(() => {
    const taken = new Set<string>();
    for (const row of linkedProfilesQ.data ?? []) {
      if (row.profile_id && row.id !== activeStudentId) {
        taken.add(row.profile_id);
      }
    }
    return (usersQ.data ?? [])
      .filter((u) => {
        if (taken.has(u.id)) return false;
        const roleName = u.user_roles?.[0]?.roles?.name;
        return roleName === 'student' || u.id === activeStudent?.profile_id;
      })
      .sort((a, b) => a.full_name.localeCompare(b.full_name))
      .map((u) => ({
        id: u.id,
        name: u.full_name,
        subtitle: u.email,
        badge: u.user_roles?.[0]?.roles?.display_name ?? null,
        searchText: `${u.full_name} ${u.email} ${u.phone ?? ''}`,
      }));
  }, [usersQ.data, linkedProfilesQ.data, activeStudentId, activeStudent?.profile_id]);

  const linkedViewUser = useMemo(() => {
    if (!activeStudent?.profile_id) return null;
    return (usersQ.data ?? []).find((u) => u.id === activeStudent.profile_id) ?? null;
  }, [activeStudent?.profile_id, usersQ.data]);

  const activeSession = (sessionsQ.data ?? []).find((s) => s.is_active);
  const currentEnrollment =
    (enrollmentsQ.data ?? []).find((e) => e.status === 'active') ?? enrollmentsQ.data?.[0];

  const classMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of classesQ.data ?? []) m.set(c.id, c.name);
    return m;
  }, [classesQ.data]);

  const sectionMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const sec of sectionsQ.data ?? []) {
      m.set(sec.id, sec.classes?.name ? `${sec.classes.name} - Sec ${sec.name}` : `Sec ${sec.name}`);
    }
    return m;
  }, [sectionsQ.data]);

  const availableDraftSections = useMemo(() => {
    const all = sectionsQ.data ?? [];
    if (draftClassIds.length === 0) return all;
    return all.filter((sec) => draftClassIds.includes(sec.class_id));
  }, [sectionsQ.data, draftClassIds]);

  const activeFilterCount =
    appliedStatuses.length + appliedClassIds.length + appliedSectionIds.length;
  const hasAnyFilterOrSearch = activeFilterCount > 0 || Boolean(search.trim());

  // Filter drawer helpers
  const openFilterSheet = () => {
    setDraftStatuses(appliedStatuses);
    setDraftClassIds(appliedClassIds);
    setDraftSectionIds(appliedSectionIds);
    setFilterOpen(true);
  };

  const toggleInList = <T extends string>(list: T[], val: T): T[] =>
    list.includes(val) ? list.filter((x) => x !== val) : [...list, val];

  const resetDraftFilters = () => {
    setDraftStatuses([]);
    setDraftClassIds([]);
    setDraftSectionIds([]);
  };

  const applyDraftFilters = () => {
    // Drop any selected section IDs that don't match selected classes (keep 'none')
    const validSections =
      draftClassIds.length === 0
        ? draftSectionIds
        : draftSectionIds.filter((id) => {
            if (id === 'none') return true;
            const sec = (sectionsQ.data ?? []).find((s) => s.id === id);
            return sec ? draftClassIds.includes(sec.class_id) : false;
          });
    setAppliedStatuses(draftStatuses);
    setAppliedClassIds(draftClassIds);
    setAppliedSectionIds(validSections);
    setFilterOpen(false);
  };

  const clearAllFilters = () => {
    setSearch('');
    setAppliedStatuses([]);
    setAppliedClassIds([]);
    setAppliedSectionIds([]);
  };

  // CRUD Drawer Helpers
  const openCreate = () => {
    setDrawerError(null);
    setProfileId('');
    setFirstName('');
    setLastName('');
    setDob('2015-06-15');
    setGender('male');
    setBloodGroup('');
    setPhone('');
    setEmail('');
    setAddress('');
    setEmergencyName('');
    setEmergencyPhone('');
    setClassId(classesQ.data?.[0]?.id ?? '');
    setSectionId('');
    setDrawer({ type: 'create' });
  };

  const openView = (s: Student) => {
    setDrawerError(null);
    setDrawer({ type: 'view', studentId: s.id });
  };

  const openEdit = (s: StudentListItem) => {
    setDrawerError(null);
    const activeEnr =
      (s.student_enrollments ?? []).find((e) => e.status === 'active') ??
      s.student_enrollments?.[0];
    setFirstName(s.first_name);
    setProfileId(s.profile_id ?? '');
    setLastName(s.last_name);
    setDob(s.dob);
    setGender(s.gender);
    setBloodGroup(s.blood_group ?? '');
    setPhone(s.phone ?? '');
    setEmail(s.email ?? '');
    setAddress(s.address ?? '');
    setEmergencyName(s.emergency_contact_name ?? '');
    setEmergencyPhone(s.emergency_contact_phone ?? '');
    setEditStatus(s.status);
    setSectionId(activeEnr?.section_id ?? '');
    setDrawer({ type: 'edit', studentId: s.id });
  };

  const openPromote = (s: Student) => {
    setDrawerError(null);
    setToSessionId('');
    setToClassId(classesQ.data?.[0]?.id ?? '');
    setToSectionId('');
    setDrawer({ type: 'promote', studentId: s.id });
  };

  const refreshStudents = async (studentId?: string) => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['students-paged'] }),
      qc.invalidateQueries({ queryKey: ['students-summary'] }),
      qc.invalidateQueries({ queryKey: ['students-linked-profiles'] }),
      qc.invalidateQueries({ queryKey: ['students'] }),
      qc.invalidateQueries({ queryKey: ['dashboard'] }),
    ]);
    if (studentId) {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['student-enrollments', studentId] }),
        qc.invalidateQueries({ queryKey: ['student-guardians', studentId] }),
      ]);
    }
  };

  const createMut = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id) throw new Error('School context missing.');
      const parsed = studentSchema.safeParse({
        first_name: firstName,
        last_name: lastName,
        dob,
        gender,
        blood_group: bloodGroup,
        phone,
        email,
        address,
        emergency_contact_name: emergencyName,
        emergency_contact_phone: emergencyPhone,
      });
      if (!parsed.success) throw new Error(parsed.error.issues[0].message);
      return studentsService.createStudent({
        school_id: profile.school_id,
        profile_id: profileId || null,
        ...parsed.data,
        session_id: activeSession?.id ?? null,
        class_id: classId || null,
        section_id: sectionId || null,
      });
    },
    onSuccess: async (created) => {
      setDrawer({ type: 'none' });
      await refreshStudents(created.id);
      setToast({
        kind: 'success',
        text: `Added "${created.first_name} ${created.last_name}" (${created.admission_number}).`,
      });
    },
    onError: showDrawerError,
  });

  const updateMut = useMutation({
    mutationFn: async () => {
      if (!activeStudent) throw new Error('No student selected.');
      const parsed = studentSchema.safeParse({
        first_name: firstName,
        last_name: lastName,
        dob,
        gender,
        blood_group: bloodGroup,
        phone,
        email,
        address,
        emergency_contact_name: emergencyName,
        emergency_contact_phone: emergencyPhone,
      });
      if (!parsed.success) throw new Error(parsed.error.issues[0].message);
      const updated = await studentsService.updateStudent(activeStudent.id, {
        ...parsed.data,
        profile_id: profileId || null,
        status: editStatus,
      });
      const fallbackEnr =
        currentEnrollment ??
        (activeStudent.student_enrollments ?? []).find((e) => e.status === 'active') ??
        activeStudent.student_enrollments?.[0];
      if (fallbackEnr && (sectionId || null) !== fallbackEnr.section_id) {
        await studentsService.updateEnrollmentSection(fallbackEnr.id, sectionId || null);
      }
      return updated;
    },
    onSuccess: async (updated) => {
      setDrawer({ type: 'none' });
      await refreshStudents(updated.id);
      setToast({ kind: 'success', text: `Updated "${updated.first_name} ${updated.last_name}".` });
    },
    onError: showDrawerError,
  });

  const deleteMut = useMutation({
    mutationFn: async () => {
      if (!deleteTarget) throw new Error('No student selected.');
      return studentsService.archiveOrDeleteStudent(deleteTarget.id);
    },
    onSuccess: async (res) => {
      const target = deleteTarget!;
      setDeleteTarget(null);
      if (activeStudentId === target.id) setDrawer({ type: 'none' });
      await refreshStudents(target.id);
      setToast({
        kind: 'success',
        text: res.deleted
          ? `Deleted "${target.first_name} ${target.last_name}".`
          : `Archived "${target.first_name} ${target.last_name}" as Withdrawn (records preserved).`,
      });
    },
    onError: (e) => {
      setDeleteTarget(null);
      setToast({ kind: 'error', text: getErrorMessage(e) });
    },
  });

  const targetSessions = (sessionsQ.data ?? []).filter((s) => s.id !== currentEnrollment?.session_id);
  const effectiveToSessionId = toSessionId || targetSessions[0]?.id || '';
  const effectiveToClassId = toClassId || classesQ.data?.[0]?.id || '';
  const targetSections = (sectionsQ.data ?? []).filter((sec) => sec.class_id === effectiveToClassId);
  const effectiveToSectionId =
    toSectionId && targetSections.some((s) => s.id === toSectionId) ? toSectionId : '';

  const promoteMut = useMutation({
    mutationFn: async () => {
      if (!activeStudent || !currentEnrollment) throw new Error('Active enrollment required to promote.');
      if (!effectiveToSessionId || !effectiveToClassId) {
        throw new Error('Create a target session and class first.');
      }
      return studentsService.promoteStudents({
        student_ids: [activeStudent.id],
        from_session_id: currentEnrollment.session_id,
        to_session_id: effectiveToSessionId,
        to_class_id: effectiveToClassId,
        to_section_id: effectiveToSectionId || null,
      });
    },
    onSuccess: async (res) => {
      const id = activeStudent?.id;
      setDrawer({ type: 'none' });
      await refreshStudents(id);
      setToast({ kind: 'success', text: `Student promoted (${res.promoted_count} enrollment updated).` });
    },
    onError: showDrawerError,
  });

  const createClassSections = (sectionsQ.data ?? []).filter((sec) => sec.class_id === classId);
  const editActiveEnr =
    currentEnrollment ??
    (activeStudent?.student_enrollments ?? []).find((e) => e.status === 'active') ??
    activeStudent?.student_enrollments?.[0];
  const editClassSections = editActiveEnr
    ? (sectionsQ.data ?? []).filter((sec) => sec.class_id === editActiveEnr.class_id)
    : [];

  const summary = summaryQ.data ?? {
    total: filteredTotal,
    active: 0,
    inactive: 0,
    withdrawn: 0,
  };

  return (
    <SafeAreaView
      edges={['left', 'right']}
      style={{ flex: 1, minHeight: 0 }}
      className="flex-1 bg-slate-50"
    >
      <ScrollView
        style={{ flex: 1, minHeight: 0 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 96 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            colors={['#002776']}
            tintColor="#002776"
          />
        }
      >
        {/* Compact Student Summary Card */}
        <View
          className="mb-3.5 flex-row items-center rounded-2xl border border-slate-200 bg-white px-2 py-3"
          style={{ elevation: 1 }}
        >
          <View className="flex-1 items-center border-r border-slate-100 px-1">
            <Text className="text-lg font-extrabold text-indigo-700">{summary.total}</Text>
            <Text className="mt-0.5 text-[11px] font-medium text-slate-500">Total</Text>
          </View>
          <View className="flex-1 items-center border-r border-slate-100 px-1">
            <Text className="text-lg font-extrabold text-emerald-600">{summary.active}</Text>
            <Text className="mt-0.5 text-[11px] font-medium text-slate-500">Active</Text>
          </View>
          <View className="flex-1 items-center border-r border-slate-100 px-1">
            <Text className="text-lg font-extrabold text-amber-600">{summary.inactive}</Text>
            <Text className="mt-0.5 text-[11px] font-medium text-slate-500">Inactive</Text>
          </View>
          <View className="flex-1 items-center px-1">
            <Text className="text-lg font-extrabold text-slate-600">{summary.withdrawn}</Text>
            <Text className="mt-0.5 text-[11px] font-medium text-slate-500">Withdrawn</Text>
          </View>
        </View>

        {/* Search + Filter Icon + Add Student Single Row */}
        <View className="mb-2.5 flex-row items-center gap-2">
          <View className="min-h-[46px] flex-1 flex-row items-center rounded-xl border border-slate-200 bg-white px-3">
            <Search size={17} color="#94A3B8" />
            <TextInput
              placeholder="Search name, admission # or phone..."
              placeholderTextColor="#94A3B8"
              value={search}
              onChangeText={setSearch}
              className="ml-2 flex-1 py-2 text-sm text-slate-900"
            />
            {search ? (
              <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
                <X size={15} color="#94A3B8" />
              </TouchableOpacity>
            ) : null}
          </View>

          <TouchableOpacity
            onPress={openFilterSheet}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Filter students"
            className={`relative h-[46px] w-[46px] items-center justify-center rounded-xl border ${
              activeFilterCount > 0
                ? 'border-indigo-300 bg-indigo-50'
                : 'border-slate-200 bg-white'
            }`}
          >
            <SlidersHorizontal
              size={18}
              color={activeFilterCount > 0 ? '#002776' : '#334155'}
            />
            {activeFilterCount > 0 ? (
              <View className="absolute -right-1.5 -top-1.5 h-5 min-w-[20px] items-center justify-center rounded-full bg-indigo-700 px-1">
                <Text className="text-[10px] font-extrabold text-white">
                  {activeFilterCount}
                </Text>
              </View>
            ) : null}
          </TouchableOpacity>

          {canCreate ? (
            <TouchableOpacity
              onPress={openCreate}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Add Student"
              className="h-[46px] flex-row items-center justify-center rounded-xl bg-indigo-700 px-3.5"
            >
              <Plus size={16} color="#FFFFFF" />
              <Text className="ml-1 text-xs font-bold text-white">Add</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Active Filter Chips (only shown when filters are active) */}
        {activeFilterCount > 0 ? (
          <View className="mb-3.5 flex-row flex-wrap items-center gap-1.5">
            {appliedStatuses.map((st) => (
              <TouchableOpacity
                key={`st-${st}`}
                onPress={() => setAppliedStatuses((prev) => prev.filter((x) => x !== st))}
                className="flex-row items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1"
              >
                <Text className="text-[11px] font-semibold text-indigo-700">
                  {titleCaseStatus(st)}
                </Text>
                <X size={12} color="#002776" style={{ marginLeft: 4 }} />
              </TouchableOpacity>
            ))}

            {appliedClassIds.map((cid) => (
              <TouchableOpacity
                key={`cls-${cid}`}
                onPress={() => setAppliedClassIds((prev) => prev.filter((x) => x !== cid))}
                className="flex-row items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1"
              >
                <Text className="text-[11px] font-semibold text-indigo-700">
                  {classMap.get(cid) ?? 'Class'}
                </Text>
                <X size={12} color="#002776" style={{ marginLeft: 4 }} />
              </TouchableOpacity>
            ))}

            {appliedSectionIds.map((sid) => (
              <TouchableOpacity
                key={`sec-${sid}`}
                onPress={() => setAppliedSectionIds((prev) => prev.filter((x) => x !== sid))}
                className="flex-row items-center rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1"
              >
                <Text className="text-[11px] font-semibold text-indigo-700">
                  {sid === 'none' ? 'No Section' : sectionMap.get(sid) ?? 'Section'}
                </Text>
                <X size={12} color="#002776" style={{ marginLeft: 4 }} />
              </TouchableOpacity>
            ))}

            <TouchableOpacity onPress={clearAllFilters} className="px-2 py-1">
              <Text className="text-[11px] font-bold text-red-600">Clear All</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View className="mb-1" />
        )}

        {/* Result Count Line */}
        {!studentsQ.isLoading && !studentsQ.error ? (
          <View className="mb-2.5 flex-row items-center justify-between px-0.5">
            <Text className="text-xs font-semibold text-slate-500">
              {hasAnyFilterOrSearch
                ? `${filteredTotal} matching student${filteredTotal === 1 ? '' : 's'}`
                : `${filteredTotal} student${filteredTotal === 1 ? '' : 's'}`}
            </Text>
            {hasAnyFilterOrSearch ? (
              <TouchableOpacity onPress={clearAllFilters}>
                <Text className="text-xs font-semibold text-indigo-700">Reset</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {/* Student List */}
        {studentsQ.isLoading ? (
          <LoadingState message="Loading students..." />
        ) : studentsQ.error ? (
          <ErrorState message={getErrorMessage(studentsQ.error)} onRetry={() => void studentsQ.refetch()} />
        ) : allStudents.length === 0 ? (
          <EmptyState
            title={hasAnyFilterOrSearch ? 'No matching students' : 'No students yet'}
            description={
              hasAnyFilterOrSearch
                ? 'No records match your current search or filter criteria.'
                : 'Add a student directly or enroll approved applicants from Admissions.'
            }
            actionLabel={hasAnyFilterOrSearch ? 'Clear All Filters' : canCreate ? 'Add Student' : undefined}
            onAction={hasAnyFilterOrSearch ? clearAllFilters : openCreate}
          />
        ) : (
          <>
            {allStudents.map((s) => {
              const activeEnr =
                (s.student_enrollments ?? []).find((e) => e.status === 'active') ??
                s.student_enrollments?.[0];
              const badge = studentBadgeStyle(s.status);
              const fullName = `${s.first_name} ${s.last_name}`.trim();

              return (
                <TouchableOpacity
                  key={s.id}
                  onPress={() => openView(s)}
                  activeOpacity={0.82}
                  className="mb-3 rounded-2xl border border-slate-200/90 bg-white p-3.5"
                  style={{ elevation: 1 }}
                >
                  <View className="flex-row items-center">
                    <PersonAvatar name={fullName} size={46} />

                    <View className="ml-3 flex-1 pr-2">
                      <View className="flex-row items-center justify-between gap-2">
                        <Text className="flex-1 text-[15px] font-bold text-slate-900" numberOfLines={1}>
                          {fullName}
                        </Text>
                        <View className={`rounded-full border px-2 py-0.5 ${badge.bg} ${badge.border}`}>
                          <Text className={`text-[10px] font-bold ${badge.text}`}>
                            {titleCaseStatus(s.status)}
                          </Text>
                        </View>
                      </View>

                      {/* Admission # & DOB */}
                      <View className="mt-1 flex-row flex-wrap items-center gap-x-3 gap-y-0.5">
                        <View className="flex-row items-center">
                          <Hash size={11} color="#64748B" />
                          <Text className="ml-0.5 text-xs text-slate-500">{s.admission_number}</Text>
                        </View>
                        <View className="flex-row items-center">
                          <Calendar size={11} color="#64748B" />
                          <Text className="ml-1 text-xs text-slate-500">{formatDate(s.dob)}</Text>
                        </View>
                      </View>

                      {/* Class, Section & Roll # */}
                      <View className="mt-1.5 flex-row flex-wrap items-center gap-1.5">
                        <View className="flex-row items-center rounded-md bg-slate-100 px-2 py-0.5">
                          <GraduationCap size={11} color="#002776" />
                          <Text className="ml-1 text-[11px] font-semibold text-slate-700">
                            {activeEnr
                              ? `${activeEnr.classes?.name ?? 'Class'}${
                                  activeEnr.sections?.name ? ` • Sec ${activeEnr.sections.name}` : ' • No Section'
                                }`
                              : 'Not Enrolled'}
                          </Text>
                        </View>
                        {activeEnr?.roll_number ? (
                          <View className="rounded-md bg-indigo-50 px-2 py-0.5">
                            <Text className="text-[11px] font-semibold text-indigo-700">
                              Roll #{activeEnr.roll_number}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </View>

                    {/* Right actions: 3-dot menu + chevron */}
                    <View className="flex-row items-center">
                      {canUpdate || canArchive ? (
                        <TouchableOpacity
                          onPress={(e) => {
                            e.stopPropagation();
                            setMenuStudent(s);
                          }}
                          hitSlop={10}
                          accessibilityLabel={`Actions for ${fullName}`}
                          className="h-9 w-8 items-center justify-center rounded-lg"
                        >
                          <MoreVertical size={18} color="#64748B" />
                        </TouchableOpacity>
                      ) : null}
                      <ChevronRight size={18} color="#94A3B8" />
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}

            <LoadMoreBar
              shown={allStudents.length}
              total={filteredTotal}
              hasMore={Boolean(studentsQ.hasNextPage)}
              loading={studentsQ.isFetchingNextPage}
              onLoadMore={() => void studentsQ.fetchNextPage()}
              label="students"
            />
          </>
        )}
      </ScrollView>

      {/* FILTER BOTTOM SHEET */}
      <BottomDrawer
        visible={filterOpen}
        title="Filter Students"
        subtitle="Combine status, class, and section filters"
        onClose={() => setFilterOpen(false)}
        footer={
          <View className="flex-row gap-3">
            <Button
              label="Reset"
              variant="secondary"
              onPress={resetDraftFilters}
              className="flex-1"
            />
            <Button
              label={
                draftStatuses.length + draftClassIds.length + draftSectionIds.length > 0
                  ? `Apply Filters (${draftStatuses.length + draftClassIds.length + draftSectionIds.length})`
                  : 'Apply Filters'
              }
              onPress={applyDraftFilters}
              className="flex-[1.6]"
            />
          </View>
        }
      >
        {/* 1. Status Section */}
        <Text className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
          Status
        </Text>
        <View className="mb-5 flex-row flex-wrap gap-2">
          <TouchableOpacity
            onPress={() => setDraftStatuses([])}
            className={`min-h-[38px] flex-row items-center rounded-xl border px-3.5 py-2 ${
              draftStatuses.length === 0
                ? 'border-indigo-700 bg-indigo-700'
                : 'border-slate-200 bg-slate-50'
            }`}
          >
            {draftStatuses.length === 0 ? <Check size={13} color="#FFFFFF" style={{ marginRight: 5 }} /> : null}
            <Text className={`text-xs font-semibold ${draftStatuses.length === 0 ? 'text-white' : 'text-slate-700'}`}>
              All
            </Text>
          </TouchableOpacity>

          {STATUS_OPTIONS.map((st) => {
            const selected = draftStatuses.includes(st);
            return (
              <TouchableOpacity
                key={st}
                onPress={() => setDraftStatuses((prev) => toggleInList(prev, st))}
                className={`min-h-[38px] flex-row items-center rounded-xl border px-3.5 py-2 ${
                  selected
                    ? 'border-indigo-700 bg-indigo-50'
                    : 'border-slate-200 bg-white'
                }`}
              >
                {selected ? <Check size={13} color="#002776" style={{ marginRight: 5 }} /> : null}
                <Text className={`text-xs font-semibold ${selected ? 'text-indigo-700' : 'text-slate-700'}`}>
                  {titleCaseStatus(st)}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* 2. Class Section (dynamically loaded from DB) */}
        <Text className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
          Class
        </Text>
        <View className="mb-5 flex-row flex-wrap gap-2">
          <TouchableOpacity
            onPress={() => setDraftClassIds([])}
            className={`min-h-[38px] flex-row items-center rounded-xl border px-3.5 py-2 ${
              draftClassIds.length === 0
                ? 'border-indigo-700 bg-indigo-700'
                : 'border-slate-200 bg-slate-50'
            }`}
          >
            {draftClassIds.length === 0 ? <Check size={13} color="#FFFFFF" style={{ marginRight: 5 }} /> : null}
            <Text className={`text-xs font-semibold ${draftClassIds.length === 0 ? 'text-white' : 'text-slate-700'}`}>
              All Classes
            </Text>
          </TouchableOpacity>

          {(classesQ.data ?? []).map((cls) => {
            const selected = draftClassIds.includes(cls.id);
            return (
              <TouchableOpacity
                key={cls.id}
                onPress={() => setDraftClassIds((prev) => toggleInList(prev, cls.id))}
                className={`min-h-[38px] flex-row items-center rounded-xl border px-3.5 py-2 ${
                  selected
                    ? 'border-indigo-700 bg-indigo-50'
                    : 'border-slate-200 bg-white'
                }`}
              >
                {selected ? <Check size={13} color="#002776" style={{ marginRight: 5 }} /> : null}
                <Text className={`text-xs font-semibold ${selected ? 'text-indigo-700' : 'text-slate-700'}`}>
                  {cls.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* 3. Section (dynamically loaded from DB) */}
        <Text className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
          Section
        </Text>
        <View className="mb-2 flex-row flex-wrap gap-2">
          <TouchableOpacity
            onPress={() => setDraftSectionIds([])}
            className={`min-h-[38px] flex-row items-center rounded-xl border px-3.5 py-2 ${
              draftSectionIds.length === 0
                ? 'border-indigo-700 bg-indigo-700'
                : 'border-slate-200 bg-slate-50'
            }`}
          >
            {draftSectionIds.length === 0 ? <Check size={13} color="#FFFFFF" style={{ marginRight: 5 }} /> : null}
            <Text className={`text-xs font-semibold ${draftSectionIds.length === 0 ? 'text-white' : 'text-slate-700'}`}>
              All Sections
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => setDraftSectionIds((prev) => toggleInList(prev, 'none'))}
            className={`min-h-[38px] flex-row items-center rounded-xl border px-3.5 py-2 ${
              draftSectionIds.includes('none')
                ? 'border-indigo-700 bg-indigo-50'
                : 'border-slate-200 bg-white'
            }`}
          >
            {draftSectionIds.includes('none') ? <Check size={13} color="#002776" style={{ marginRight: 5 }} /> : null}
            <Text
              className={`text-xs font-semibold ${
                draftSectionIds.includes('none') ? 'text-indigo-700' : 'text-slate-700'
              }`}
            >
              No Section
            </Text>
          </TouchableOpacity>

          {availableDraftSections.map((sec) => {
            const selected = draftSectionIds.includes(sec.id);
            const label =
              draftClassIds.length === 1
                ? `Sec ${sec.name}`
                : sec.classes?.name
                ? `${sec.classes.name} - ${sec.name}`
                : `Sec ${sec.name}`;
            return (
              <TouchableOpacity
                key={sec.id}
                onPress={() => setDraftSectionIds((prev) => toggleInList(prev, sec.id))}
                className={`min-h-[38px] flex-row items-center rounded-xl border px-3.5 py-2 ${
                  selected
                    ? 'border-indigo-700 bg-indigo-50'
                    : 'border-slate-200 bg-white'
                }`}
              >
                {selected ? <Check size={13} color="#002776" style={{ marginRight: 5 }} /> : null}
                <Text className={`text-xs font-semibold ${selected ? 'text-indigo-700' : 'text-slate-700'}`}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </BottomDrawer>

      {/* 3-DOT ACTION SHEET */}
      <Modal
        visible={Boolean(menuStudent)}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuStudent(null)}
      >
        <Pressable
          className="flex-1 justify-end bg-slate-900/40"
          onPress={() => setMenuStudent(null)}
        >
          <Pressable className="rounded-t-3xl bg-white px-5 pb-7 pt-3" onPress={() => {}}>
            <View className="mb-3 items-center">
              <View className="h-1.5 w-10 rounded-full bg-slate-300" />
            </View>
            {menuStudent ? (
              <>
                <View className="mb-4 flex-row items-center border-b border-slate-100 pb-3">
                  <PersonAvatar name={`${menuStudent.first_name} ${menuStudent.last_name}`} size={40} />
                  <View className="ml-3 flex-1">
                    <Text className="text-sm font-bold text-slate-900">
                      {menuStudent.first_name} {menuStudent.last_name}
                    </Text>
                    <Text className="text-xs text-slate-500">{menuStudent.admission_number}</Text>
                  </View>
                </View>

                {canUpdate ? (
                  <TouchableOpacity
                    onPress={() => {
                      const target = menuStudent;
                      setMenuStudent(null);
                      openEdit(target);
                    }}
                    className="mb-2 min-h-[48px] flex-row items-center rounded-xl bg-slate-50 px-4"
                  >
                    <Pencil size={17} color="#002776" />
                    <Text className="ml-3 text-sm font-semibold text-slate-900">Edit Student</Text>
                  </TouchableOpacity>
                ) : null}

                {canArchive ? (
                  <TouchableOpacity
                    onPress={() => {
                      const target = menuStudent;
                      setMenuStudent(null);
                      setDeleteTarget(target);
                    }}
                    className="mb-2 min-h-[48px] flex-row items-center rounded-xl bg-red-50 px-4"
                  >
                    <Trash2 size={17} color="#DC2626" />
                    <Text className="ml-3 text-sm font-semibold text-red-700">Delete Student</Text>
                  </TouchableOpacity>
                ) : null}

                <TouchableOpacity
                  onPress={() => setMenuStudent(null)}
                  className="mt-1 min-h-[44px] items-center justify-center rounded-xl border border-slate-200"
                >
                  <Text className="text-sm font-semibold text-slate-600">Cancel</Text>
                </TouchableOpacity>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      {/* ADD STUDENT DRAWER */}
      <BottomDrawer
        visible={drawer.type === 'create'}
        title="Add New Student"
        subtitle="Admission # & roll # (e.g. C1-A-01) are auto-generated."
        error={drawerError}
        onClose={() => setDrawer({ type: 'none' })}
        maxHeightPct="92%"
        footer={<Button label="Create Student" size="sm" onPress={() => createMut.mutate()} loading={createMut.isPending} />}
      >
        <FormSection
          step={1}
          title="Student Info"
          subtitle="Identity, contact & login account"
          icon={<UserRound size={15} color="#002776" />}
        >
          <PersonSelectField
            label="Linked Student Login Account (Optional)"
            modalTitle="Link Student User Account"
            value={profileId}
            onChange={(id) => {
              setProfileId(id);
              const picked = (usersQ.data ?? []).find((u) => u.id === id);
              if (picked) {
                const parts = picked.full_name.trim().split(/\s+/);
                if (!firstName.trim()) setFirstName(parts[0] ?? '');
                if (!lastName.trim() && parts.length > 1) setLastName(parts.slice(1).join(' '));
                if (!email.trim()) setEmail(picked.email);
                if (!phone.trim() && picked.phone) setPhone(picked.phone);
              }
            }}
            options={studentUserOptions}
            placeholder="Select student user account"
            searchPlaceholder="Search by name, email, or phone..."
            emptyText="No unlinked student-role accounts available"
            allowClear
            clearLabel="No login account linked"
          />
          <FormField label="First Name *" value={firstName} onChangeText={setFirstName} />
          <FormField label="Last Name *" value={lastName} onChangeText={setLastName} />
          <DatePickerField label="Date of Birth *" value={dob} onChange={setDob} maximumDate={new Date()} />
          <Text className="mb-1 text-xs font-semibold text-slate-600">Gender *</Text>
          <View className="mb-3 flex-row gap-2">
            {GENDERS.map((g) => (
              <TouchableOpacity
                key={g}
                onPress={() => setGender(g)}
                className={`rounded-lg border px-3 py-1.5 ${gender === g ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
              >
                <Text className={`text-xs font-semibold ${gender === g ? 'text-white' : 'text-slate-700'}`}>{titleCaseStatus(g)}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <SelectDropdown
            label="Blood Group (optional)"
            modalTitle="Select Blood Group"
            value={bloodGroup}
            onChange={setBloodGroup}
            options={BLOOD_GROUP_OPTIONS}
            placeholder="Select blood group"
            allowClear
            clearLabel="Not specified"
          />
          <FormField label="Phone (optional)" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
          <FormField label="Email (optional)" keyboardType="email-address" autoCapitalize="none" value={email} onChangeText={setEmail} />
        </FormSection>

        <FormSection
          step={2}
          title="Academic"
          subtitle="Class & optional section enrollment"
          icon={<GraduationCap size={15} color="#0D9488" />}
        >
          <Text className="mb-1 text-xs font-semibold text-slate-600">Enroll in Class (optional)</Text>
          <View className="mb-3 flex-row flex-wrap gap-1.5">
            {(classesQ.data ?? []).map((c) => (
              <TouchableOpacity
                key={c.id}
                onPress={() => { setClassId(c.id); setSectionId(''); }}
                className={`rounded-lg border px-3 py-1.5 ${classId === c.id ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
              >
                <Text className={`text-xs font-semibold ${classId === c.id ? 'text-white' : 'text-slate-700'}`}>{c.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {classId ? (
            <>
              <Text className="mb-1 text-xs font-semibold text-slate-600">Section (optional)</Text>
              <View className="mb-3 flex-row flex-wrap gap-1.5">
                <TouchableOpacity
                  onPress={() => setSectionId('')}
                  className={`rounded-lg border px-3 py-1.5 ${!sectionId ? 'border-slate-800 bg-slate-800' : 'border-slate-300 bg-white'}`}
                >
                  <Text className={`text-xs font-semibold ${!sectionId ? 'text-white' : 'text-slate-700'}`}>No Section</Text>
                </TouchableOpacity>
                {createClassSections.map((sec) => (
                  <TouchableOpacity
                    key={sec.id}
                    onPress={() => setSectionId(sec.id)}
                    className={`rounded-lg border px-3 py-1.5 ${sectionId === sec.id ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
                  >
                    <Text className={`text-xs font-semibold ${sectionId === sec.id ? 'text-white' : 'text-slate-700'}`}>Sec {sec.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : null}
        </FormSection>

        <FormSection
          step={3}
          title="Parent / Guardian"
          subtitle="Emergency & primary contact details"
          icon={<Users size={15} color="#B45309" />}
        >
          <FormField label="Parent / Emergency Contact Name" value={emergencyName} onChangeText={setEmergencyName} placeholder="Father / mother / guardian name" />
          <FormField label="Parent / Emergency Contact Phone" keyboardType="phone-pad" value={emergencyPhone} onChangeText={setEmergencyPhone} placeholder="+91 9876543210" />
        </FormSection>

        <FormSection
          step={4}
          title="Address"
          subtitle="Residential address"
          icon={<MapPin size={15} color="#0284C7" />}
        >
          <FormField label="Address (optional)" multiline value={address} onChangeText={setAddress} placeholder="House no., street, city, state, PIN" />
        </FormSection>
      </BottomDrawer>

      {/* VIEW STUDENT 360 DRAWER */}
      <BottomDrawer
        visible={drawer.type === 'view' && Boolean(activeStudent)}
        title={activeStudent ? `${activeStudent.first_name} ${activeStudent.last_name}` : 'Student Profile'}
        subtitle={activeStudent ? `${activeStudent.admission_number} · Admitted ${formatDate(activeStudent.admission_date)}` : undefined}
        onClose={() => setDrawer({ type: 'none' })}
        footer={
          activeStudent ? (
            <View className="flex-row gap-2">
              {canUpdate ? (
                <Button label="Edit Student" className="flex-1" onPress={() => openEdit(activeStudent)} />
              ) : null}
              {canUpdate && currentEnrollment ? (
                <Button
                  label="Promote"
                  variant="secondary"
                  className="flex-1"
                  icon={<ArrowUpRight size={15} color="#334155" />}
                  onPress={() => openPromote(activeStudent)}
                />
              ) : null}
            </View>
          ) : null
        }
      >
        {activeStudent ? (
          <>
            <View className="mb-4 flex-row items-center rounded-2xl bg-indigo-50/70 p-3.5">
              <PersonAvatar name={`${activeStudent.first_name} ${activeStudent.last_name}`} size={52} selected />
              <View className="ml-3 flex-1">
                <Text className="text-base font-bold text-slate-900">
                  {activeStudent.first_name} {activeStudent.last_name}
                </Text>
                <Text className="text-xs text-slate-600">{activeStudent.admission_number}</Text>
                <View className="mt-1">
                  <Badge label={titleCaseStatus(activeStudent.status)} tone={statusTone(activeStudent.status)} />
                </View>
              </View>
            </View>

            <View className="mb-4 gap-1.5 rounded-2xl bg-slate-50 p-3.5">
              <Text className="text-xs text-slate-600">Gender: <Text className="font-semibold text-slate-900">{titleCaseStatus(activeStudent.gender)}</Text></Text>
              <Text className="text-xs text-slate-600">DOB: <Text className="font-semibold text-slate-900">{formatDate(activeStudent.dob)}</Text></Text>
              {activeStudent.blood_group ? <Text className="text-xs text-slate-600">Blood Group: <Text className="font-semibold text-slate-900">{activeStudent.blood_group}</Text></Text> : null}
              {activeStudent.phone ? <Text className="text-xs text-slate-600">Phone: <Text className="font-semibold text-slate-900">{activeStudent.phone}</Text></Text> : null}
              {activeStudent.email ? <Text className="text-xs text-slate-600">Email: <Text className="font-semibold text-slate-900">{activeStudent.email}</Text></Text> : null}
              {activeStudent.address ? <Text className="text-xs text-slate-600">Address: <Text className="font-semibold text-slate-900">{activeStudent.address}</Text></Text> : null}
              {activeStudent.emergency_contact_name ? (
                <Text className="text-xs text-slate-600">
                  Emergency: <Text className="font-semibold text-slate-900">{activeStudent.emergency_contact_name} ({activeStudent.emergency_contact_phone ?? '—'})</Text>
                </Text>
              ) : null}
              <Text className="text-xs text-slate-600">
                Login Account:{' '}
                <Text className="font-semibold text-indigo-700">
                  {linkedViewUser ? linkedViewUser.email : activeStudent.profile_id ? 'Linked' : 'Not linked'}
                </Text>
              </Text>
            </View>

            <Text className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Linked Guardians</Text>
            {guardiansQ.isLoading ? (
              <LoadingState message="Loading guardians..." />
            ) : (guardiansQ.data ?? []).length === 0 ? (
              <Text className="mb-4 text-xs text-slate-400">No guardians linked yet.</Text>
            ) : (
              <View className="mb-4 gap-2">
                {(guardiansQ.data ?? []).map((g) => (
                  <View key={g.id} className="flex-row items-center justify-between rounded-xl border border-slate-200 p-3">
                    <View className="flex-1 flex-row items-center pr-2">
                      <PersonAvatar name={g.guardians?.full_name ?? 'Guardian'} size={34} />
                      <View className="ml-2.5">
                        <Text className="text-sm font-semibold text-slate-900">{g.guardians?.full_name ?? 'Guardian'}</Text>
                        <Text className="text-xs text-slate-500">{g.guardians?.phone ?? '—'}</Text>
                      </View>
                    </View>
                    <Badge label={titleCaseStatus(g.relationship)} tone={g.is_primary ? 'brand' : 'neutral'} />
                  </View>
                ))}
              </View>
            )}

            <Text className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">Enrollment History</Text>
            {enrollmentsQ.isLoading ? (
              <LoadingState message="Loading history..." />
            ) : (enrollmentsQ.data ?? []).length === 0 ? (
              <Text className="text-xs text-slate-400">No enrollments recorded yet.</Text>
            ) : (
              <View className="gap-2">
                {(enrollmentsQ.data ?? []).map((enr) => (
                  <View key={enr.id} className="flex-row items-center justify-between rounded-xl border border-slate-200 p-3">
                    <View>
                      <Text className="text-sm font-semibold text-slate-900">
                        {enr.classes?.name ?? 'Class'} — {enr.sections?.name ? `Sec ${enr.sections.name}` : 'No Section'}
                      </Text>
                      <Text className="text-xs text-slate-500">
                        Session {enr.academic_sessions?.name ?? '—'} · Roll #{enr.roll_number ?? '—'}
                      </Text>
                    </View>
                    <Badge label={titleCaseStatus(enr.status)} tone={statusTone(enr.status)} />
                  </View>
                ))}
              </View>
            )}
          </>
        ) : null}
      </BottomDrawer>

      {/* EDIT STUDENT DRAWER */}
      <BottomDrawer
        visible={drawer.type === 'edit' && Boolean(activeStudent)}
        title="Edit Student"
        subtitle={activeStudent?.admission_number}
        error={drawerError}
        onClose={() => setDrawer({ type: 'none' })}
        maxHeightPct="92%"
        footer={<Button label="Save Changes" size="sm" onPress={() => updateMut.mutate()} loading={updateMut.isPending} />}
      >
        <FormSection
          step={1}
          title="Student Info"
          subtitle="Identity, contact & login account"
          icon={<UserRound size={15} color="#002776" />}
        >
          <PersonSelectField
            label="Linked Student Login Account (Optional)"
            modalTitle="Link Student User Account"
            value={profileId}
            onChange={setProfileId}
            options={studentUserOptions}
            placeholder="Select student user account"
            searchPlaceholder="Search by name, email, or phone..."
            emptyText="No unlinked student-role accounts available"
            allowClear
            clearLabel="No login account linked"
          />
          <FormField label="First Name *" value={firstName} onChangeText={setFirstName} />
          <FormField label="Last Name *" value={lastName} onChangeText={setLastName} />
          <DatePickerField label="Date of Birth *" value={dob} onChange={setDob} maximumDate={new Date()} />
          <Text className="mb-1 text-xs font-semibold text-slate-600">Gender</Text>
          <View className="mb-3 flex-row gap-2">
            {GENDERS.map((g) => (
              <TouchableOpacity
                key={g}
                onPress={() => setGender(g)}
                className={`rounded-lg border px-3 py-1.5 ${gender === g ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
              >
                <Text className={`text-xs font-semibold ${gender === g ? 'text-white' : 'text-slate-700'}`}>{titleCaseStatus(g)}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <SelectDropdown
            label="Blood Group"
            modalTitle="Select Blood Group"
            value={bloodGroup}
            onChange={setBloodGroup}
            options={BLOOD_GROUP_OPTIONS}
            placeholder="Select blood group"
            allowClear
            clearLabel="Not specified"
          />
          <FormField label="Phone" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
          <FormField label="Email" keyboardType="email-address" autoCapitalize="none" value={email} onChangeText={setEmail} />
        </FormSection>

        <FormSection
          step={2}
          title="Academic"
          subtitle="Enrollment status & assigned section"
          icon={<GraduationCap size={15} color="#0D9488" />}
        >
          <Text className="mb-1 text-xs font-semibold text-slate-600">Status</Text>
          <View className="mb-3 flex-row flex-wrap gap-1.5">
            {(['active', 'promoted', 'transferred', 'withdrawn', 'alumni'] as Student['status'][]).map((st) => (
              <TouchableOpacity
                key={st}
                onPress={() => setEditStatus(st)}
                className={`rounded-lg border px-3 py-1.5 ${editStatus === st ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
              >
                <Text className={`text-xs font-semibold ${editStatus === st ? 'text-white' : 'text-slate-700'}`}>{titleCaseStatus(st)}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {editActiveEnr ? (
            <>
              <Text className="mb-1 text-xs font-semibold text-slate-600">Assigned Section (optional)</Text>
              <View className="mb-3 flex-row flex-wrap gap-1.5">
                <TouchableOpacity
                  onPress={() => setSectionId('')}
                  className={`rounded-lg border px-3 py-1.5 ${!sectionId ? 'border-slate-800 bg-slate-800' : 'border-slate-300 bg-white'}`}
                >
                  <Text className={`text-xs font-semibold ${!sectionId ? 'text-white' : 'text-slate-700'}`}>No Section</Text>
                </TouchableOpacity>
                {editClassSections.map((sec) => (
                  <TouchableOpacity
                    key={sec.id}
                    onPress={() => setSectionId(sec.id)}
                    className={`rounded-lg border px-3 py-1.5 ${sectionId === sec.id ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
                  >
                    <Text className={`text-xs font-semibold ${sectionId === sec.id ? 'text-white' : 'text-slate-700'}`}>Sec {sec.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </>
          ) : null}
        </FormSection>

        <FormSection
          step={3}
          title="Parent / Guardian"
          subtitle="Emergency & primary contact details"
          icon={<Users size={15} color="#B45309" />}
        >
          <FormField label="Parent / Emergency Contact Name" value={emergencyName} onChangeText={setEmergencyName} />
          <FormField label="Parent / Emergency Contact Phone" keyboardType="phone-pad" value={emergencyPhone} onChangeText={setEmergencyPhone} />
        </FormSection>

        <FormSection
          step={4}
          title="Address"
          subtitle="Residential address"
          icon={<MapPin size={15} color="#0284C7" />}
        >
          <FormField label="Address" multiline value={address} onChangeText={setAddress} />
        </FormSection>
      </BottomDrawer>

      {/* PROMOTE STUDENT DRAWER */}
      <BottomDrawer
        visible={drawer.type === 'promote' && Boolean(activeStudent)}
        title="Promote Student"
        subtitle={activeStudent ? `${activeStudent.first_name} ${activeStudent.last_name} · Roll # auto-generated` : undefined}
        error={drawerError}
        onClose={() => setDrawer({ type: 'none' })}
        footer={
          <Button
            label="Confirm Promotion"
            onPress={() => promoteMut.mutate()}
            loading={promoteMut.isPending}
            disabled={!effectiveToSessionId}
          />
        }
      >
        <Text className="mb-1 text-xs font-semibold text-slate-600">Target Session</Text>
        {targetSessions.length === 0 ? (
          <Text className="mb-4 text-xs text-amber-700">Create a new academic session in School Setup first.</Text>
        ) : (
          <View className="mb-4 flex-row flex-wrap gap-1.5">
            {targetSessions.map((s) => (
              <TouchableOpacity
                key={s.id}
                onPress={() => setToSessionId(s.id)}
                className={`rounded-lg border px-3 py-1.5 ${s.id === effectiveToSessionId ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
              >
                <Text className={`text-xs font-semibold ${s.id === effectiveToSessionId ? 'text-white' : 'text-slate-700'}`}>{s.name}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}

        <Text className="mb-1 text-xs font-semibold text-slate-600">Target Class</Text>
        <View className="mb-4 flex-row flex-wrap gap-1.5">
          {(classesQ.data ?? []).map((c) => (
            <TouchableOpacity
              key={c.id}
              onPress={() => setToClassId(c.id)}
              className={`rounded-lg border px-3 py-1.5 ${c.id === effectiveToClassId ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
            >
              <Text className={`text-xs font-semibold ${c.id === effectiveToClassId ? 'text-white' : 'text-slate-700'}`}>{c.name}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text className="mb-1 text-xs font-semibold text-slate-600">Target Section (optional)</Text>
        <View className="mb-2 flex-row flex-wrap gap-1.5">
          <TouchableOpacity
            onPress={() => setToSectionId('')}
            className={`rounded-lg border px-3 py-1.5 ${!effectiveToSectionId ? 'border-slate-800 bg-slate-800' : 'border-slate-300 bg-white'}`}
          >
            <Text className={`text-xs font-semibold ${!effectiveToSectionId ? 'text-white' : 'text-slate-700'}`}>No Section</Text>
          </TouchableOpacity>
          {targetSections.map((sec) => (
            <TouchableOpacity
              key={sec.id}
              onPress={() => setToSectionId(sec.id)}
              className={`rounded-lg border px-3 py-1.5 ${sec.id === effectiveToSectionId ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
            >
              <Text className={`text-xs font-semibold ${sec.id === effectiveToSectionId ? 'text-white' : 'text-slate-700'}`}>Sec {sec.name}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </BottomDrawer>

      <ConfirmDialog
        visible={Boolean(deleteTarget)}
        title={`Remove "${deleteTarget?.first_name ?? ''} ${deleteTarget?.last_name ?? ''}"?`}
        message="If this student has enrollment or financial history, their status will be archived as Withdrawn instead of hard deleted."
        confirmLabel="Remove Student"
        destructive
        loading={deleteMut.isPending}
        onConfirm={() => deleteMut.mutate()}
        onCancel={() => setDeleteTarget(null)}
      />
    </SafeAreaView>
  );
}
