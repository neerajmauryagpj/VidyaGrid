import React, { useEffect, useMemo, useState } from 'react';
import {
  Platform,
  Share,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import {
  Award,
  CheckCircle2,
  Copy,
  FileCheck2,
  GraduationCap,
  Pencil,
  Printer,
  Share2,
  ShieldCheck,
} from 'lucide-react-native';
import {
  reportsService,
  type CertificateStudentContext,
  type CertificateTemplateRow,
  type IssuedCertificateRow,
} from '@/services/api';
import type { School } from '@/types/database';
import { formatDate, titleCaseStatus, todayIsoDate } from '@/utils/format';
import { Badge, Button, LoadingState } from '@/components/ui';
import { BottomDrawer } from '@/components/BottomDrawer';
import { PersonSelectField, type PersonOption } from '@/components/PersonSelectField';
import { useAppToast } from '@/hooks/useAppToast';

export interface CertificatePlaceholderDef {
  token: string;
  label: string;
  sample: string;
}

export const CERTIFICATE_PLACEHOLDERS: CertificatePlaceholderDef[] = [
  { token: '{{student_name}}', label: 'Student Name', sample: 'Aarav Sharma' },
  { token: '{{admission_number}}', label: 'Admission #', sample: 'VG-2026-0142' },
  { token: '{{class_name}}', label: 'Class', sample: 'Class 8' },
  { token: '{{section_name}}', label: 'Section', sample: 'A' },
  { token: '{{roll_number}}', label: 'Roll #', sample: '12' },
  { token: '{{dob}}', label: 'Date of Birth', sample: '14 Aug 2012' },
  { token: '{{guardian_name}}', label: 'Guardian', sample: 'Rajesh Sharma' },
  { token: '{{school_name}}', label: 'School Name', sample: 'VidyaGrid Public School' },
  { token: '{{academic_session}}', label: 'Session', sample: '2026-27' },
  { token: '{{issued_date}}', label: 'Issued Date', sample: formatDate(todayIsoDate()) },
  { token: '{{certificate_number}}', label: 'Cert #', sample: 'VG-CERT-0001' },
];

const KNOWN_TOKENS = new Set(CERTIFICATE_PLACEHOLDERS.map((p) => p.token));

const TYPE_ACCENTS: Record<
  string,
  { border: string; softBg: string; text: string; sealBg: string; badgeTone: 'brand' | 'warning' | 'success' | 'info' | 'neutral' }
> = {
  bonafide: { border: '#002776', softBg: '#EFF4FF', text: '#001F5E', sealBg: '#002776', badgeTone: 'brand' },
  transfer: { border: '#B45309', softBg: '#FEF3C7', text: '#92400E', sealBg: '#B45309', badgeTone: 'warning' },
  character: { border: '#059669', softBg: '#D1FAE5', text: '#065F46', sealBg: '#059669', badgeTone: 'success' },
  completion: { border: '#0284C7', softBg: '#E0F2FE', text: '#075985', sealBg: '#0284C7', badgeTone: 'info' },
  custom: { border: '#475569', softBg: '#F1F5F9', text: '#334155', sealBg: '#475569', badgeTone: 'neutral' },
};

function getAccent(type?: string | null) {
  return TYPE_ACCENTS[type ?? 'custom'] ?? TYPE_ACCENTS.custom;
}

export function extractTemplateTokens(body: string): { known: string[]; unknown: string[] } {
  const matches = body.match(/\{\{[a-zA-Z0-9_]+\}\}/g) ?? [];
  const unique = Array.from(new Set(matches));
  return {
    known: unique.filter((t) => KNOWN_TOKENS.has(t)),
    unknown: unique.filter((t) => !KNOWN_TOKENS.has(t)),
  };
}

export function interpolateCertificateBody(
  body: string,
  values: Record<string, string | undefined>
): string {
  return body.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (match, key: string) => {
    const val = values[key];
    return val !== undefined && val !== '' ? val : match;
  });
}

function buildSchoolAddress(school?: School | null): string {
  if (!school) return 'Academic Campus';
  const parts = [school.address, school.city, school.state, school.postal_code].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'Academic Campus';
}

function buildPlaceholderValues({
  school,
  studentContext,
  certificateNumber,
  issuedDate,
  useSample = false,
}: {
  school?: School | null;
  studentContext?: CertificateStudentContext | null;
  certificateNumber?: string;
  issuedDate?: string;
  useSample?: boolean;
}): Record<string, string> {
  const sampleMap: Record<string, string> = {};
  for (const p of CERTIFICATE_PLACEHOLDERS) {
    const k = p.token.slice(2, -2);
    sampleMap[k] = p.sample;
  }

  const classDisplay = studentContext?.className
    ? studentContext.sectionName
      ? `${studentContext.className} - ${studentContext.sectionName}`
      : studentContext.className
    : useSample
      ? sampleMap.class_name
      : '—';

  return {
    student_name: studentContext?.studentName || (useSample ? sampleMap.student_name : 'Student'),
    admission_number: studentContext?.admissionNumber || (useSample ? sampleMap.admission_number : '—'),
    class_name: studentContext?.className || (useSample ? sampleMap.class_name : classDisplay),
    section_name: studentContext?.sectionName || (useSample ? sampleMap.section_name : '—'),
    roll_number: studentContext?.rollNumber || (useSample ? sampleMap.roll_number : '—'),
    dob: studentContext?.dob ? formatDate(studentContext.dob) : useSample ? sampleMap.dob : '—',
    guardian_name: studentContext?.guardianName || (useSample ? sampleMap.guardian_name : '—'),
    school_name: school?.name || sampleMap.school_name,
    academic_session: studentContext?.sessionName || (useSample ? sampleMap.academic_session : 'Current Session'),
    issued_date: issuedDate ? formatDate(issuedDate) : sampleMap.issued_date,
    certificate_number: certificateNumber || sampleMap.certificate_number,
  };
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function printCertificateOnWeb({
  school,
  title,
  certificateType,
  certificateNumber,
  issuedDate,
  renderedBody,
  studentContext,
}: {
  school?: School | null;
  title: string;
  certificateType: string;
  certificateNumber: string;
  issuedDate: string;
  renderedBody: string;
  studentContext?: CertificateStudentContext | null;
}) {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  const accent = getAccent(certificateType);
  const schoolName = school?.name || 'VidyaGrid Public School';
  const schoolAddr = buildSchoolAddress(school);
  const classLine = studentContext?.className
    ? `${studentContext.className}${studentContext.sectionName ? ` (${studentContext.sectionName})` : ''}`
    : '—';

  const html = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)} - ${escapeHtml(certificateNumber)}</title>
    <style>
      body { font-family: Georgia, 'Times New Roman', serif; margin: 0; padding: 28px; background: #f8fafc; color: #0f172a; }
      .sheet { max-width: 780px; margin: 0 auto; background: #fff; border: 6px double ${accent.border}; padding: 36px 40px; border-radius: 6px; }
      .center { text-align: center; }
      .school { font-size: 24px; font-weight: bold; color: #0f172a; margin: 0; letter-spacing: 0.5px; }
      .meta { font-family: Arial, sans-serif; font-size: 12px; color: #475569; margin-top: 4px; }
      .divider { border: 0; border-top: 1px solid ${accent.border}; margin: 18px 0; opacity: 0.5; }
      .ref-row { display: flex; justify-content: space-between; font-family: Arial, sans-serif; font-size: 12px; color: #334155; font-weight: 600; }
      .title { display: inline-block; margin: 18px auto; padding: 8px 22px; background: ${accent.softBg}; color: ${accent.text}; border: 1px solid ${accent.border}; border-radius: 999px; font-family: Arial, sans-serif; font-size: 14px; font-weight: bold; letter-spacing: 1px; text-transform: uppercase; }
      .body { font-size: 16px; line-height: 1.9; color: #1e293b; text-align: justify; margin: 16px 0 24px; white-space: pre-wrap; }
      .details { display: flex; flex-wrap: wrap; gap: 10px 24px; font-family: Arial, sans-serif; font-size: 12px; color: #475569; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 16px; margin-bottom: 36px; }
      .sigs { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 44px; font-family: Arial, sans-serif; font-size: 12px; color: #334155; }
      .sig-line { width: 170px; border-top: 1px solid #475569; padding-top: 6px; text-align: center; font-weight: 600; }
      .seal { width: 84px; height: 84px; border-radius: 42px; border: 2px dashed ${accent.border}; display: flex; align-items: center; justify-content: center; font-size: 10px; font-weight: bold; color: ${accent.text}; text-transform: uppercase; }
      @media print { body { background: #fff; padding: 0; } .sheet { max-width: none; } }
    </style>
  </head>
  <body>
    <div class="sheet">
      <div class="center">
        <p class="school">${escapeHtml(schoolName)}</p>
        <div class="meta">${escapeHtml(schoolAddr)}</div>
        ${school?.affiliation_number ? `<div class="meta">Affiliation No: ${escapeHtml(school.affiliation_number)}</div>` : ''}
      </div>
      <hr class="divider" />
      <div class="ref-row">
        <span>Ref No: ${escapeHtml(certificateNumber)}</span>
        <span>Date: ${escapeHtml(formatDate(issuedDate))}</span>
      </div>
      <div class="center"><div class="title">${escapeHtml(title)}</div></div>
      <div class="body">${escapeHtml(renderedBody)}</div>
      <div class="details">
        <div><strong>Student:</strong> ${escapeHtml(studentContext?.studentName || '—')}</div>
        <div><strong>Admission #:</strong> ${escapeHtml(studentContext?.admissionNumber || '—')}</div>
        <div><strong>Class:</strong> ${escapeHtml(classLine)}</div>
        <div><strong>Session:</strong> ${escapeHtml(studentContext?.sessionName || '—')}</div>
      </div>
      <div class="sigs">
        <div class="sig-line">Class Teacher</div>
        <div class="seal">Official<br/>Seal</div>
        <div class="sig-line">Principal</div>
      </div>
    </div>
    <script>window.onload = function() { window.print(); };</script>
  </body>
</html>`;

  const w = window.open('', '_blank', 'width=880,height=720');
  if (!w) return false;
  w.document.open();
  w.document.write(html);
  w.document.close();
  return true;
}

async function copyTextSafe(text: string): Promise<boolean> {
  if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Shared ornamental certificate paper preview card rendered identically
 * inside both Template Preview and Certificate Preview drawers.
 */
function CertificatePaper({
  school,
  title,
  certificateType,
  certificateNumber,
  issuedDate,
  bodyText,
  studentContext,
  isSample = false,
}: {
  school?: School | null;
  title: string;
  certificateType: string;
  certificateNumber: string;
  issuedDate: string;
  bodyText: string;
  studentContext?: CertificateStudentContext | null;
  isSample?: boolean;
}) {
  const accent = getAccent(certificateType);
  const schoolName = school?.name || 'VidyaGrid Public School';
  const schoolAddr = buildSchoolAddress(school);
  const contactParts = [school?.phone, school?.email].filter(Boolean);
  const serifFont = Platform.OS === 'android' ? 'serif' : 'Georgia';

  return (
    <View
      style={{
        backgroundColor: '#FFFFFF',
        borderWidth: 2,
        borderColor: accent.border,
        borderRadius: 14,
        padding: 5,
      }}
    >
      <View
        style={{
          borderWidth: 1,
          borderColor: accent.border,
          borderRadius: 10,
          paddingHorizontal: 14,
          paddingVertical: 16,
          backgroundColor: '#FFFEFC',
          overflow: 'hidden',
        }}
      >
        {/* Top sample/verified ribbon */}
        <View className="mb-2 flex-row items-center justify-between">
          <View
            style={{ backgroundColor: accent.softBg, borderColor: accent.border }}
            className="flex-row items-center rounded-full border px-2 py-0.5"
          >
            {isSample ? (
              <FileCheck2 size={11} color={accent.text} />
            ) : (
              <CheckCircle2 size={11} color={accent.text} />
            )}
            <Text style={{ color: accent.text }} className="ml-1 text-[10px] font-bold uppercase">
              {isSample ? 'Template Preview' : 'Issued & Verified'}
            </Text>
          </View>
          <Text className="text-[10px] font-semibold text-slate-400">
            {titleCaseStatus(certificateType)}
          </Text>
        </View>

        {/* School Letterhead */}
        <View className="items-center pb-3 pt-1">
          <View
            style={{ backgroundColor: accent.softBg, borderColor: accent.border }}
            className="mb-2 h-11 w-11 items-center justify-center rounded-full border"
          >
            <GraduationCap size={22} color={accent.border} />
          </View>
          <Text
            className="text-center text-base font-extrabold text-slate-900"
            style={{ fontFamily: serifFont }}
          >
            {schoolName}
          </Text>
          <Text className="mt-0.5 text-center text-[10px] text-slate-500">
            {schoolAddr}
          </Text>
          {school?.affiliation_number ? (
            <Text className="mt-0.5 text-center text-[10px] font-medium text-slate-500">
              Affiliation No: {school.affiliation_number}
            </Text>
          ) : null}
          {contactParts.length > 0 ? (
            <Text className="mt-0.5 text-center text-[9px] text-slate-400">
              {contactParts.join(' · ')}
            </Text>
          ) : null}
        </View>

        <View style={{ height: 1, backgroundColor: accent.border, opacity: 0.35 }} />

        {/* Ref & Date */}
        <View className="my-2.5 flex-row items-center justify-between">
          <Text className="text-[10px] font-bold text-slate-700">
            Ref: {certificateNumber}
          </Text>
          <Text className="text-[10px] font-semibold text-slate-600">
            Date: {formatDate(issuedDate)}
          </Text>
        </View>

        {/* Certificate Title Pill */}
        <View className="my-2 items-center">
          <View
            style={{ backgroundColor: accent.softBg, borderColor: accent.border }}
            className="flex-row items-center rounded-full border px-4 py-1.5"
          >
            <Award size={13} color={accent.text} />
            <Text
              style={{ color: accent.text }}
              className="ml-1.5 text-xs font-extrabold uppercase tracking-wide"
            >
              {title}
            </Text>
          </View>
        </View>

        {/* Body Content */}
        <View className="my-3 rounded-xl border border-slate-100 bg-white px-3 py-3">
          <Text
            className="text-[13px] leading-6 text-slate-800"
            style={{ fontFamily: serifFont }}
          >
            {bodyText}
          </Text>
        </View>

        {/* Student Quick Metadata */}
        {studentContext ? (
          <View className="mb-3 flex-row flex-wrap rounded-lg border border-slate-200 bg-slate-50 p-2.5">
            {studentContext.studentName ? (
              <View className="mb-1.5 w-1/2 pr-2">
                <Text className="text-[9px] font-semibold uppercase text-slate-400">Student</Text>
                <Text className="text-[11px] font-bold text-slate-800" numberOfLines={1}>
                  {studentContext.studentName}
                </Text>
              </View>
            ) : null}
            {studentContext.admissionNumber ? (
              <View className="mb-1.5 w-1/2">
                <Text className="text-[9px] font-semibold uppercase text-slate-400">Admission #</Text>
                <Text className="text-[11px] font-bold text-slate-800" numberOfLines={1}>
                  {studentContext.admissionNumber}
                </Text>
              </View>
            ) : null}
            {studentContext.className ? (
              <View className="w-1/2 pr-2">
                <Text className="text-[9px] font-semibold uppercase text-slate-400">Class / Section</Text>
                <Text className="text-[11px] font-semibold text-slate-700" numberOfLines={1}>
                  {studentContext.className}
                  {studentContext.sectionName ? ` · ${studentContext.sectionName}` : ''}
                </Text>
              </View>
            ) : null}
            {studentContext.sessionName ? (
              <View className="w-1/2">
                <Text className="text-[9px] font-semibold uppercase text-slate-400">Session</Text>
                <Text className="text-[11px] font-semibold text-slate-700" numberOfLines={1}>
                  {studentContext.sessionName}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Signature & Seal Row */}
        <View className="mt-4 flex-row items-end justify-between px-1">
          <View className="w-[30%] items-center">
            <View className="mb-1 h-px w-full bg-slate-400" />
            <Text className="text-[10px] font-semibold text-slate-600">Class Teacher</Text>
          </View>

          <View
            style={{ borderColor: accent.border, backgroundColor: accent.softBg }}
            className="h-14 w-14 items-center justify-center rounded-full border border-dashed"
          >
            <ShieldCheck size={16} color={accent.text} />
            <Text
              style={{ color: accent.text }}
              className="mt-0.5 text-[7px] font-extrabold uppercase"
            >
              {isSample ? 'Sample' : 'Official'}
            </Text>
          </View>

          <View className="w-[30%] items-center">
            <View className="mb-1 h-px w-full bg-slate-400" />
            <Text className="text-[10px] font-semibold text-slate-600">Principal</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

/**
 * Interactive Preview Template bottom drawer.
 * Allows switching between Sample Data, Raw Placeholders, and testing live with a real student.
 */
export function TemplatePreviewDrawer({
  visible,
  template,
  school,
  studentOptions,
  canManage,
  onClose,
  onEdit,
  onIssue,
}: {
  visible: boolean;
  template: {
    id?: string;
    name: string;
    certificate_type: CertificateTemplateRow['certificate_type'];
    template_body: string;
    is_active?: boolean;
  } | null;
  school?: School | null;
  studentOptions: PersonOption[];
  canManage: boolean;
  onClose: () => void;
  onEdit?: () => void;
  onIssue?: () => void;
}) {
  const [mode, setMode] = useState<'sample' | 'raw' | 'student'>('sample');
  const [selectedStudentId, setSelectedStudentId] = useState('');

  useEffect(() => {
    if (!visible) {
      setMode('sample');
      setSelectedStudentId('');
    }
  }, [visible, template?.id]);

  const studentCtxQ = useQuery({
    queryKey: ['certificate-student-context', selectedStudentId],
    queryFn: () => reportsService.getCertificateStudentContext(selectedStudentId),
    enabled: visible && mode === 'student' && Boolean(selectedStudentId),
    staleTime: 0,
  });

  const tokens = useMemo(
    () => extractTemplateTokens(template?.template_body ?? ''),
    [template?.template_body]
  );

  const previewBody = useMemo(() => {
    if (!template) return '';
    if (mode === 'raw') return template.template_body;
    const values = buildPlaceholderValues({
      school,
      studentContext: mode === 'student' && selectedStudentId ? studentCtxQ.data : null,
      useSample: mode === 'sample' || !selectedStudentId,
    });
    return interpolateCertificateBody(template.template_body, values);
  }, [template, mode, school, selectedStudentId, studentCtxQ.data]);

  const paperStudentContext: CertificateStudentContext | null = useMemo(() => {
    if (mode === 'raw') return null;
    if (mode === 'student' && selectedStudentId && studentCtxQ.data) {
      return studentCtxQ.data;
    }
    return {
      studentName: 'Aarav Sharma',
      admissionNumber: 'VG-2026-0142',
      className: 'Class 8',
      sectionName: 'A',
      sessionName: '2026-27',
    };
  }, [mode, selectedStudentId, studentCtxQ.data]);

  return (
    <BottomDrawer
      visible={visible && Boolean(template)}
      title="Preview Template"
      subtitle={template ? `${template.name} · ${titleCaseStatus(template.certificate_type)}` : undefined}
      onClose={onClose}
      maxHeightPct="92%"
      footer={
        template ? (
          <View className="flex-row gap-2">
            {canManage && onEdit ? (
              <View className="flex-1">
                <Button
                  label="Edit"
                  variant="secondary"
                  icon={<Pencil size={15} color="#334155" />}
                  onPress={onEdit}
                />
              </View>
            ) : null}
            {canManage && onIssue && template.id ? (
              <View className="flex-1">
                <Button
                  label="Issue Certificate"
                  icon={<FileCheck2 size={15} color="#FFFFFF" />}
                  onPress={onIssue}
                />
              </View>
            ) : (
              <View className="flex-1">
                <Button label="Close" variant="secondary" onPress={onClose} />
              </View>
            )}
          </View>
        ) : undefined
      }
    >
      {template ? (
        <>
          {/* Interactive Mode Switcher */}
          <View className="mb-3 flex-row rounded-xl bg-slate-100 p-1">
            {([
              { key: 'sample', label: 'Sample Data' },
              { key: 'student', label: 'Real Student' },
              { key: 'raw', label: 'Placeholders' },
            ] as const).map((item) => {
              const active = mode === item.key;
              return (
                <TouchableOpacity
                  key={item.key}
                  onPress={() => setMode(item.key)}
                  className={`flex-1 items-center rounded-lg py-2 ${active ? 'bg-white' : 'bg-transparent'}`}
                  style={active ? { elevation: 1 } : undefined}
                >
                  <Text
                    className={`text-[11px] font-bold ${active ? 'text-indigo-700' : 'text-slate-600'}`}
                  >
                    {item.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {mode === 'student' ? (
            <PersonSelectField
              label="Test With Student"
              value={selectedStudentId}
              onChange={setSelectedStudentId}
              options={studentOptions}
              placeholder="Choose a student to test merge fields"
            />
          ) : null}

          {mode === 'student' && selectedStudentId && studentCtxQ.isLoading ? (
            <LoadingState message="Loading student details..." />
          ) : (
            <CertificatePaper
              school={school}
              title={template.name}
              certificateType={template.certificate_type}
              certificateNumber="VG-CERT-SAMPLE"
              issuedDate={todayIsoDate()}
              bodyText={previewBody}
              studentContext={paperStudentContext}
              isSample
            />
          )}

          {/* Detected Placeholders Summary */}
          <View className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <Text className="mb-1.5 text-[11px] font-bold text-slate-700">
              Detected Merge Fields ({tokens.known.length})
            </Text>
            {tokens.known.length === 0 ? (
              <Text className="text-[11px] text-slate-500">
                No dynamic placeholders detected. This template will render static text.
              </Text>
            ) : (
              <View className="flex-row flex-wrap gap-1.5">
                {tokens.known.map((tok) => (
                  <Badge key={tok} label={tok} tone="brand" />
                ))}
              </View>
            )}
            {tokens.unknown.length > 0 ? (
              <View className="mt-2.5 border-t border-amber-200 pt-2">
                <Text className="mb-1 text-[11px] font-bold text-amber-800">
                  Unrecognized Tokens ({tokens.unknown.length})
                </Text>
                <View className="flex-row flex-wrap gap-1.5">
                  {tokens.unknown.map((tok) => (
                    <Badge key={tok} label={tok} tone="warning" />
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        </>
      ) : null}
    </BottomDrawer>
  );
}

/**
 * Interactive Preview Certificate bottom drawer for issued certificates.
 * Displays the live rendered certificate with real school & student enrollment data,
 * structured metadata view, Share, Copy Reference, and Print on web.
 */
export function CertificatePreviewDrawer({
  visible,
  certificate,
  school,
  onClose,
}: {
  visible: boolean;
  certificate: IssuedCertificateRow | null;
  school?: School | null;
  onClose: () => void;
}) {
  const appToast = useAppToast();
  const [view, setView] = useState<'preview' | 'details'>('preview');

  useEffect(() => {
    if (!visible) setView('preview');
  }, [visible, certificate?.id]);

  const studentCtxQ = useQuery({
    queryKey: ['certificate-student-context', certificate?.student_id ?? ''],
    queryFn: () => reportsService.getCertificateStudentContext(certificate!.student_id),
    enabled: visible && Boolean(certificate?.student_id),
    staleTime: 0,
  });

  const mergedContext: CertificateStudentContext = useMemo(() => {
    const fallbackName = certificate?.students
      ? `${certificate.students.first_name} ${certificate.students.last_name}`.trim()
      : 'Student';
    return {
      studentName: studentCtxQ.data?.studentName || fallbackName,
      admissionNumber: studentCtxQ.data?.admissionNumber || certificate?.students?.admission_number,
      dob: studentCtxQ.data?.dob || certificate?.students?.dob || undefined,
      guardianName: studentCtxQ.data?.guardianName || certificate?.students?.emergency_contact_name || undefined,
      className: studentCtxQ.data?.className,
      sectionName: studentCtxQ.data?.sectionName,
      rollNumber: studentCtxQ.data?.rollNumber,
      sessionName: studentCtxQ.data?.sessionName,
    };
  }, [certificate, studentCtxQ.data]);

  const certTitle = certificate?.certificate_templates?.name ?? 'Certificate';
  const certType = certificate?.certificate_templates?.certificate_type ?? 'custom';
  const rawBody =
    certificate?.certificate_templates?.template_body ||
    'This is to certify that {{student_name}} (Admission #{{admission_number}}) is a student of {{school_name}}.';

  const renderedBody = useMemo(() => {
    if (!certificate) return '';
    const values = buildPlaceholderValues({
      school,
      studentContext: mergedContext,
      certificateNumber: certificate.certificate_number,
      issuedDate: certificate.issued_date,
      useSample: false,
    });
    return interpolateCertificateBody(rawBody, values);
  }, [certificate, school, mergedContext, rawBody]);

  const handleShare = async () => {
    if (!certificate) return;
    const message = [
      school?.name || 'VidyaGrid Public School',
      `${certTitle} (${certificate.certificate_number})`,
      `Issued: ${formatDate(certificate.issued_date)}`,
      '',
      renderedBody,
    ].join('\n');
    try {
      await Share.share({ message, title: `${certTitle} - ${certificate.certificate_number}` });
    } catch {
      const copied = await copyTextSafe(message);
      if (copied) appToast.success('Certificate text copied to clipboard.');
      else appToast.error('Unable to share certificate on this device.');
    }
  };

  const handleCopyRef = async () => {
    if (!certificate) return;
    const copied = await copyTextSafe(certificate.certificate_number);
    if (copied) appToast.success(`Copied ${certificate.certificate_number}.`);
    else appToast.info(`Certificate Ref: ${certificate.certificate_number}`);
  };

  const handlePrint = () => {
    if (!certificate) return;
    const ok = printCertificateOnWeb({
      school,
      title: certTitle,
      certificateType: certType,
      certificateNumber: certificate.certificate_number,
      issuedDate: certificate.issued_date,
      renderedBody,
      studentContext: mergedContext,
    });
    if (!ok) {
      appToast.warning('Allow pop-ups to print this certificate.');
    }
  };

  return (
    <BottomDrawer
      visible={visible && Boolean(certificate)}
      title="Preview Certificate"
      subtitle={certificate ? `${certificate.certificate_number} · ${certTitle}` : undefined}
      onClose={onClose}
      maxHeightPct="92%"
      footer={
        certificate ? (
          <View className="flex-row gap-2">
            {Platform.OS === 'web' ? (
              <View className="flex-1">
                <Button
                  label="Print / PDF"
                  variant="secondary"
                  icon={<Printer size={15} color="#334155" />}
                  onPress={handlePrint}
                />
              </View>
            ) : (
              <View className="flex-1">
                <Button
                  label="Copy Ref"
                  variant="secondary"
                  icon={<Copy size={15} color="#334155" />}
                  onPress={() => void handleCopyRef()}
                />
              </View>
            )}
            <View className="flex-1">
              <Button
                label="Share"
                icon={<Share2 size={15} color="#FFFFFF" />}
                onPress={() => void handleShare()}
              />
            </View>
          </View>
        ) : undefined
      }
    >
      {certificate ? (
        <>
          {/* View Toggle */}
          <View className="mb-3 flex-row rounded-xl bg-slate-100 p-1">
            {([
              { key: 'preview', label: 'Certificate' },
              { key: 'details', label: 'Record Details' },
            ] as const).map((item) => {
              const active = view === item.key;
              return (
                <TouchableOpacity
                  key={item.key}
                  onPress={() => setView(item.key)}
                  className={`flex-1 items-center rounded-lg py-2 ${active ? 'bg-white' : 'bg-transparent'}`}
                  style={active ? { elevation: 1 } : undefined}
                >
                  <Text
                    className={`text-xs font-bold ${active ? 'text-indigo-700' : 'text-slate-600'}`}
                  >
                    {item.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {studentCtxQ.isLoading ? (
            <LoadingState message="Preparing certificate preview..." />
          ) : view === 'preview' ? (
            <CertificatePaper
              school={school}
              title={certTitle}
              certificateType={certType}
              certificateNumber={certificate.certificate_number}
              issuedDate={certificate.issued_date}
              bodyText={renderedBody}
              studentContext={mergedContext}
            />
          ) : (
            <View className="rounded-2xl border border-slate-200 bg-white p-4">
              {[
                { label: 'Certificate Number', value: certificate.certificate_number },
                { label: 'Template Name', value: certTitle },
                { label: 'Certificate Type', value: titleCaseStatus(certType) },
                { label: 'Student Name', value: mergedContext.studentName || '—' },
                { label: 'Admission Number', value: mergedContext.admissionNumber || '—' },
                {
                  label: 'Class & Section',
                  value: mergedContext.className
                    ? `${mergedContext.className}${mergedContext.sectionName ? ` · ${mergedContext.sectionName}` : ' (No Section)'}`
                    : '—',
                },
                { label: 'Roll Number', value: mergedContext.rollNumber || '—' },
                { label: 'Academic Session', value: mergedContext.sessionName || '—' },
                { label: 'Guardian', value: mergedContext.guardianName || '—' },
                { label: 'Date of Birth', value: mergedContext.dob ? formatDate(mergedContext.dob) : '—' },
                { label: 'Issued Date', value: formatDate(certificate.issued_date) },
              ].map((row, idx, arr) => (
                <View
                  key={row.label}
                  className={`flex-row items-center justify-between py-2.5 ${idx < arr.length - 1 ? 'border-b border-slate-100' : ''}`}
                >
                  <Text className="text-xs text-slate-500">{row.label}</Text>
                  <Text className="max-w-[60%] text-right text-xs font-bold text-slate-900">
                    {row.value}
                  </Text>
                </View>
              ))}

              <TouchableOpacity
                onPress={() => void handleCopyRef()}
                className="mt-3 flex-row items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 py-2.5"
              >
                <Copy size={14} color="#002776" />
                <Text className="ml-1.5 text-xs font-bold text-indigo-700">
                  Copy Certificate Number
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </>
      ) : null}
    </BottomDrawer>
  );
}
