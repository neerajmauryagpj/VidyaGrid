import React, { useMemo, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import DateTimePicker, { type DateTimePickerEvent } from '@react-native-community/datetimepicker';
import { useQuery } from '@tanstack/react-query';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react-native';
import { schoolService } from '@/services/api';
import { toIsoWeekday } from '@/utils/attendanceStats';
import { formatDate, formatTime, todayIsoDate } from '@/utils/format';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function parseIsoDate(value: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value?.trim() ?? '');
  if (!m) return new Date();
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  return Number.isNaN(d.getTime()) ? new Date() : d;
}

function toDayStartMs(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function parseTimeString(value: string): Date {
  const now = new Date();
  const m = /^(\d{1,2}):(\d{2})/.exec(value?.trim() ?? '');
  if (!m) return now;
  now.setHours(Number(m[1]), Number(m[2]), 0, 0);
  return now;
}

function toTimeString(d: Date): string {
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export interface DatePickerFieldProps {
  label: string;
  value: string; // YYYY-MM-DD
  onChange: (isoDate: string) => void;
  placeholder?: string;
  error?: string;
  minimumDate?: Date;
  maximumDate?: Date;
  disabled?: boolean;
  /** Show school holidays (HOL) & Sundays (OFF) inside the calendar modal. Defaults to true. */
  showHolidayMarkers?: boolean;
  /** Disable tapping school holidays (HOL) and Sundays (OFF). Defaults to false. */
  disableNonWorkingDays?: boolean;
}

export function DatePickerField({
  label,
  value,
  onChange,
  placeholder = 'Select date',
  error,
  minimumDate,
  maximumDate,
  disabled = false,
  showHolidayMarkers = true,
  disableNonWorkingDays = false,
}: DatePickerFieldProps) {
  const todayIso = todayIsoDate();
  const todayObj = useMemo(() => parseIsoDate(todayIso), [todayIso]);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() => parseIsoDate(value).getFullYear());
  const [viewMonth, setViewMonth] = useState(() => parseIsoDate(value).getMonth() + 1); // 1..12
  const [showYearMonthPicker, setShowYearMonthPicker] = useState(false);

  const holidaysQ = useQuery({
    queryKey: ['holidays'],
    queryFn: () => schoolService.getHolidays(),
    enabled: showHolidayMarkers && (open || Boolean(value)),
    staleTime: 5 * 60_000,
  });

  const findHoliday = useMemo(() => {
    const list = holidaysQ.data ?? [];
    return (iso: string) =>
      list.find((h) => h.holiday_date <= iso && (h.end_date ?? h.holiday_date) >= iso) ?? null;
  }, [holidaysQ.data]);

  const minMs = minimumDate ? toDayStartMs(minimumDate) : null;
  const maxMs = maximumDate ? toDayStartMs(maximumDate) : null;

  const isIsoOutOfRange = (iso: string): boolean => {
    const ms = toDayStartMs(parseIsoDate(iso));
    if (minMs !== null && ms < minMs) return true;
    if (maxMs !== null && ms > maxMs) return true;
    return false;
  };

  const openPicker = () => {
    if (disabled) return;
    const base = parseIsoDate(value);
    setViewYear(base.getFullYear());
    setViewMonth(base.getMonth() + 1);
    setShowYearMonthPicker(false);
    setOpen(true);
  };

  const stepMonth = (delta: number) => {
    let m = viewMonth + delta;
    let y = viewYear;
    if (m < 1) {
      m = 12;
      y -= 1;
    } else if (m > 12) {
      m = 1;
      y += 1;
    }
    setViewMonth(m);
    setViewYear(y);
  };

  const cells = useMemo(() => {
    const firstDow = (new Date(viewYear, viewMonth - 1, 1).getDay() + 6) % 7; // 0=Mon..6=Sun
    const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
    const list: Array<{
      key: string;
      day: number | null;
      iso: string | null;
      isSunday: boolean;
    }> = [];
    for (let i = 0; i < firstDow; i++) {
      list.push({ key: `pad-s-${i}`, day: null, iso: null, isSunday: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${viewYear}-${String(viewMonth).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dow = (firstDow + d - 1) % 7;
      list.push({ key: iso, day: d, iso, isSunday: dow === 6 });
    }
    while (list.length % 7 !== 0) {
      list.push({ key: `pad-e-${list.length}`, day: null, iso: null, isSunday: false });
    }
    return list;
  }, [viewYear, viewMonth]);

  // Holidays falling in the currently viewed month (for quick notice list)
  const monthHolidays = useMemo(() => {
    if (!showHolidayMarkers) return [];
    const prefix = `${viewYear}-${String(viewMonth).padStart(2, '0')}-`;
    const list = holidaysQ.data ?? [];
    const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
    const monthStart = `${prefix}01`;
    const monthEnd = `${prefix}${String(daysInMonth).padStart(2, '0')}`;
    return list.filter(
      (h) => (h.end_date ?? h.holiday_date) >= monthStart && h.holiday_date <= monthEnd
    );
  }, [holidaysQ.data, viewYear, viewMonth, showHolidayMarkers]);

  const valueHoliday = showHolidayMarkers && value ? findHoliday(value) : null;
  const valueIsSunday = useMemo(() => {
    if (!showHolidayMarkers || !value) return false;
    return toIsoWeekday(parseIsoDate(value).getDay()) === 7;
  }, [showHolidayMarkers, value]);

  const yearChoices = useMemo(() => {
    const currentY = todayObj.getFullYear();
    const startY = minimumDate ? minimumDate.getFullYear() : currentY - 80;
    const endY = maximumDate ? maximumDate.getFullYear() : currentY + 5;
    const arr: number[] = [];
    for (let y = endY; y >= startY; y--) arr.push(y);
    return arr;
  }, [minimumDate, maximumDate, todayObj]);

  const canPickToday =
    !isIsoOutOfRange(todayIso) &&
    !(
      disableNonWorkingDays &&
      (Boolean(findHoliday(todayIso)) || toIsoWeekday(todayObj.getDay()) === 7)
    );

  return (
    <View className="mb-3">
      <Text className="mb-1 text-xs font-semibold text-slate-600">{label}</Text>
      <TouchableOpacity
        onPress={openPicker}
        disabled={disabled}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel={label}
        className={`min-h-[40px] flex-row items-center justify-between rounded-xl border bg-white px-3 py-1.5 ${
          error ? 'border-red-500' : 'border-slate-300'
        } ${disabled ? 'opacity-60' : ''}`}
      >
        <View className="flex-1 flex-row items-center pr-2">
          <Text className={`text-xs ${value ? 'text-slate-900' : 'text-slate-400'}`}>
            {value ? formatDate(value) : placeholder}
          </Text>
          {valueHoliday ? (
            <View className="ml-2 rounded-full border border-purple-200 bg-purple-50 px-1.5 py-0.5">
              <Text className="text-[9px] font-extrabold text-purple-700">HOL</Text>
            </View>
          ) : valueIsSunday ? (
            <View className="ml-2 rounded-full border border-slate-300 bg-slate-100 px-1.5 py-0.5">
              <Text className="text-[9px] font-extrabold text-slate-600">OFF</Text>
            </View>
          ) : null}
        </View>
        <Calendar size={15} color="#002776" />
      </TouchableOpacity>
      {error ? <Text className="mt-1 text-[11px] text-red-600">{error}</Text> : null}

      <Modal
        visible={open}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={() => setOpen(false)}
      >
        <Pressable
          style={{
            flex: 1,
            backgroundColor: 'rgba(15, 23, 42, 0.48)',
            justifyContent: 'center',
            paddingHorizontal: 16,
          }}
          onPress={() => setOpen(false)}
        >
          <Pressable
            onPress={() => {}}
            className="overflow-hidden rounded-3xl border border-slate-200 bg-white"
            style={{
              maxHeight: '86%',
              shadowColor: '#002776',
              shadowOpacity: 0.16,
              shadowRadius: 18,
              shadowOffset: { width: 0, height: 8 },
              elevation: 8,
            }}
          >
            {/* Header */}
            <View className="flex-row items-center justify-between border-b border-slate-100 bg-[#F4F9FF] px-4 py-3">
              <View className="flex-1 pr-2">
                <Text className="text-[11px] font-bold uppercase tracking-wide text-[#002776]">
                  {label}
                </Text>
                <Text className="mt-0.5 text-sm font-extrabold text-slate-900">
                  {value ? formatDate(value) : 'Choose a date'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setOpen(false)}
                hitSlop={8}
                className="h-8 w-8 items-center justify-center rounded-full bg-white border border-slate-200"
              >
                <X size={16} color="#475569" />
              </TouchableOpacity>
            </View>

            <View className="p-3.5">
              {/* Month / Year Switcher */}
              <View className="mb-3 flex-row items-center justify-between">
                <TouchableOpacity
                  onPress={() => stepMonth(-1)}
                  className="h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50"
                >
                  <ChevronLeft size={17} color="#334155" />
                </TouchableOpacity>

                <TouchableOpacity
                  activeOpacity={0.75}
                  onPress={() => setShowYearMonthPicker((v) => !v)}
                  className="flex-row items-center rounded-xl border border-indigo-100 bg-[#EFF4FF] px-3 py-1.5"
                >
                  <Text className="text-sm font-extrabold text-[#002776]">
                    {MONTH_NAMES[viewMonth - 1]} {viewYear}
                  </Text>
                  <ChevronDown size={15} color="#002776" style={{ marginLeft: 4 }} />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => stepMonth(1)}
                  className="h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50"
                >
                  <ChevronRight size={17} color="#334155" />
                </TouchableOpacity>
              </View>

              {showYearMonthPicker ? (
                <View className="mb-2">
                  <Text className="mb-1.5 text-[11px] font-bold uppercase text-slate-500">
                    Month
                  </Text>
                  <View className="mb-3 flex-row flex-wrap gap-1.5">
                    {MONTH_SHORT.map((mn, idx) => {
                      const active = viewMonth === idx + 1;
                      return (
                        <TouchableOpacity
                          key={mn}
                          onPress={() => setViewMonth(idx + 1)}
                          style={{ width: '23%' }}
                          className={`items-center rounded-lg border py-1.5 ${
                            active ? 'border-[#002776] bg-[#002776]' : 'border-slate-200 bg-white'
                          }`}
                        >
                          <Text
                            className={`text-xs font-bold ${
                              active ? 'text-white' : 'text-slate-700'
                            }`}
                          >
                            {mn}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text className="mb-1.5 text-[11px] font-bold uppercase text-slate-500">
                    Year
                  </Text>
                  <ScrollView
                    style={{ maxHeight: 160 }}
                    contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}
                    showsVerticalScrollIndicator={false}
                  >
                    {yearChoices.map((yr) => {
                      const active = viewYear === yr;
                      return (
                        <TouchableOpacity
                          key={yr}
                          onPress={() => {
                            setViewYear(yr);
                            setShowYearMonthPicker(false);
                          }}
                          style={{ width: '23%' }}
                          className={`items-center rounded-lg border py-1.5 ${
                            active ? 'border-[#002776] bg-[#002776]' : 'border-slate-200 bg-white'
                          }`}
                        >
                          <Text
                            className={`text-xs font-bold ${
                              active ? 'text-white' : 'text-slate-700'
                            }`}
                          >
                            {yr}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              ) : (
                <>
                  {/* Weekday Headers (Monday-first) */}
                  <View className="mb-1.5 flex-row">
                    {WEEKDAY_HEADERS.map((wd, idx) => (
                      <View key={wd} style={{ flex: 1, alignItems: 'center' }}>
                        <Text
                          className={`text-[10px] font-extrabold uppercase ${
                            idx === 6 ? 'text-red-500' : 'text-slate-500'
                          }`}
                        >
                          {wd}
                        </Text>
                      </View>
                    ))}
                  </View>

                  {/* Calendar Grid */}
                  <View className="rounded-2xl border border-slate-200 bg-slate-50/40 p-1">
                    {Array.from({ length: cells.length / 7 }).map((_, rowIdx) => (
                      <View key={`row-${rowIdx}`} className="flex-row">
                        {cells.slice(rowIdx * 7, rowIdx * 7 + 7).map((cell) => {
                          if (cell.day === null || !cell.iso) {
                            return <View key={cell.key} style={{ flex: 1, margin: 2, height: 42 }} />;
                          }
                          const isSelected = cell.iso === value;
                          const isToday = cell.iso === todayIso;
                          const holiday = showHolidayMarkers ? findHoliday(cell.iso) : null;
                          const isNonWorking =
                            disableNonWorkingDays && (Boolean(holiday) || cell.isSunday);
                          const cellDisabled = isIsoOutOfRange(cell.iso) || isNonWorking;

                          const bg = isSelected
                            ? '#002776'
                            : holiday
                            ? '#F5F3FF'
                            : cell.isSunday && showHolidayMarkers
                            ? '#F1F5F9'
                            : '#FFFFFF';
                          const borderColor = isSelected
                            ? '#002776'
                            : holiday
                            ? '#C4B5FD'
                            : isToday
                            ? '#3F78E8'
                            : '#E2E8F0';
                          const dayColor = isSelected
                            ? '#FFFFFF'
                            : holiday
                            ? '#6D28D9'
                            : cell.isSunday && showHolidayMarkers
                            ? '#94A3B8'
                            : '#1E293B';

                          return (
                            <TouchableOpacity
                              key={cell.key}
                              activeOpacity={0.75}
                              disabled={cellDisabled}
                              onPress={() => {
                                onChange(cell.iso!);
                                setOpen(false);
                              }}
                              style={{
                                flex: 1,
                                margin: 2,
                                height: 42,
                                borderRadius: 10,
                                borderWidth: isToday && !isSelected ? 1.5 : 1,
                                borderColor,
                                backgroundColor: bg,
                                alignItems: 'center',
                                justifyContent: 'center',
                                opacity: isIsoOutOfRange(cell.iso) ? 0.32 : isNonWorking ? 0.55 : 1,
                              }}
                            >
                              <Text style={{ fontSize: 12, fontWeight: '800', color: dayColor }}>
                                {cell.day}
                              </Text>
                              {holiday ? (
                                <Text
                                  style={{
                                    fontSize: 7,
                                    fontWeight: '800',
                                    color: isSelected ? '#DDD6FE' : '#6D28D9',
                                    marginTop: 1,
                                  }}
                                >
                                  HOL
                                </Text>
                              ) : cell.isSunday && showHolidayMarkers ? (
                                <Text
                                  style={{
                                    fontSize: 7,
                                    fontWeight: '700',
                                    color: isSelected ? '#CBD5E1' : '#94A3B8',
                                    marginTop: 1,
                                  }}
                                >
                                  OFF
                                </Text>
                              ) : null}
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    ))}
                  </View>

                  {/* Holidays list in viewed month */}
                  {monthHolidays.length > 0 ? (
                    <ScrollView
                      style={{ maxHeight: 72 }}
                      className="mt-2.5 rounded-xl border border-purple-200 bg-purple-50/70 px-2.5 py-1.5"
                      showsVerticalScrollIndicator={false}
                    >
                      {monthHolidays.map((h) => (
                        <Text
                          key={h.id}
                          className="py-0.5 text-[10.5px] font-semibold text-purple-800"
                          numberOfLines={1}
                        >
                          • {formatDate(h.holiday_date)}
                          {h.end_date && h.end_date !== h.holiday_date
                            ? ` – ${formatDate(h.end_date)}`
                            : ''}
                          {': '}
                          {h.title}
                        </Text>
                      ))}
                    </ScrollView>
                  ) : null}

                  {/* Legend & Quick Today */}
                  <View className="mt-3 flex-row items-center justify-between">
                    {showHolidayMarkers ? (
                      <View className="flex-row items-center gap-3">
                        <View className="flex-row items-center">
                          <View
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: 3,
                              backgroundColor: '#F5F3FF',
                              borderWidth: 1,
                              borderColor: '#C4B5FD',
                            }}
                          />
                          <Text className="ml-1 text-[10px] font-semibold text-purple-700">
                            HOL: Holiday
                          </Text>
                        </View>
                        <View className="flex-row items-center">
                          <View
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: 3,
                              backgroundColor: '#F1F5F9',
                              borderWidth: 1,
                              borderColor: '#CBD5E1',
                            }}
                          />
                          <Text className="ml-1 text-[10px] font-semibold text-slate-500">
                            OFF: Sun
                          </Text>
                        </View>
                      </View>
                    ) : (
                      <View />
                    )}

                    <View className="flex-row items-center gap-2">
                      {canPickToday ? (
                        <TouchableOpacity
                          onPress={() => {
                            onChange(todayIso);
                            setOpen(false);
                          }}
                          className="rounded-lg border border-indigo-200 bg-[#EFF4FF] px-2.5 py-1"
                        >
                          <Text className="text-[11px] font-bold text-[#002776]">Today</Text>
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity
                        onPress={() => setOpen(false)}
                        className="rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1"
                      >
                        <Text className="text-[11px] font-bold text-slate-600">Close</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </>
              )}
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

export interface TimePickerFieldProps {
  label: string;
  value: string; // HH:MM (24-hour)
  onChange: (hhmm: string) => void;
  placeholder?: string;
  error?: string;
  disabled?: boolean;
}

export function TimePickerField({
  label,
  value,
  onChange,
  placeholder = 'Select time',
  error,
  disabled = false,
}: TimePickerFieldProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(() => parseTimeString(value));

  const openPicker = () => {
    if (disabled) return;
    setDraft(parseTimeString(value));
    setOpen(true);
  };

  const handleChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (Platform.OS === 'android') {
      setOpen(false);
      if (event.type === 'set' && selected) {
        onChange(toTimeString(selected));
      }
      return;
    }
    if (selected) setDraft(selected);
  };

  return (
    <View className="mb-3">
      <Text className="mb-1 text-xs font-semibold text-slate-600">{label}</Text>
      <TouchableOpacity
        onPress={openPicker}
        disabled={disabled}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityLabel={label}
        className={`min-h-[40px] flex-row items-center justify-between rounded-xl border bg-white px-3 py-1.5 ${
          error ? 'border-red-500' : 'border-slate-300'
        } ${disabled ? 'opacity-60' : ''}`}
      >
        <Text className={`text-xs ${value ? 'text-slate-900' : 'text-slate-400'}`}>
          {value ? formatTime(value) : placeholder}
        </Text>
        <Clock size={15} color="#0D9488" />
      </TouchableOpacity>
      {error ? <Text className="mt-1 text-[11px] text-red-600">{error}</Text> : null}

      {open && Platform.OS === 'android' ? (
        <DateTimePicker
          value={draft}
          mode="time"
          display="default"
          onChange={handleChange}
        />
      ) : null}

      {open && Platform.OS === 'ios' ? (
        <Modal visible transparent animationType="slide" onRequestClose={() => setOpen(false)}>
          <Pressable
            className="flex-1 justify-end bg-slate-900/40"
            onPress={() => setOpen(false)}
          >
            <Pressable className="rounded-t-3xl bg-white p-4" onPress={() => {}}>
              <View className="mb-2 flex-row items-center justify-between border-b border-slate-100 pb-3">
                <TouchableOpacity onPress={() => setOpen(false)}>
                  <Text className="text-sm font-semibold text-slate-500">Cancel</Text>
                </TouchableOpacity>
                <Text className="text-sm font-bold text-slate-900">{label}</Text>
                <TouchableOpacity
                  onPress={() => {
                    onChange(toTimeString(draft));
                    setOpen(false);
                  }}
                >
                  <Text className="text-sm font-bold text-indigo-700">Done</Text>
                </TouchableOpacity>
              </View>
              <DateTimePicker
                value={draft}
                mode="time"
                display="spinner"
                onChange={handleChange}
              />
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
    </View>
  );
}
