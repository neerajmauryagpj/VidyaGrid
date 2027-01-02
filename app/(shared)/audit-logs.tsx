import React, { useMemo, useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Clock,
  History,
  Search,
  User,
  X,
} from 'lucide-react-native';
import { reportsService } from '@/services/api';
import type { AuditLogItem } from '@/types/database';
import { formatDate, getErrorMessage, titleCaseStatus } from '@/utils/format';
import { Badge, Button, Card, EmptyState, ErrorState, LoadingState, Screen } from '@/components/ui';
import { BottomDrawer, LoadMoreBar } from '@/components/BottomDrawer';

const PAGE_SIZE = 30;

const MODULE_GROUPS: Array<{ key: string; label: string; entities: string[] }> = [
  { key: 'all', label: 'All Modules', entities: [] },
  {
    key: 'rbac',
    label: 'Roles & Users',
    entities: ['profiles', 'user_roles', 'role_permissions', 'user_permissions'],
  },
  {
    key: 'students',
    label: 'Students',
    entities: ['students', 'student_enrollments', 'guardians', 'student_guardians'],
  },
  {
    key: 'staff',
    label: 'Staff & HR',
    entities: ['staff', 'departments', 'designations', 'teacher_assignments', 'payroll_records'],
  },
  {
    key: 'attendance',
    label: 'Attendance',
    entities: ['student_attendance', 'staff_attendance', 'attendance_corrections'],
  },
  {
    key: 'leaves',
    label: 'Leaves',
    entities: ['leave_types', 'leave_applications'],
  },
  {
    key: 'academics',
    label: 'Academics',
    entities: [
      'classes',
      'sections',
      'subjects',
      'class_subjects',
      'class_teachers',
      'timetable_periods',
      'timetables',
      'timetable_entries',
      'holidays',
      'academic_sessions',
    ],
  },
  {
    key: 'admissions',
    label: 'Admissions',
    entities: ['admission_enquiries', 'admission_applications'],
  },
  {
    key: 'homework',
    label: 'Homework',
    entities: ['homework', 'homework_submissions'],
  },
  {
    key: 'exams',
    label: 'Exams',
    entities: ['examinations', 'exam_subjects', 'exam_marks', 'report_cards'],
  },
  {
    key: 'fees',
    label: 'Fees & Finance',
    entities: ['fee_structures', 'fee_invoices', 'payments', 'payment_refunds', 'expenses'],
  },
  {
    key: 'settings',
    label: 'Settings',
    entities: ['schools', 'school_settings'],
  },
  {
    key: 'others',
    label: 'Library & More',
    entities: ['books', 'book_issues', 'transport_routes', 'vehicles', 'drivers', 'announcements', 'inventory_items'],
  },
];

type ActionFilter = 'all' | 'created' | 'updated' | 'deleted';

function getOperationMeta(action: string, metadata?: Record<string, unknown>) {
  const op = String(metadata?.operation ?? '').toUpperCase();
  if (op === 'INSERT' || action.endsWith('.created')) {
    return { label: 'Created', tone: 'success' as const, color: '#059669' };
  }
  if (op === 'UPDATE' || action.endsWith('.updated')) {
    return { label: 'Updated', tone: 'warning' as const, color: '#D97706' };
  }
  if (op === 'DELETE' || action.endsWith('.deleted')) {
    return { label: 'Deleted', tone: 'danger' as const, color: '#DC2626' };
  }
  return { label: 'Event', tone: 'brand' as const, color: '#002776' };
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return formatDate(iso);
  const timeStr = d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
  return `${formatDate(iso)}, ${timeStr}`;
}

function formatValue(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (typeof val === 'object') {
    try {
      return JSON.stringify(val);
    } catch {
      return String(val);
    }
  }
  return String(val);
}

function prettifyKey(key: string): string {
  return key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function AuditLogsScreen() {
  const [moduleKey, setModuleKey] = useState('all');
  const [actionFilter, setActionFilter] = useState<ActionFilter>('all');
  const [search, setSearch] = useState('');
  const [fetchLimit, setFetchLimit] = useState(100);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);

  const activeGroup = MODULE_GROUPS.find((g) => g.key === moduleKey) ?? MODULE_GROUPS[0];

  const q = useQuery({
    queryKey: ['audit-logs', moduleKey, actionFilter, fetchLimit],
    queryFn: () =>
      reportsService.getAuditLogs({
        entities: activeGroup.entities.length > 0 ? activeGroup.entities : undefined,
        actionSuffix: actionFilter === 'all' ? undefined : actionFilter,
        limit: fetchLimit,
      }),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const filteredLogs = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = q.data ?? [];
    if (!term) return list;
    return list.filter((log) => {
      const metaSummary = String(log.metadata?.summary ?? '');
      const metaJson = JSON.stringify(log.metadata ?? {});
      const hay = `${log.action} ${log.entity} ${log.profiles?.full_name ?? 'system'} ${metaSummary} ${metaJson}`.toLowerCase();
      return hay.includes(term);
    });
  }, [q.data, search]);

  const selectedDiffEntries = useMemo(() => {
    if (!selectedLog?.metadata) return [];
    const changed = selectedLog.metadata.changed_fields;
    if (!changed || typeof changed !== 'object' || Array.isArray(changed)) return [];
    return Object.entries(changed as Record<string, { old?: unknown; new?: unknown }>);
  }, [selectedLog]);

  const selectedSnapshotEntries = useMemo(() => {
    if (!selectedLog?.metadata) return [];
    const snap = selectedLog.metadata.new_data ?? selectedLog.metadata.old_data;
    if (!snap || typeof snap !== 'object' || Array.isArray(snap)) return [];
    return Object.entries(snap as Record<string, unknown>).filter(
      ([, v]) => v !== null && v !== undefined && v !== ''
    );
  }, [selectedLog]);

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      {/* Info Banner */}
      <View className="mb-3 flex-row items-center gap-2.5 rounded-2xl border border-indigo-100 bg-[#F4F9FF] p-3">
        <View className="h-9 w-9 items-center justify-center rounded-xl bg-[#002776]">
          <History size={17} color="#FFFFFF" />
        </View>
        <View className="flex-1">
          <Text className="text-xs font-extrabold text-[#002776]">
            Module Change History (Immutable)
          </Text>
          <Text className="mt-0.5 text-[10.5px] text-slate-600">
            Tracks creates, updates (field-level diff), and deletes across every school module.
          </Text>
        </View>
      </View>

      {/* Search */}
      <View className="mb-2.5 flex-row items-center rounded-xl border border-slate-300 bg-white px-3">
        <Search size={15} color="#94A3B8" />
        <TextInput
          value={search}
          onChangeText={(v) => {
            setSearch(v);
            setVisibleCount(PAGE_SIZE);
          }}
          placeholder="Search user, module, record, changed value..."
          placeholderTextColor="#94A3B8"
          className="ml-2 min-h-[40px] flex-1 text-xs text-slate-900"
        />
        {search ? (
          <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
            <X size={14} color="#94A3B8" />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Module Filter Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="mb-2.5"
        contentContainerStyle={{ gap: 6, paddingRight: 12 }}
      >
        {MODULE_GROUPS.map((g) => {
          const active = moduleKey === g.key;
          return (
            <TouchableOpacity
              key={g.key}
              onPress={() => {
                setModuleKey(g.key);
                setVisibleCount(PAGE_SIZE);
              }}
              className={`rounded-full border px-3 py-1.5 ${
                active ? 'border-[#002776] bg-[#002776]' : 'border-slate-300 bg-white'
              }`}
            >
              <Text
                className={`text-[11px] font-semibold ${active ? 'text-white' : 'text-slate-700'}`}
              >
                {g.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Action Filter Pills */}
      <View className="mb-3 flex-row gap-1.5">
        {([
          { key: 'all', label: 'All Actions' },
          { key: 'created', label: 'Created' },
          { key: 'updated', label: 'Updated' },
          { key: 'deleted', label: 'Deleted' },
        ] as const).map((a) => {
          const active = actionFilter === a.key;
          return (
            <TouchableOpacity
              key={a.key}
              onPress={() => {
                setActionFilter(a.key);
                setVisibleCount(PAGE_SIZE);
              }}
              className={`flex-1 items-center rounded-lg border py-1.5 ${
                active ? 'border-indigo-700 bg-indigo-50' : 'border-slate-200 bg-white'
              }`}
            >
              <Text
                className={`text-[11px] font-bold ${
                  active ? 'text-[#002776]' : 'text-slate-600'
                }`}
              >
                {a.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {q.isLoading ? (
        <LoadingState message="Loading module change logs..." />
      ) : q.error ? (
        <ErrorState message={getErrorMessage(q.error)} onRetry={() => void q.refetch()} />
      ) : filteredLogs.length === 0 ? (
        <EmptyState
          title="No matching change logs"
          description="Try changing the module filter, action filter, or search term."
        />
      ) : (
        <>
          {filteredLogs.slice(0, visibleCount).map((log) => {
            const op = getOperationMeta(log.action, log.metadata);
            const summary = typeof log.metadata?.summary === 'string' ? log.metadata.summary : null;
            const changedFieldsObj =
              log.metadata?.changed_fields && typeof log.metadata.changed_fields === 'object'
                ? Object.keys(log.metadata.changed_fields as Record<string, unknown>)
                : [];

            return (
              <TouchableOpacity
                key={log.id}
                activeOpacity={0.82}
                onPress={() => setSelectedLog(log)}
              >
                <Card className="mb-2.5 overflow-hidden p-3.5">
                  <View
                    className="absolute bottom-0 left-0 top-0 w-1"
                    style={{ backgroundColor: op.color }}
                  />
                  <View className="pl-2">
                    <View className="flex-row items-start justify-between gap-2">
                      <Text className="flex-1 text-xs font-extrabold text-slate-900">
                        {titleCaseStatus(log.entity.replace(/_/g, ' '))}
                        {' · '}
                        {op.label}
                      </Text>
                      <Badge label={op.label} tone={op.tone} />
                    </View>

                    {summary ? (
                      <Text className="mt-1 text-xs font-semibold text-[#002776]" numberOfLines={2}>
                        {summary}
                      </Text>
                    ) : (
                      <Text className="mt-1 text-[11px] font-medium text-slate-600" numberOfLines={1}>
                        {log.action}
                      </Text>
                    )}

                    {changedFieldsObj.length > 0 ? (
                      <View className="mt-1.5 flex-row flex-wrap gap-1">
                        {changedFieldsObj.slice(0, 4).map((f) => (
                          <View key={f} className="rounded bg-amber-50 px-1.5 py-0.5">
                            <Text className="text-[9.5px] font-bold text-amber-800">
                              {prettifyKey(f)}
                            </Text>
                          </View>
                        ))}
                        {changedFieldsObj.length > 4 ? (
                          <Text className="text-[9.5px] font-semibold text-slate-500">
                            +{changedFieldsObj.length - 4} more
                          </Text>
                        ) : null}
                      </View>
                    ) : null}

                    <View className="mt-2 flex-row items-center justify-between border-t border-slate-100 pt-1.5">
                      <View className="flex-row items-center gap-1">
                        <User size={11} color="#64748B" />
                        <Text className="text-[10.5px] font-medium text-slate-600">
                          {log.profiles?.full_name ?? 'System'}
                        </Text>
                      </View>
                      <View className="flex-row items-center gap-1">
                        <Clock size={11} color="#94A3B8" />
                        <Text className="text-[10px] text-slate-500">
                          {formatDateTime(log.created_at)}
                        </Text>
                      </View>
                    </View>
                  </View>
                </Card>
              </TouchableOpacity>
            );
          })}

          <LoadMoreBar
            shown={Math.min(visibleCount, filteredLogs.length)}
            total={filteredLogs.length}
            hasMore={visibleCount < filteredLogs.length || (q.data?.length ?? 0) >= fetchLimit}
            onLoadMore={() => {
              if (visibleCount < filteredLogs.length) {
                setVisibleCount((n) => n + PAGE_SIZE);
              } else {
                setFetchLimit((n) => n + 100);
                setVisibleCount((n) => n + PAGE_SIZE);
              }
            }}
            label="logs"
          />
        </>
      )}

      {/* Detailed Change Diff Drawer */}
      <BottomDrawer
        visible={Boolean(selectedLog)}
        title={
          selectedLog
            ? `${titleCaseStatus(selectedLog.entity.replace(/_/g, ' '))} Change`
            : 'Change Details'
        }
        subtitle={selectedLog ? formatDateTime(selectedLog.created_at) : undefined}
        maxHeightPct="90%"
        onClose={() => setSelectedLog(null)}
        footer={
          <Button label="Close" variant="secondary" size="sm" onPress={() => setSelectedLog(null)} />
        }
      >
        {selectedLog ? (() => {
          const op = getOperationMeta(selectedLog.action, selectedLog.metadata);
          const summary =
            typeof selectedLog.metadata?.summary === 'string'
              ? selectedLog.metadata.summary
              : null;
          return (
            <>
              <View className="mb-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <View className="flex-row items-center justify-between">
                  <Badge label={op.label} tone={op.tone} />
                  <Text className="text-[10.5px] font-semibold text-slate-500">
                    {selectedLog.action}
                  </Text>
                </View>
                {summary ? (
                  <Text className="mt-2 text-sm font-extrabold text-slate-900">{summary}</Text>
                ) : null}
                <Text className="mt-1 text-xs text-slate-600">
                  By:{' '}
                  <Text className="font-bold text-slate-900">
                    {selectedLog.profiles?.full_name ?? 'System'}
                  </Text>
                </Text>
                {selectedLog.entity_id ? (
                  <Text className="mt-0.5 text-[10.5px] text-slate-500">
                    Record ID: {selectedLog.entity_id}
                  </Text>
                ) : null}
              </View>

              {selectedDiffEntries.length > 0 ? (
                <>
                  <Text className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                    Changed Fields ({selectedDiffEntries.length})
                  </Text>
                  <View className="mb-3 gap-2">
                    {selectedDiffEntries.map(([field, diff]) => (
                      <View
                        key={field}
                        className="rounded-xl border border-slate-200 bg-white p-2.5"
                      >
                        <Text className="text-[11px] font-extrabold text-slate-800">
                          {prettifyKey(field)}
                        </Text>
                        <View className="mt-1.5 flex-row items-center gap-2">
                          <View className="flex-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1">
                            <Text className="text-[9px] font-bold uppercase text-red-600">Old</Text>
                            <Text className="text-[11px] font-medium text-red-900">
                              {formatValue(diff?.old)}
                            </Text>
                          </View>
                          <ArrowRight size={13} color="#64748B" />
                          <View className="flex-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1">
                            <Text className="text-[9px] font-bold uppercase text-emerald-700">New</Text>
                            <Text className="text-[11px] font-medium text-emerald-900">
                              {formatValue(diff?.new)}
                            </Text>
                          </View>
                        </View>
                      </View>
                    ))}
                  </View>
                </>
              ) : selectedSnapshotEntries.length > 0 ? (
                <>
                  <Text className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-600">
                    {selectedLog.metadata?.old_data ? 'Deleted Record Data' : 'Created Record Data'}
                  </Text>
                  <View className="mb-3 gap-1.5 rounded-xl border border-slate-200 bg-white p-3">
                    {selectedSnapshotEntries.map(([k, v]) => (
                      <View
                        key={k}
                        className="flex-row justify-between border-b border-slate-100 pb-1 last:border-b-0"
                      >
                        <Text className="flex-1 pr-2 text-[11px] font-semibold text-slate-500">
                          {prettifyKey(k)}
                        </Text>
                        <Text className="flex-1 text-right text-[11px] font-medium text-slate-900">
                          {formatValue(v)}
                        </Text>
                      </View>
                    ))}
                  </View>
                </>
              ) : (
                <View className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <Text className="text-xs font-semibold text-slate-600">
                    Event Metadata
                  </Text>
                  <Text className="mt-1 text-[11px] text-slate-700">
                    {JSON.stringify(selectedLog.metadata ?? {}, null, 2)}
                  </Text>
                </View>
              )}
            </>
          );
        })() : null}
      </BottomDrawer>
    </Screen>
  );
}
