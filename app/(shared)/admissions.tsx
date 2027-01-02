import React, { useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { GraduationCap, MapPin, Search, UserRound, Users, X } from 'lucide-react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { admissionsService, schoolService } from '@/services/api';
import { applicationSchema, enquirySchema } from '@/schemas';
import { ENQUIRY_SOURCE_OPTIONS, GUARDIAN_RELATION_OPTIONS } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import type { AdmissionApplication, AdmissionEnquiry } from '@/types/database';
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
  statusTone,
} from '@/components/ui';
import { BottomDrawer, LoadMoreBar, ModuleTopBar, RowActions } from '@/components/BottomDrawer';
import { FormSection } from '@/components/FormSection';
import { DatePickerField } from '@/components/DateTimePickerField';
import { SelectDropdown } from '@/components/SelectDropdown';
import { useAppToast } from '@/hooks/useAppToast';

type EnquiryForm = z.infer<typeof enquirySchema>;
type DeleteTarget = { kind: 'enquiry' | 'application'; id: string; label: string } | null;

export default function AdmissionsScreen() {
  const { profile } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<'enquiries' | 'applications'>('enquiries');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [visibleCount, setVisibleCount] = useState(15);
  const [drawer, setDrawer] = useState<'none' | 'enquiry' | 'application' | 'enroll'>('none');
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

  // Application form fields
  const [appFirst, setAppFirst] = useState('');
  const [appLast, setAppLast] = useState('');
  const [appDob, setAppDob] = useState('2018-05-15');
  const [appGender, setAppGender] = useState<AdmissionApplication['gender']>('male');
  const [appClassId, setAppClassId] = useState('');
  const [appGuardian, setAppGuardian] = useState('');
  const [appRel, setAppRel] = useState('father');
  const [appPhone, setAppPhone] = useState('');
  const [appEmail, setAppEmail] = useState('');
  const [appPrevSchool, setAppPrevSchool] = useState('');
  const [appAddress, setAppAddress] = useState('');

  // Enroll drawer state (section optional, roll number auto-generated!)
  const [enrollTarget, setEnrollTarget] = useState<AdmissionApplication | null>(null);
  const [enrollSectionId, setEnrollSectionId] = useState<string>('');

  const enquiriesQ = useQuery({ queryKey: ['enquiries'], queryFn: () => admissionsService.getEnquiries(), staleTime: 0 });
  const appsQ = useQuery({ queryKey: ['applications'], queryFn: () => admissionsService.getApplications(), staleTime: 0 });
  const sessionsQ = useQuery({ queryKey: ['sessions'], queryFn: () => schoolService.getSessions() });
  const classesQ = useQuery({ queryKey: ['classes'], queryFn: () => schoolService.getClasses() });
  const sectionsQ = useQuery({ queryKey: ['sections'], queryFn: () => schoolService.getSections() });

  const activeSession = (sessionsQ.data ?? []).find((s) => s.is_active);
  const effectiveAppClassId = appClassId || classesQ.data?.[0]?.id || '';

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<EnquiryForm>({
    resolver: zodResolver(enquirySchema),
    defaultValues: { student_name: '', guardian_name: '', phone: '', email: '', notes: '' },
  });

  const openNewEnquiry = () => {
    setDrawerError(null);
    setEditingId(null);
    reset({ student_name: '', guardian_name: '', phone: '', email: '', notes: '' });
    setDrawer('enquiry');
  };

  const openEditEnquiry = (e: AdmissionEnquiry) => {
    setDrawerError(null);
    setEditingId(e.id);
    reset({
      student_name: e.student_name,
      guardian_name: e.guardian_name,
      phone: e.phone,
      email: e.email ?? '',
      notes: e.notes ?? '',
    });
    setDrawer('enquiry');
  };

  const openNewApp = () => {
    setDrawerError(null);
    setEditingId(null);
    setAppFirst('');
    setAppLast('');
    setAppDob('2018-05-15');
    setAppGender('male');
    setAppClassId(classesQ.data?.[0]?.id ?? '');
    setAppGuardian('');
    setAppRel('father');
    setAppPhone('');
    setAppEmail('');
    setAppPrevSchool('');
    setAppAddress('');
    setDrawer('application');
  };

  const openEditApp = (a: AdmissionApplication) => {
    setDrawerError(null);
    setEditingId(a.id);
    setAppFirst(a.first_name);
    setAppLast(a.last_name);
    setAppDob(a.dob);
    setAppGender(a.gender);
    setAppClassId(a.class_id);
    setAppGuardian(a.guardian_name);
    setAppRel(a.guardian_relationship);
    setAppPhone(a.guardian_phone);
    setAppEmail(a.guardian_email ?? '');
    setAppPrevSchool(a.previous_school ?? '');
    setAppAddress(a.address ?? '');
    setDrawer('application');
  };

  const saveEnquiryMut = useMutation({
    mutationFn: (v: EnquiryForm) =>
      editingId
        ? admissionsService.updateEnquiry(editingId, { ...v, email: v.email || null })
        : admissionsService.createEnquiry({
            ...v,
            email: v.email || null,
            school_id: profile?.school_id ?? undefined,
            status: 'new',
          }),
    onSuccess: async () => {
      setDrawer('none');
      await qc.invalidateQueries({ queryKey: ['enquiries'] });
      await qc.refetchQueries({ queryKey: ['enquiries'], type: 'active' });
      setToast({ kind: 'success', text: editingId ? 'Enquiry updated.' : 'Admission enquiry recorded.' });
    },
    onError: showDrawerError,
  });

  const saveAppMut = useMutation({
    mutationFn: async () => {
      if (!profile?.school_id) throw new Error('School context missing.');
      if (!activeSession) throw new Error('Set an active academic session first.');
      const parsed = applicationSchema.safeParse({
        first_name: appFirst,
        last_name: appLast,
        dob: appDob,
        gender: appGender,
        class_id: effectiveAppClassId,
        guardian_name: appGuardian,
        guardian_relationship: appRel,
        guardian_phone: appPhone,
        guardian_email: appEmail,
      });
      if (!parsed.success) throw new Error(parsed.error.issues[0].message);
      return editingId
        ? admissionsService.updateApplication(editingId, {
            ...parsed.data,
            guardian_email: parsed.data.guardian_email || null,
            previous_school: appPrevSchool.trim() || null,
            address: appAddress.trim() || null,
          })
        : admissionsService.createApplication({
            school_id: profile.school_id,
            session_id: activeSession.id,
            ...parsed.data,
            guardian_email: parsed.data.guardian_email || null,
            previous_school: appPrevSchool.trim() || null,
            address: appAddress.trim() || null,
          });
    },
    onSuccess: async (app) => {
      setDrawer('none');
      await qc.invalidateQueries({ queryKey: ['applications'] });
      await qc.refetchQueries({ queryKey: ['applications'], type: 'active' });
      setToast({
        kind: 'success',
        text: editingId ? 'Application updated.' : `Application submitted: ${app.application_number}`,
      });
    },
    onError: showDrawerError,
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'under_review' | 'approved' | 'rejected' }) =>
      admissionsService.updateApplicationStatus(id, status),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['applications'] });
      await qc.refetchQueries({ queryKey: ['applications'], type: 'active' });
    },
    onError: (e) => setToast({ kind: 'error', text: getErrorMessage(e) }),
  });

  const enrollMut = useMutation({
    mutationFn: async () => {
      if (!enrollTarget) throw new Error('No application selected.');
      return admissionsService.enrollApplication(enrollTarget.id, enrollSectionId || null, null);
    },
    onSuccess: async (res) => {
      setDrawer('none');
      setEnrollTarget(null);
      setEnrollSectionId('');
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['applications'] }),
        qc.invalidateQueries({ queryKey: ['students'] }),
        qc.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      setToast({
        kind: 'success',
        text: `Enrolled! Admission #${res.admission_number} · Roll #${res.roll_number}`,
      });
    },
    onError: showDrawerError,
  });

  const deleteMut = useMutation({
    mutationFn: async () => {
      if (!deleteTarget) throw new Error('Nothing selected.');
      if (deleteTarget.kind === 'enquiry') await admissionsService.deleteEnquiry(deleteTarget.id);
      else await admissionsService.deleteApplication(deleteTarget.id);
      return deleteTarget;
    },
    onSuccess: async (target) => {
      setDeleteTarget(null);
      const key = target.kind === 'enquiry' ? 'enquiries' : 'applications';
      await qc.invalidateQueries({ queryKey: [key] });
      await qc.refetchQueries({ queryKey: [key], type: 'active' });
      setToast({ kind: 'success', text: `Deleted "${target.label}".` });
    },
    onError: (e) => {
      setDeleteTarget(null);
      setToast({ kind: 'error', text: getErrorMessage(e) });
    },
  });

  const targetClassSections = enrollTarget
    ? (sectionsQ.data ?? []).filter((s) => s.class_id === enrollTarget.class_id)
    : [];

  const qLower = search.trim().toLowerCase();
  const filteredEnquiries = (enquiriesQ.data ?? []).filter((e) => {
    if (statusFilter !== 'all' && e.status !== statusFilter) return false;
    if (!qLower) return true;
    return (
      e.student_name.toLowerCase().includes(qLower) ||
      e.guardian_name.toLowerCase().includes(qLower) ||
      e.phone.toLowerCase().includes(qLower)
    );
  });
  const filteredApps = (appsQ.data ?? []).filter((a) => {
    if (statusFilter !== 'all' && a.status !== statusFilter) return false;
    if (!qLower) return true;
    return (
      `${a.first_name} ${a.last_name}`.toLowerCase().includes(qLower) ||
      a.application_number.toLowerCase().includes(qLower) ||
      a.guardian_phone.toLowerCase().includes(qLower)
    );
  });
  const filterOptions =
    tab === 'enquiries'
      ? ['all', 'new', 'contacted', 'visited', 'converted', 'closed']
      : ['all', 'new', 'under_review', 'approved', 'rejected', 'enrolled'];

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      <ModuleTopBar
        title="Admissions"
        subtitle={
          tab === 'enquiries'
            ? `${(enquiriesQ.data ?? []).length} enquiry record(s)`
            : `${(appsQ.data ?? []).length} application(s)`
        }
        actionLabel={tab === 'enquiries' ? 'New Enquiry' : 'New Application'}
        onAction={() => (tab === 'enquiries' ? openNewEnquiry() : openNewApp())}
      />

      <View className="mb-4 flex-row rounded-xl bg-slate-200 p-1">
        {(['enquiries', 'applications'] as const).map((t) => (
          <TouchableOpacity
            key={t}
            onPress={() => { setToast(null); setStatusFilter('all'); setVisibleCount(15); setTab(t); }}
            className={`flex-1 items-center rounded-lg py-2.5 ${tab === t ? 'bg-white' : 'bg-transparent'}`}
            style={tab === t ? { elevation: 1 } : undefined}
          >
            <Text className={`text-xs font-bold capitalize ${tab === t ? 'text-indigo-700' : 'text-slate-600'}`}>{t}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View className="mb-3 flex-row items-center rounded-xl border border-slate-300 bg-white px-3.5">
        <Search size={17} color="#94A3B8" />
        <TextInput
          placeholder={tab === 'enquiries' ? 'Search applicant, guardian, or phone...' : 'Search name, app #, or phone...'}
          placeholderTextColor="#94A3B8"
          value={search}
          onChangeText={(v) => { setSearch(v); setVisibleCount(15); }}
          className="ml-2 min-h-[44px] flex-1 text-sm text-slate-900"
        />
        {search ? (
          <TouchableOpacity onPress={() => setSearch('')}>
            <X size={16} color="#94A3B8" />
          </TouchableOpacity>
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mb-4" contentContainerStyle={{ gap: 6, paddingRight: 12 }}>
        {filterOptions.map((st) => {
          const active = statusFilter === st;
          return (
            <TouchableOpacity
              key={st}
              onPress={() => { setStatusFilter(st); setVisibleCount(15); }}
              className={`rounded-full border px-3 py-1.5 ${active ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
            >
              <Text className={`text-xs font-semibold ${active ? 'text-white' : 'text-slate-700'}`}>
                {st === 'all' ? 'All' : titleCaseStatus(st)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {tab === 'enquiries' ? (
        enquiriesQ.isLoading ? (
          <LoadingState />
        ) : enquiriesQ.error ? (
          <ErrorState message={getErrorMessage(enquiriesQ.error)} onRetry={() => void enquiriesQ.refetch()} />
        ) : filteredEnquiries.length === 0 ? (
          <EmptyState title="No admission enquiries" description="Tap + New Enquiry above to record a prospective student." actionLabel="New Enquiry" onAction={openNewEnquiry} />
        ) : (
          <>
          {filteredEnquiries.slice(0, visibleCount).map((e) => (
            <Card key={e.id} className="mb-3">
              <View className="flex-row items-start justify-between">
                <View className="flex-1 pr-2">
                  <Text className="text-sm font-bold text-slate-900">{e.student_name}</Text>
                  <Text className="text-xs text-slate-500">Guardian: {e.guardian_name} · {e.phone}</Text>
                  <Text className="mt-1 text-[11px] text-slate-400">{formatDate(e.created_at)}</Text>
                </View>
                <Badge label={titleCaseStatus(e.status)} tone={statusTone(e.status)} />
              </View>
              <View className="mt-3 flex-row justify-end border-t border-slate-100 pt-2.5">
                <RowActions
                  onEdit={() => openEditEnquiry(e)}
                  onDelete={() => setDeleteTarget({ kind: 'enquiry', id: e.id, label: e.student_name })}
                />
              </View>
            </Card>
          ))}
          <LoadMoreBar shown={Math.min(visibleCount, filteredEnquiries.length)} total={filteredEnquiries.length} hasMore={visibleCount < filteredEnquiries.length} onLoadMore={() => setVisibleCount((c) => c + 15)} label="enquiries" />
          </>
        )
      ) : appsQ.isLoading ? (
        <LoadingState />
      ) : appsQ.error ? (
        <ErrorState message={getErrorMessage(appsQ.error)} onRetry={() => void appsQ.refetch()} />
      ) : filteredApps.length === 0 ? (
        <EmptyState title="No admission applications" description="Tap + New Application above to start an admission workflow." actionLabel="New Application" onAction={openNewApp} />
      ) : (
        <>
        {filteredApps.slice(0, visibleCount).map((a) => (
          <Card key={a.id} className="mb-3">
            <View className="flex-row items-start justify-between">
              <View className="flex-1 pr-2">
                <Text className="text-sm font-bold text-slate-900">{a.first_name} {a.last_name}</Text>
                <Text className="text-xs text-slate-500">{a.application_number} · {a.classes?.name ?? 'Class'}</Text>
                <Text className="mt-1 text-xs text-slate-500">Guardian: {a.guardian_name} ({a.guardian_phone})</Text>
              </View>
              <Badge label={titleCaseStatus(a.status)} tone={statusTone(a.status)} />
            </View>

            {a.status === 'new' || a.status === 'under_review' ? (
              <View className="mt-3 flex-row gap-2">
                {a.status === 'new' ? (
                  <Button label="Review" variant="secondary" className="flex-1" onPress={() => statusMut.mutate({ id: a.id, status: 'under_review' })} />
                ) : null}
                <Button label="Approve" className="flex-1" onPress={() => statusMut.mutate({ id: a.id, status: 'approved' })} />
                <Button label="Reject" variant="danger" className="flex-1" onPress={() => statusMut.mutate({ id: a.id, status: 'rejected' })} />
              </View>
            ) : null}

            {a.status === 'approved' ? (
              <View className="mt-3">
                <Button
                  label="Enroll Student"
                  onPress={() => {
                    setDrawerError(null);
                    setEnrollTarget(a);
                    setEnrollSectionId('');
                    setDrawer('enroll');
                  }}
                />
              </View>
            ) : null}

            {a.status !== 'enrolled' ? (
              <View className="mt-3 flex-row justify-end border-t border-slate-100 pt-2.5">
                <RowActions
                  onEdit={() => openEditApp(a)}
                  onDelete={() => setDeleteTarget({ kind: 'application', id: a.id, label: `${a.first_name} ${a.last_name}` })}
                />
              </View>
            ) : null}
          </Card>
        ))}
        <LoadMoreBar shown={Math.min(visibleCount, filteredApps.length)} total={filteredApps.length} hasMore={visibleCount < filteredApps.length} onLoadMore={() => setVisibleCount((c) => c + 15)} label="applications" />
        </>
      )}

      {/* ENQUIRY DRAWER */}
      <BottomDrawer
        visible={drawer === 'enquiry'}
        title={editingId ? 'Edit Enquiry' : 'New Admission Enquiry'}
        error={drawerError}
        onClose={() => setDrawer('none')}
        footer={<Button label={editingId ? 'Save Enquiry' : 'Save Enquiry'} onPress={handleSubmit((v) => saveEnquiryMut.mutate(v))} loading={saveEnquiryMut.isPending} />}
      >
        <Controller control={control} name="student_name" render={({ field }) => <FormField label="Applicant Name" value={field.value} onChangeText={field.onChange} error={errors.student_name?.message} />} />
        <Controller control={control} name="guardian_name" render={({ field }) => <FormField label="Guardian Name" value={field.value} onChangeText={field.onChange} error={errors.guardian_name?.message} />} />
        <Controller control={control} name="phone" render={({ field }) => <FormField label="Phone" keyboardType="phone-pad" value={field.value} onChangeText={field.onChange} error={errors.phone?.message} />} />
        <Controller control={control} name="email" render={({ field }) => <FormField label="Email (optional)" keyboardType="email-address" autoCapitalize="none" value={field.value ?? ''} onChangeText={field.onChange} error={errors.email?.message} />} />
        <Controller
          control={control}
          name="source"
          render={({ field }) => (
            <SelectDropdown
              label="Enquiry Source (optional)"
              modalTitle="Select Enquiry Source"
              value={field.value ?? ''}
              onChange={field.onChange}
              options={ENQUIRY_SOURCE_OPTIONS}
              placeholder="How did they hear about us?"
              allowClear
              clearLabel="Not specified"
            />
          )}
        />
        <Controller control={control} name="notes" render={({ field }) => <FormField label="Notes" multiline value={field.value ?? ''} onChangeText={field.onChange} />} />
      </BottomDrawer>

      {/* APPLICATION DRAWER */}
      <BottomDrawer
        visible={drawer === 'application'}
        title={editingId ? 'Edit Application' : 'New Admission Application'}
        subtitle={activeSession ? `Session ${activeSession.name}` : 'Select an active session first'}
        error={drawerError}
        onClose={() => setDrawer('none')}
        maxHeightPct="92%"
        footer={<Button label={editingId ? 'Save Application' : 'Submit Application'} size="sm" onPress={() => saveAppMut.mutate()} loading={saveAppMut.isPending} />}
      >
        <FormSection
          step={1}
          title="Student Info"
          subtitle="Applicant personal details"
          icon={<UserRound size={15} color="#002776" />}
        >
          <FormField label="First Name *" value={appFirst} onChangeText={setAppFirst} />
          <FormField label="Last Name *" value={appLast} onChangeText={setAppLast} />
          <DatePickerField label="Date of Birth *" value={appDob} onChange={setAppDob} maximumDate={new Date()} />
          <Text className="mb-1 text-xs font-semibold text-slate-600">Gender *</Text>
          <View className="mb-3 flex-row gap-2">
            {(['male', 'female', 'other'] as const).map((g) => (
              <TouchableOpacity
                key={g}
                onPress={() => setAppGender(g)}
                className={`rounded-lg border px-3 py-1.5 ${appGender === g ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
              >
                <Text className={`text-xs font-semibold ${appGender === g ? 'text-white' : 'text-slate-700'}`}>{titleCaseStatus(g)}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </FormSection>

        <FormSection
          step={2}
          title="Academic"
          subtitle="Applying class & previous school"
          icon={<GraduationCap size={15} color="#0D9488" />}
        >
          <Text className="mb-1 text-xs font-semibold text-slate-600">Applying For Class *</Text>
          <View className="mb-3 flex-row flex-wrap gap-1.5">
            {(classesQ.data ?? []).map((c) => {
              const picked = c.id === effectiveAppClassId;
              return (
                <TouchableOpacity
                  key={c.id}
                  onPress={() => setAppClassId(c.id)}
                  className={`rounded-lg border px-3 py-1.5 ${picked ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
                >
                  <Text className={`text-xs font-semibold ${picked ? 'text-white' : 'text-slate-700'}`}>{c.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <FormField
            label="Previous School (optional)"
            value={appPrevSchool}
            onChangeText={setAppPrevSchool}
            placeholder="Name of previous school"
          />
        </FormSection>

        <FormSection
          step={3}
          title="Parent / Guardian"
          subtitle="Primary guardian contact details"
          icon={<Users size={15} color="#B45309" />}
        >
          <FormField label="Guardian Name *" value={appGuardian} onChangeText={setAppGuardian} />
          <SelectDropdown
            label="Relationship *"
            modalTitle="Select Parent / Guardian Relationship"
            value={appRel.trim().toLowerCase()}
            onChange={setAppRel}
            options={GUARDIAN_RELATION_OPTIONS}
            placeholder="Select relationship"
          />
          <FormField label="Guardian Phone *" keyboardType="phone-pad" value={appPhone} onChangeText={setAppPhone} />
          <FormField label="Guardian Email (optional)" keyboardType="email-address" autoCapitalize="none" value={appEmail} onChangeText={setAppEmail} />
        </FormSection>

        <FormSection
          step={4}
          title="Address"
          subtitle="Residential address"
          icon={<MapPin size={15} color="#0284C7" />}
        >
          <FormField
            label="Address (optional)"
            value={appAddress}
            onChangeText={setAppAddress}
            multiline
            placeholder="House no., street, city, state, PIN"
          />
        </FormSection>
      </BottomDrawer>

      {/* ENROLL DRAWER */}
      <BottomDrawer
        visible={drawer === 'enroll' && Boolean(enrollTarget)}
        title="Enroll Applicant"
        subtitle={enrollTarget ? `${enrollTarget.first_name} ${enrollTarget.last_name} · ${enrollTarget.classes?.name ?? ''}` : ''}
        error={drawerError}
        onClose={() => setDrawer('none')}
        footer={<Button label="Confirm Enrollment" onPress={() => enrollMut.mutate()} loading={enrollMut.isPending} />}
      >
        <View className="mb-4 rounded-xl border border-indigo-200 bg-indigo-50 p-3.5">
          <Text className="text-xs font-bold text-indigo-900">Roll Number & Admission Number</Text>
          <Text className="mt-0.5 text-xs text-indigo-700">
            Both will be auto-generated sequentially when you confirm enrollment.
          </Text>
        </View>

        <Text className="mb-2 text-sm font-medium text-slate-700">Section (optional)</Text>
        <View className="mb-2 flex-row flex-wrap gap-2">
          <TouchableOpacity
            onPress={() => setEnrollSectionId('')}
            className={`rounded-xl border px-3 py-2 ${!enrollSectionId ? 'border-slate-800 bg-slate-800' : 'border-slate-300 bg-white'}`}
          >
            <Text className={`text-xs font-semibold ${!enrollSectionId ? 'text-white' : 'text-slate-700'}`}>
              No Section (assign later)
            </Text>
          </TouchableOpacity>
          {targetClassSections.map((sec) => {
            const picked = sec.id === enrollSectionId;
            return (
              <TouchableOpacity
                key={sec.id}
                onPress={() => setEnrollSectionId(sec.id)}
                className={`rounded-xl border px-3 py-2 ${picked ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'}`}
              >
                <Text className={`text-xs font-semibold ${picked ? 'text-white' : 'text-slate-700'}`}>Section {sec.name}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </BottomDrawer>

      <ConfirmDialog
        visible={Boolean(deleteTarget)}
        title={`Delete "${deleteTarget?.label ?? 'record'}"?`}
        message="This permanently removes the admission record."
        confirmLabel="Delete"
        destructive
        loading={deleteMut.isPending}
        onConfirm={() => deleteMut.mutate()}
        onCancel={() => setDeleteTarget(null)}
      />
    </Screen>
  );
}
