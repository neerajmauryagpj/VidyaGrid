import React, { useMemo, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Eye, FileCheck2, Search, X } from 'lucide-react-native';
import {
  reportsService,
  schoolService,
  studentsService,
  type CertificateTemplateRow,
  type IssuedCertificateRow,
} from '@/services/api';
import { PERMISSIONS } from '@/constants';
import { useAuth } from '@/providers/AuthProvider';
import { useAppToast } from '@/hooks/useAppToast';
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
} from '@/components/ui';
import { BottomDrawer, LoadMoreBar, ModuleTopBar, RowActions } from '@/components/BottomDrawer';
import { DatePickerField } from '@/components/DateTimePickerField';
import { PersonAvatar, PersonSelectField, type PersonOption } from '@/components/PersonSelectField';
import { SelectDropdown, type DropdownOption } from '@/components/SelectDropdown';
import {
  CERTIFICATE_PLACEHOLDERS,
  CertificatePreviewDrawer,
  TemplatePreviewDrawer,
} from '@/components/CertificatePreviewDrawer';

const CERT_TYPES: CertificateTemplateRow['certificate_type'][] = [
  'bonafide',
  'transfer',
  'character',
  'completion',
  'custom',
];
const PAGE_SIZE = 15;
const DEFAULT_BODY =
  'This is to certify that {{student_name}} (Admission #{{admission_number}}) is a bonafide student of {{school_name}} studying in {{class_name}} ({{academic_session}}).';

type PreviewTemplateInput = {
  id?: string;
  name: string;
  certificate_type: CertificateTemplateRow['certificate_type'];
  template_body: string;
  is_active?: boolean;
};

export default function CertificatesScreen() {
  const { profile, hasPermission } = useAuth();
  const qc = useQueryClient();
  const appToast = useAppToast();
  const schoolId = profile?.school_id ?? '';
  const canManage = hasPermission(PERMISSIONS.REPORTS_VIEW) || hasPermission(PERMISSIONS.STUDENTS_UPDATE);

  const [tab, setTab] = useState<'issued' | 'templates'>('issued');
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(PAGE_SIZE);

  // Issue drawer
  const [issueOpen, setIssueOpen] = useState(false);
  const [issueErr, setIssueErr] = useState<string | null>(null);
  const [issueForm, setIssueForm] = useState({ template_id: '', student_id: '', issued_date: todayIsoDate() });

  // Template create / edit drawer
  const [tplOpen, setTplOpen] = useState(false);
  const [editingTpl, setEditingTpl] = useState<CertificateTemplateRow | null>(null);
  const [tplErr, setTplErr] = useState<string | null>(null);
  const [tplForm, setTplForm] = useState({
    name: '',
    certificate_type: 'bonafide' as CertificateTemplateRow['certificate_type'],
    template_body: DEFAULT_BODY,
  });

  // Preview drawers
  const [previewCert, setPreviewCert] = useState<IssuedCertificateRow | null>(null);
  const [previewTpl, setPreviewTpl] = useState<PreviewTemplateInput | null>(null);
  const [returnToTplEditor, setReturnToTplEditor] = useState(false);

  const [deleteTpl, setDeleteTpl] = useState<CertificateTemplateRow | null>(null);

  const schoolQ = useQuery({
    queryKey: ['school-profile'],
    queryFn: () => schoolService.getSchool(),
    staleTime: 60_000,
  });
  const issuedQ = useQuery({
    queryKey: ['issued-certificates'],
    queryFn: () => reportsService.getIssuedCertificates(),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const tplQ = useQuery({
    queryKey: ['certificate-templates'],
    queryFn: () => reportsService.getCertificateTemplates(),
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const studentsQ = useQuery({
    queryKey: ['students-picker-certs'],
    queryFn: () => studentsService.listPaged({ page: 0, pageSize: 100 }),
    enabled: issueOpen || Boolean(previewTpl),
    staleTime: 0,
  });

  const tplOptions = useMemo<DropdownOption[]>(
    () => (tplQ.data ?? []).map((t) => ({ id: t.id, label: t.name, badge: titleCaseStatus(t.certificate_type) })),
    [tplQ.data]
  );
  const studentOptions = useMemo<PersonOption[]>(
    () =>
      (studentsQ.data?.items ?? []).map((s) => ({
        id: s.id,
        name: `${s.first_name} ${s.last_name}`.trim(),
        subtitle: s.admission_number,
      })),
    [studentsQ.data]
  );

  const refresh = async () => {
    await Promise.all([
      qc.invalidateQueries({ queryKey: ['issued-certificates'] }),
      qc.invalidateQueries({ queryKey: ['certificate-templates'] }),
    ]);
  };

  const openCreateTemplate = () => {
    setEditingTpl(null);
    setTplErr(null);
    setTplForm({ name: '', certificate_type: 'bonafide', template_body: DEFAULT_BODY });
    setTplOpen(true);
  };

  const openEditTemplate = (t: CertificateTemplateRow) => {
    setEditingTpl(t);
    setTplErr(null);
    setTplForm({
      name: t.name,
      certificate_type: t.certificate_type,
      template_body: t.template_body,
    });
    setTplOpen(true);
  };

  const issueMut = useMutation({
    mutationFn: async () => {
      if (!schoolId) throw new Error('School context missing.');
      if (!issueForm.template_id) throw new Error('Select a template.');
      if (!issueForm.student_id) throw new Error('Select a student.');
      return reportsService.issueCertificate({ school_id: schoolId, ...issueForm });
    },
    onSuccess: async (res) => {
      setIssueOpen(false);
      await refresh();
      appToast.success(`Issued certificate ${res.certificate_number}.`);
      setPreviewCert(res);
    },
    onError: (e) => setIssueErr(getErrorMessage(e)),
  });

  const saveTplMut = useMutation({
    mutationFn: async () => {
      if (!schoolId) throw new Error('School context missing.');
      if (!tplForm.name.trim()) throw new Error('Template name is required.');
      if (!tplForm.template_body.trim()) throw new Error('Template text is required.');
      if (editingTpl) {
        return reportsService.updateCertificateTemplate(editingTpl.id, {
          name: tplForm.name.trim(),
          certificate_type: tplForm.certificate_type,
          template_body: tplForm.template_body.trim(),
        });
      }
      return reportsService.createCertificateTemplate({
        school_id: schoolId,
        name: tplForm.name.trim(),
        certificate_type: tplForm.certificate_type,
        template_body: tplForm.template_body.trim(),
      });
    },
    onSuccess: async () => {
      setTplOpen(false);
      await refresh();
      appToast.success(editingTpl ? 'Certificate template updated.' : 'Certificate template created.');
    },
    onError: (e) => setTplErr(getErrorMessage(e)),
  });

  const deleteTplMut = useMutation({
    mutationFn: (id: string) => reportsService.deleteCertificateTemplate(id),
    onSuccess: async () => {
      setDeleteTpl(null);
      await refresh();
      appToast.success('Template deleted.');
    },
    onError: (e) => {
      setDeleteTpl(null);
      appToast.error(getErrorMessage(e));
    },
  });

  const appendToken = (token: string) => {
    setTplForm((f) => {
      const sep = f.template_body.length > 0 && !/\s$/.test(f.template_body) ? ' ' : '';
      return { ...f, template_body: `${f.template_body}${sep}${token}` };
    });
  };

  const qLower = search.trim().toLowerCase();
  const filteredIssued = (issuedQ.data ?? []).filter((c) => {
    if (!qLower) return true;
    const s = c.students ? `${c.students.first_name} ${c.students.last_name}`.toLowerCase() : '';
    return (
      c.certificate_number.toLowerCase().includes(qLower) ||
      s.includes(qLower) ||
      (c.certificate_templates?.name ?? '').toLowerCase().includes(qLower)
    );
  });
  const filteredTpl = (tplQ.data ?? []).filter(
    (t) => !qLower || t.name.toLowerCase().includes(qLower) || t.certificate_type.includes(qLower)
  );

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      <View className="mb-4 flex-row rounded-xl bg-slate-200 p-1">
        {([
          { key: 'issued', label: 'Issued' },
          { key: 'templates', label: 'Templates' },
        ] as const).map((t) => {
          const active = tab === t.key;
          return (
            <TouchableOpacity
              key={t.key}
              onPress={() => {
                setTab(t.key);
                setSearch('');
                setLimit(PAGE_SIZE);
              }}
              className={`flex-1 items-center rounded-lg py-2.5 ${active ? 'bg-white' : 'bg-transparent'}`}
              style={active ? { elevation: 1 } : undefined}
            >
              <Text className={`text-xs font-bold ${active ? 'text-indigo-700' : 'text-slate-600'}`}>
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View className="mb-3 flex-row items-center rounded-xl border border-slate-300 bg-white px-3">
        <Search size={15} color="#64748B" />
        <TextInput
          value={search}
          onChangeText={(v) => {
            setSearch(v);
            setLimit(PAGE_SIZE);
          }}
          placeholder={tab === 'issued' ? 'Search certificate #, student...' : 'Search template name...'}
          placeholderTextColor="#94A3B8"
          className="ml-2 min-h-[40px] flex-1 text-xs text-slate-900"
        />
        {search ? (
          <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
            <X size={15} color="#64748B" />
          </TouchableOpacity>
        ) : null}
      </View>

      {tab === 'issued' ? (
        <>
          <ModuleTopBar
            title="Issued Certificates"
            subtitle={`${filteredIssued.length} issued`}
            actionLabel="Issue Certificate"
            onAction={() => {
              setIssueErr(null);
              setIssueForm({ template_id: tplQ.data?.[0]?.id ?? '', student_id: '', issued_date: todayIsoDate() });
              setIssueOpen(true);
            }}
            hideAction={!canManage}
          />
          {issuedQ.isLoading ? (
            <LoadingState />
          ) : issuedQ.error ? (
            <ErrorState message={getErrorMessage(issuedQ.error)} onRetry={() => void issuedQ.refetch()} />
          ) : filteredIssued.length === 0 ? (
            <EmptyState
              title="No certificates issued yet"
              description="Create a template first, then issue certificates to students."
            />
          ) : (
            <>
              {filteredIssued.slice(0, limit).map((c) => {
                const sName = c.students ? `${c.students.first_name} ${c.students.last_name}` : 'Student';
                return (
                  <TouchableOpacity
                    key={c.id}
                    activeOpacity={0.85}
                    onPress={() => setPreviewCert(c)}
                  >
                    <Card className="mb-3">
                      <View className="flex-row items-center justify-between">
                        <View className="flex-1 flex-row items-center pr-2">
                          <PersonAvatar name={sName} size={36} />
                          <View className="ml-2.5 flex-1">
                            <Text className="text-sm font-bold text-slate-900">{sName}</Text>
                            <Text className="text-[11px] text-slate-500">
                              {c.certificate_templates?.name ?? 'Certificate'} · {c.certificate_number}
                            </Text>
                            <Text className="text-[10px] text-slate-400">
                              Issued {formatDate(c.issued_date)}
                            </Text>
                          </View>
                        </View>
                        <View className="items-end gap-1">
                          <Badge
                            label={titleCaseStatus(c.certificate_templates?.certificate_type ?? 'issued')}
                            tone="brand"
                          />
                          <ChevronRight size={15} color="#94A3B8" />
                        </View>
                      </View>
                      <View className="mt-2.5 flex-row items-center justify-between border-t border-slate-100 pt-2">
                        <Text className="text-[10px] font-medium text-slate-400">
                          Tap to inspect certificate
                        </Text>
                        <TouchableOpacity
                          onPress={() => setPreviewCert(c)}
                          className="flex-row items-center rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1"
                        >
                          <Eye size={13} color="#4338CA" />
                          <Text className="ml-1 text-[11px] font-bold text-indigo-700">Preview</Text>
                        </TouchableOpacity>
                      </View>
                    </Card>
                  </TouchableOpacity>
                );
              })}
              <LoadMoreBar
                shown={Math.min(limit, filteredIssued.length)}
                total={filteredIssued.length}
                hasMore={limit < filteredIssued.length}
                onLoadMore={() => setLimit((n) => n + PAGE_SIZE)}
                label="certificates"
              />
            </>
          )}
        </>
      ) : (
        <>
          <ModuleTopBar
            title="Certificate Templates"
            subtitle={`${filteredTpl.length} template${filteredTpl.length === 1 ? '' : 's'}`}
            actionLabel="Add Template"
            onAction={openCreateTemplate}
            hideAction={!canManage}
          />
          {tplQ.isLoading ? (
            <LoadingState />
          ) : tplQ.error ? (
            <ErrorState message={getErrorMessage(tplQ.error)} onRetry={() => void tplQ.refetch()} />
          ) : filteredTpl.length === 0 ? (
            <EmptyState title="No templates configured" />
          ) : (
            <>
              {filteredTpl.slice(0, limit).map((t) => (
                <TouchableOpacity
                  key={t.id}
                  activeOpacity={0.85}
                  onPress={() => setPreviewTpl(t)}
                >
                  <Card className="mb-3">
                    <View className="flex-row items-start justify-between">
                      <View className="flex-1 flex-row items-center pr-2">
                        <FileCheck2 size={18} color="#4338CA" />
                        <View className="ml-2.5 flex-1">
                          <Text className="text-sm font-bold text-slate-900">{t.name}</Text>
                          <Text className="mt-0.5 text-[11px] text-slate-500" numberOfLines={2}>
                            {t.template_body}
                          </Text>
                        </View>
                      </View>
                      <Badge label={titleCaseStatus(t.certificate_type)} tone="info" />
                    </View>
                    <View className="mt-2.5 flex-row items-center justify-between border-t border-slate-100 pt-2">
                      <TouchableOpacity
                        onPress={() => setPreviewTpl(t)}
                        className="flex-row items-center rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5"
                      >
                        <Eye size={13} color="#4338CA" />
                        <Text className="ml-1 text-[11px] font-bold text-indigo-700">Preview</Text>
                      </TouchableOpacity>
                      {canManage ? (
                        <RowActions
                          compact
                          onEdit={() => openEditTemplate(t)}
                          onDelete={() => setDeleteTpl(t)}
                        />
                      ) : null}
                    </View>
                  </Card>
                </TouchableOpacity>
              ))}
              <LoadMoreBar
                shown={Math.min(limit, filteredTpl.length)}
                total={filteredTpl.length}
                hasMore={limit < filteredTpl.length}
                onLoadMore={() => setLimit((n) => n + PAGE_SIZE)}
                label="templates"
              />
            </>
          )}
        </>
      )}

      {/* Issue Certificate Drawer */}
      <BottomDrawer
        visible={issueOpen}
        title="Issue Certificate"
        subtitle="Certificate number (VG-CERT-XXXX) is auto-generated"
        error={issueErr}
        onClose={() => setIssueOpen(false)}
        footer={
          <Button
            label="Issue Certificate"
            loading={issueMut.isPending}
            onPress={() => issueMut.mutate()}
          />
        }
      >
        <SelectDropdown
          label="Template *"
          value={issueForm.template_id}
          onChange={(id) => setIssueForm((f) => ({ ...f, template_id: id }))}
          options={tplOptions}
          placeholder="Select template"
          icon={<FileCheck2 size={15} color="#4338CA" />}
        />
        <PersonSelectField
          label="Student *"
          value={issueForm.student_id}
          onChange={(id) => setIssueForm((f) => ({ ...f, student_id: id }))}
          options={studentOptions}
          placeholder="Select student"
        />
        <DatePickerField
          label="Issued Date *"
          value={issueForm.issued_date}
          onChange={(v) => setIssueForm((f) => ({ ...f, issued_date: v }))}
        />
      </BottomDrawer>

      {/* Add / Edit Template Drawer */}
      <BottomDrawer
        visible={tplOpen}
        title={editingTpl ? 'Edit Certificate Template' : 'Add Certificate Template'}
        subtitle="Use merge tags below to personalize issued certificates"
        error={tplErr}
        onClose={() => setTplOpen(false)}
        footer={
          <View className="flex-row gap-2">
            <View className="flex-1">
              <Button
                label="Preview"
                variant="secondary"
                icon={<Eye size={15} color="#334155" />}
                onPress={() => {
                  setReturnToTplEditor(true);
                  setTplOpen(false);
                  setPreviewTpl({
                    id: editingTpl?.id,
                    name: tplForm.name.trim() || 'Draft Certificate',
                    certificate_type: tplForm.certificate_type,
                    template_body: tplForm.template_body,
                    is_active: true,
                  });
                }}
              />
            </View>
            <View className="flex-1">
              <Button
                label={editingTpl ? 'Update Template' : 'Save Template'}
                loading={saveTplMut.isPending}
                onPress={() => saveTplMut.mutate()}
              />
            </View>
          </View>
        }
      >
        <FormField
          label="Template Name *"
          value={tplForm.name}
          onChangeText={(v) => setTplForm((f) => ({ ...f, name: v }))}
          placeholder="e.g. Bonafide Certificate"
        />
        <Text className="mb-1 text-xs font-semibold text-slate-600">Type *</Text>
        <View className="mb-3 flex-row flex-wrap gap-1.5">
          {CERT_TYPES.map((ct) => (
            <TouchableOpacity
              key={ct}
              onPress={() => setTplForm((f) => ({ ...f, certificate_type: ct }))}
              className={`rounded-lg border px-3 py-1.5 ${tplForm.certificate_type === ct ? 'border-indigo-700 bg-indigo-50' : 'border-slate-300 bg-white'}`}
            >
              <Text
                className={`text-xs font-semibold ${tplForm.certificate_type === ct ? 'text-indigo-700' : 'text-slate-600'}`}
              >
                {titleCaseStatus(ct)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <FormField
          label="Template Text *"
          value={tplForm.template_body}
          onChangeText={(v) => setTplForm((f) => ({ ...f, template_body: v }))}
          multiline
          numberOfLines={4}
        />
        <Text className="mb-1.5 text-xs font-semibold text-slate-600">
          Tap to Insert Merge Field
        </Text>
        <View className="mb-2 flex-row flex-wrap gap-1.5">
          {CERTIFICATE_PLACEHOLDERS.map((p) => (
            <TouchableOpacity
              key={p.token}
              onPress={() => appendToken(p.token)}
              className="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1"
            >
              <Text className="text-[10px] font-bold text-indigo-700">{p.token}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </BottomDrawer>

      {/* Interactive Preview Template Drawer */}
      <TemplatePreviewDrawer
        visible={Boolean(previewTpl)}
        template={previewTpl}
        school={schoolQ.data}
        studentOptions={studentOptions}
        canManage={canManage}
        onClose={() => {
          setPreviewTpl(null);
          if (returnToTplEditor) {
            setReturnToTplEditor(false);
            setTplOpen(true);
          }
        }}
        onEdit={
          previewTpl?.id && !returnToTplEditor
            ? () => {
                const found = (tplQ.data ?? []).find((t) => t.id === previewTpl.id);
                setPreviewTpl(null);
                if (found) openEditTemplate(found);
              }
            : undefined
        }
        onIssue={
          previewTpl?.id && !returnToTplEditor
            ? () => {
                const id = previewTpl.id!;
                setPreviewTpl(null);
                setIssueErr(null);
                setIssueForm({ template_id: id, student_id: '', issued_date: todayIsoDate() });
                setIssueOpen(true);
              }
            : undefined
        }
      />

      {/* Interactive Preview Certificate Drawer */}
      <CertificatePreviewDrawer
        visible={Boolean(previewCert)}
        certificate={previewCert}
        school={schoolQ.data}
        onClose={() => setPreviewCert(null)}
      />

      <ConfirmDialog
        visible={Boolean(deleteTpl)}
        title="Delete Template?"
        message={`Delete "${deleteTpl?.name ?? ''}"?`}
        confirmLabel="Delete"
        destructive
        loading={deleteTplMut.isPending}
        onCancel={() => setDeleteTpl(null)}
        onConfirm={() => deleteTpl && deleteTplMut.mutate(deleteTpl.id)}
      />
    </Screen>
  );
}
