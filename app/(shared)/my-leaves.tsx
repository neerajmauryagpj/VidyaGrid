import React, { useMemo, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, CalendarOff, Check, MessageSquareText } from 'lucide-react-native';
import { schoolService, staffService } from '@/services/api';
import type { HolidayItem } from '@/types/database';
import { leaveApplicationSchema } from '@/schemas';
import { useAuth } from '@/providers/AuthProvider';
import { toIsoWeekday } from '@/utils/attendanceStats';
import { formatDate, getErrorMessage, titleCaseStatus, todayIsoDate } from '@/utils/format';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  FormField,
  LoadingState,
  Screen,
  statusTone,
} from '@/components/ui';
import { BottomDrawer, ModuleTopBar } from '@/components/BottomDrawer';
import { DatePickerField } from '@/components/DateTimePickerField';
import { useAppToast } from '@/hooks/useAppToast';

type LeaveFilter = 'all' | 'pending' | 'approved' | 'rejected';

function isHolidayDate(iso: string, holidays: HolidayItem[]): boolean {
  return holidays.some((h) => h.holiday_date <= iso && (h.end_date ?? h.holiday_date) >= iso);
}

function isNonWorkingDate(iso: string, holidays: HolidayItem[]): boolean {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return toIsoWeekday(dt.getDay()) === 7 || isHolidayDate(iso, holidays);
}

function nextWorkingIso(startIso: string, holidays: HolidayItem[]): string {
  const [y, m, d] = startIso.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  for (let i = 0; i < 60; i++) {
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    if (!isNonWorkingDate(iso, holidays)) return iso;
    dt.setDate(dt.getDate() + 1);
  }
  return startIso;
}

function countLeaveDays(
  fromIso: string,
  toIso: string,
  holidays: HolidayItem[]
): { working: number; excluded: number } {
  if (!fromIso || !toIso || toIso < fromIso) return { working: 0, excluded: 0 };
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const cur = new Date(fy, (fm || 1) - 1, fd || 1);
  const end = new Date(ty, (tm || 1) - 1, td || 1);
  let working = 0;
  let excluded = 0;
  while (cur.getTime() <= end.getTime()) {
    const iso = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
    if (isNonWorkingDate(iso, holidays)) {
      excluded += 1;
    } else {
      working += 1;
    }
    cur.setDate(cur.getDate() + 1);
  }
  return { working, excluded };
}

export default function MyLeavesScreen() {
  const { profile } = useAuth();
  const schoolId = profile?.school_id ?? '';
  const qc = useQueryClient();
  const appToast = useAppToast();

  const [filter, setFilter] = useState<LeaveFilter>('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [fromDate, setFromDate] = useState(todayIsoDate());
  const [toDate, setToDate] = useState(todayIsoDate());
  const [reason, setReason] = useState('');

  const myStaffQ = useQuery({
    queryKey: ['my-staff-profile', profile?.id],
    enabled: Boolean(profile?.id),
    queryFn: () => staffService.getMyStaffProfile(profile!.id),
  });

  const leaveTypesQ = useQuery({
    queryKey: ['leave-types'],
    queryFn: () => staffService.getLeaveTypes(),
  });

  const leavesQ = useQuery({
    queryKey: ['leaves'],
    enabled: Boolean(myStaffQ.data?.id),
    queryFn: () => staffService.getLeaves(),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const holidaysQ = useQuery({
    queryKey: ['holidays'],
    queryFn: () => schoolService.getHolidays(),
  });

  const holidays = holidaysQ.data ?? [];
  const myStaff = myStaffQ.data;
  const leaveTypes = leaveTypesQ.data ?? [];

  // Strictly show only the logged-in teacher's own applications
  const myLeaves = useMemo(
    () => (leavesQ.data ?? []).filter((l) => !myStaff?.id || l.staff_id === myStaff.id),
    [leavesQ.data, myStaff?.id]
  );

  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    for (const l of myLeaves) {
      if (l.status === 'pending') pending += 1;
      else if (l.status === 'approved') approved += 1;
      else if (l.status === 'rejected') rejected += 1;
    }
    return { total: myLeaves.length, pending, approved, rejected };
  }, [myLeaves]);

  const filteredLeaves = useMemo(
    () => (filter === 'all' ? myLeaves : myLeaves.filter((l) => l.status === filter)),
    [myLeaves, filter]
  );

  const leaveRangeStats = useMemo(
    () => countLeaveDays(fromDate, toDate, holidays),
    [fromDate, toDate, holidays]
  );
  const dayCount = leaveRangeStats.working;

  const openApplyDrawer = () => {
    setFormErr(null);
    const defaultWorking = nextWorkingIso(todayIsoDate(), holidays);
    setFromDate(defaultWorking);
    setToDate(defaultWorking);
    setReason('');
    setLeaveTypeId(leaveTypes[0]?.id ?? '');
    setDrawerOpen(true);
  };

  const applyMut = useMutation({
    mutationFn: async () => {
      if (!myStaff?.id) {
        throw new Error('Staff profile is not linked to your account.');
      }
      const targetSchoolId = myStaff.school_id || schoolId;
      if (!targetSchoolId) {
        throw new Error('School context missing. Please sign in again.');
      }
      const parsed = leaveApplicationSchema.safeParse({
        leave_type_id: leaveTypeId,
        from_date: fromDate,
        to_date: toDate,
        reason,
      });
      if (!parsed.success) {
        throw new Error(parsed.error.issues[0]?.message ?? 'Please check all leave fields.');
      }
      if (countLeaveDays(parsed.data.from_date, parsed.data.to_date, holidays).working === 0) {
        throw new Error('Selected date range has no working days (only holidays or Sundays).');
      }
      return staffService.createLeave({
        school_id: targetSchoolId,
        staff_id: myStaff.id,
        leave_type_id: parsed.data.leave_type_id,
        from_date: parsed.data.from_date,
        to_date: parsed.data.to_date,
        reason: parsed.data.reason,
      });
    },
    onSuccess: async () => {
      setDrawerOpen(false);
      await qc.invalidateQueries({ queryKey: ['leaves'] });
      await qc.invalidateQueries({ queryKey: ['staff-approved-leaves'] });
      appToast.success('Leave application submitted for approval.');
    },
    onError: (e) => setFormErr(getErrorMessage(e)),
  });

  if (myStaffQ.isLoading) {
    return (
      <Screen edges={['bottom', 'left', 'right']}>
        <LoadingState message="Loading your staff profile..." />
      </Screen>
    );
  }

  if (myStaffQ.error) {
    return (
      <Screen edges={['bottom', 'left', 'right']}>
        <ErrorState
          message={getErrorMessage(myStaffQ.error)}
          onRetry={() => void myStaffQ.refetch()}
        />
      </Screen>
    );
  }

  if (!myStaff) {
    return (
      <Screen edges={['bottom', 'left', 'right']}>
        <EmptyState
          title="Staff profile not linked"
          description="Ask your administrator to link your login account to your Staff profile in Admin → Users to apply for leave."
        />
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom', 'left', 'right']}>
      <ModuleTopBar
        title="Leave Requests"
        subtitle={`${myStaff.name} · ${myStaff.employee_code}`}
        actionLabel="Apply Leave"
        onAction={openApplyDrawer}
      />

      {/* Summary Pills */}
      <View className="mb-3 flex-row gap-2">
        <View className="flex-1 items-center rounded-xl border border-indigo-100 bg-[#EFF4FF] py-2.5">
          <Text className="text-lg font-extrabold text-[#002776]">{counts.total}</Text>
          <Text className="text-[10px] font-bold uppercase text-[#002776]">Total</Text>
        </View>
        <View className="flex-1 items-center rounded-xl border border-amber-200 bg-amber-50 py-2.5">
          <Text className="text-lg font-extrabold text-amber-700">{counts.pending}</Text>
          <Text className="text-[10px] font-bold uppercase text-amber-800">Pending</Text>
        </View>
        <View className="flex-1 items-center rounded-xl border border-emerald-200 bg-emerald-50 py-2.5">
          <Text className="text-lg font-extrabold text-emerald-700">{counts.approved}</Text>
          <Text className="text-[10px] font-bold uppercase text-emerald-800">Approved</Text>
        </View>
        <View className="flex-1 items-center rounded-xl border border-red-200 bg-red-50 py-2.5">
          <Text className="text-lg font-extrabold text-red-600">{counts.rejected}</Text>
          <Text className="text-[10px] font-bold uppercase text-red-700">Rejected</Text>
        </View>
      </View>

      {/* Filter Chips */}
      <View className="mb-3 flex-row flex-wrap gap-1.5">
        {(['all', 'pending', 'approved', 'rejected'] as LeaveFilter[]).map((f) => {
          const active = filter === f;
          return (
            <TouchableOpacity
              key={f}
              onPress={() => setFilter(f)}
              className={`rounded-full border px-3 py-1 ${
                active ? 'border-indigo-700 bg-indigo-700' : 'border-slate-300 bg-white'
              }`}
            >
              <Text
                className={`text-xs font-semibold capitalize ${
                  active ? 'text-white' : 'text-slate-700'
                }`}
              >
                {f}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {leavesQ.isLoading ? (
        <LoadingState message="Loading leave history..." />
      ) : leavesQ.error ? (
        <ErrorState
          message={getErrorMessage(leavesQ.error)}
          onRetry={() => void leavesQ.refetch()}
        />
      ) : filteredLeaves.length === 0 ? (
        <EmptyState
          title={filter === 'all' ? 'No leave applications yet' : `No ${filter} leaves`}
          description={
            filter === 'all'
              ? 'Tap Apply Leave above to submit a leave request to your principal or admin.'
              : 'Try switching the status filter above.'
          }
        />
      ) : (
        filteredLeaves.map((lv) => {
          const days = countLeaveDays(lv.from_date, lv.to_date, holidays).working;
          return (
            <Card key={lv.id} className="mb-2.5 p-3.5">
              <View className="flex-row items-start justify-between gap-2">
                <View className="flex-1 flex-row items-center gap-2">
                  <View className="h-9 w-9 items-center justify-center rounded-xl bg-amber-50">
                    <CalendarOff size={17} color="#B45309" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-sm font-bold text-slate-900" numberOfLines={1}>
                      {lv.leave_types?.name ?? 'Leave'}
                    </Text>
                    <View className="mt-0.5 flex-row items-center">
                      <CalendarDays size={11} color="#64748B" />
                      <Text className="ml-1 text-[11px] font-medium text-slate-500">
                        {formatDate(lv.from_date)}
                        {lv.to_date !== lv.from_date ? ` – ${formatDate(lv.to_date)}` : ''}
                        {days > 0 ? ` · ${days} day${days === 1 ? '' : 's'}` : ''}
                      </Text>
                    </View>
                  </View>
                </View>
                <Badge label={titleCaseStatus(lv.status)} tone={statusTone(lv.status)} />
              </View>

              <Text className="mt-2.5 text-xs text-slate-700">{lv.reason}</Text>

              {lv.review_notes ? (
                <View className="mt-2.5 flex-row items-start gap-2 rounded-lg bg-slate-50 px-2.5 py-2">
                  <MessageSquareText size={13} color="#64748B" style={{ marginTop: 1 }} />
                  <View className="flex-1">
                    <Text className="text-[10px] font-bold uppercase text-slate-500">
                      Reviewer Note
                    </Text>
                    <Text className="mt-0.5 text-[11px] text-slate-700">{lv.review_notes}</Text>
                  </View>
                </View>
              ) : null}
            </Card>
          );
        })
      )}

      {/* Apply Leave Bottom Drawer */}
      <BottomDrawer
        visible={drawerOpen}
        title="Apply for Leave"
        subtitle="Request approval from Principal / Admin"
        error={formErr}
        onClose={() => setDrawerOpen(false)}
        footer={
          <Button
            label={dayCount > 0 ? `Submit Request (${dayCount}d)` : 'Submit Request'}
            loading={applyMut.isPending}
            onPress={() => applyMut.mutate()}
            disabled={leaveTypes.length === 0 || dayCount === 0}
          />
        }
      >
        <Text className="mb-1.5 text-xs font-semibold text-slate-600">Leave Type *</Text>
        {leaveTypesQ.isLoading ? (
          <LoadingState message="Loading leave types..." />
        ) : leaveTypes.length === 0 ? (
          <View className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
            <Text className="text-xs font-semibold text-amber-800">
              No leave types are configured yet. Ask your administrator to add leave types first.
            </Text>
          </View>
        ) : (
          <View className="mb-3 flex-row flex-wrap gap-2">
            {leaveTypes.map((lt) => {
              const active = leaveTypeId === lt.id;
              return (
                <TouchableOpacity
                  key={lt.id}
                  onPress={() => setLeaveTypeId(lt.id)}
                  className={`flex-row items-center rounded-xl border px-3 py-2 ${
                    active ? 'border-indigo-700 bg-indigo-700' : 'border-slate-200 bg-white'
                  }`}
                >
                  {active ? <Check size={12} color="#FFFFFF" style={{ marginRight: 4 }} /> : null}
                  <Text
                    className={`text-xs font-semibold ${active ? 'text-white' : 'text-slate-700'}`}
                  >
                    {lt.name}
                    {lt.is_paid ? '' : ' (Unpaid)'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        <View className="flex-row gap-2">
          <View className="flex-1">
            <DatePickerField
              label="From Date *"
              value={fromDate}
              disableNonWorkingDays
              onChange={(d) => {
                setFromDate(d);
                if (toDate < d) setToDate(d);
              }}
            />
          </View>
          <View className="flex-1">
            <DatePickerField
              label="To Date *"
              value={toDate}
              disableNonWorkingDays
              onChange={setToDate}
            />
          </View>
        </View>

        <View className="mb-3 flex-row flex-wrap items-center gap-2">
          <View className="self-start rounded-full border border-indigo-100 bg-[#EFF4FF] px-3 py-1">
            <Text className="text-[11px] font-bold text-[#002776]">
              Working Days: {dayCount} day{dayCount === 1 ? '' : 's'}
            </Text>
          </View>
          {leaveRangeStats.excluded > 0 ? (
            <View className="self-start rounded-full border border-purple-200 bg-purple-50 px-2.5 py-1">
              <Text className="text-[10.5px] font-semibold text-purple-700">
                {leaveRangeStats.excluded} off/holiday excluded
              </Text>
            </View>
          ) : null}
        </View>

        <FormField
          label="Reason *"
          value={reason}
          onChangeText={setReason}
          placeholder="Describe the reason for your leave request..."
          multiline
          numberOfLines={3}
        />
      </BottomDrawer>
    </Screen>
  );
}
