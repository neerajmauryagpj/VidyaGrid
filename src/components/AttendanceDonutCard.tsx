import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { CalendarDays, ChevronRight } from 'lucide-react-native';
import { Card } from '@/components/ui';
import { calculateAttendancePercentage } from '@/utils/attendanceStats';

interface AttendanceDonutCardProps {
  present: number;
  absent: number;
  leave: number;
  late?: number;
  halfDay?: number;
  /** Used for accurate percentage/ring math when provided (not shown as a row by default). */
  workingDays?: number;
  /** Show the Working Days footer row (disabled by default for student-facing cards). */
  showWorkingDays?: boolean;
  /** Optional header title (e.g., "This Month Attendance"). */
  title?: string;
  /** Optional month pill label (e.g., "Jan 2027"). */
  monthLabel?: string;
  /** Optional override percentage; computed against workingDays if provided. */
  percentage?: number;
  /** Subtitle under the percentage inside the donut (defaults to "Attendance"). */
  centerLabel?: string;
  /** Optional tap handler (e.g., open full attendance calendar). */
  onPress?: () => void;
  size?: number;
  strokeWidth?: number;
  className?: string;
}

const COLOR_PRESENT = '#16A34A';
const COLOR_ABSENT = '#EF4444';
const COLOR_LEAVE = '#F59E0B';
const COLOR_TRACK = '#E2E8F0';

/**
 * Enhanced donut chart card showing monthly Attendance % and Present / Absent / Leave breakdown.
 */
export function AttendanceDonutCard({
  present,
  absent,
  leave,
  late = 0,
  halfDay = 0,
  workingDays,
  showWorkingDays = false,
  title,
  monthLabel,
  percentage,
  centerLabel = 'Attendance',
  onPress,
  size = 108,
  strokeWidth = 12,
  className = 'mb-3',
}: AttendanceDonutCardProps) {
  const effectivePresent = present + late;
  const markedTotal = effectivePresent + absent + leave + halfDay;
  const denominator =
    workingDays && workingDays > 0 ? Math.max(workingDays, markedTotal) : markedTotal;

  const pct =
    percentage !== undefined
      ? Math.round(percentage)
      : calculateAttendancePercentage({ present, absent, leave, late, halfDay, workingDays });

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;

  const presentRatio = denominator > 0 ? (effectivePresent + halfDay) / denominator : 0;
  const absentRatio = denominator > 0 ? absent / denominator : 0;
  const leaveRatio = denominator > 0 ? leave / denominator : 0;

  const segments = [
    { key: 'present', color: COLOR_PRESENT, ratio: presentRatio },
    { key: 'absent', color: COLOR_ABSENT, ratio: absentRatio },
    { key: 'leave', color: COLOR_LEAVE, ratio: leaveRatio },
  ].filter((s) => s.ratio > 0);

  const totalRatio = presentRatio + absentRatio + leaveRatio;
  const gapPx = segments.length > 1 || (totalRatio > 0 && totalRatio < 0.999) ? 2 : 0;
  let offsetRatio = 0;

  const rows = [
    {
      label: 'Present',
      count: present + late + halfDay,
      color: COLOR_PRESENT,
      bg: '#F0FDF4',
      border: '#DCFCE7',
    },
    {
      label: 'Absent',
      count: absent,
      color: COLOR_ABSENT,
      bg: '#FEF2F2',
      border: '#FEE2E2',
    },
    {
      label: 'Leave',
      count: leave,
      color: COLOR_LEAVE,
      bg: '#FFFBEB',
      border: '#FEF3C7',
    },
  ];

  const cardBody = (
    <Card className={`p-4 ${className}`}>
      {title || monthLabel || onPress ? (
        <View className="mb-3 flex-row items-center justify-between border-b border-slate-100 pb-2.5">
          <View className="flex-row items-center gap-2">
            <View className="h-7 w-7 items-center justify-center rounded-lg bg-indigo-50">
              <CalendarDays size={14} color="#002776" />
            </View>
            <Text className="text-[13.5px] font-extrabold tracking-tight text-slate-900">
              {title ?? 'This Month Attendance'}
            </Text>
          </View>

          <View className="flex-row items-center gap-1.5">
            {monthLabel ? (
              <View className="rounded-full bg-indigo-50 px-2.5 py-0.5">
                <Text className="text-[10.5px] font-bold text-indigo-700">{monthLabel}</Text>
              </View>
            ) : null}
            {onPress ? <ChevronRight size={16} color="#64748B" /> : null}
          </View>
        </View>
      ) : null}

      <View className="flex-row items-center">
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
          <Svg width={size} height={size}>
            <G rotation="-90" origin={`${center}, ${center}`}>
              <Circle
                cx={center}
                cy={center}
                r={radius}
                stroke={COLOR_TRACK}
                strokeWidth={strokeWidth}
                fill="none"
              />
              {segments.map((seg) => {
                const rawLen = seg.ratio * circumference;
                const segLen = Math.max(0, rawLen - gapPx);
                const dashOffset = -(offsetRatio * circumference);
                offsetRatio += seg.ratio;
                return (
                  <Circle
                    key={seg.key}
                    cx={center}
                    cy={center}
                    r={radius}
                    stroke={seg.color}
                    strokeWidth={strokeWidth}
                    strokeDasharray={`${segLen} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    strokeLinecap="butt"
                    fill="none"
                  />
                );
              })}
            </G>
          </Svg>

          <View
            style={{
              position: 'absolute',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text className="text-[22px] font-extrabold tracking-tight text-slate-900">{pct}%</Text>
            <Text className="text-[10px] font-semibold text-slate-500">{centerLabel}</Text>
          </View>
        </View>

        <View className="ml-4 flex-1 gap-1">
          {rows.map((r) => (
            <View
              key={r.label}
              className="flex-row items-center justify-between rounded-lg px-2.5 py-1.5"
              style={{
                backgroundColor: r.bg,
                borderWidth: 1,
                borderColor: r.border,
              }}
            >
              <View className="flex-row items-center">
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 5,
                    backgroundColor: r.color,
                    marginRight: 8,
                  }}
                />
                <Text className="text-[12.5px] font-bold text-slate-700">{r.label}</Text>
              </View>
              <Text className="text-[14px] font-extrabold" style={{ color: r.color }}>
                {r.count}
              </Text>
            </View>
          ))}

          {showWorkingDays && workingDays !== undefined && workingDays > 0 ? (
            <View className="mt-0.5 flex-row items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5">
              <Text className="text-[10.5px] font-semibold text-slate-500">Working Days</Text>
              <Text className="text-[11.5px] font-extrabold text-indigo-700">{workingDays}</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Card>
  );

  if (onPress) {
    return (
      <TouchableOpacity activeOpacity={0.86} onPress={onPress}>
        {cardBody}
      </TouchableOpacity>
    );
  }

  return cardBody;
}
