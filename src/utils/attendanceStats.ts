export const DEFAULT_WORKING_DAYS = [1, 2, 3, 4, 5, 6]; // Monday to Saturday (1=Mon..7=Sun)

export interface HolidayDateLike {
  holiday_date: string;
  title?: string;
}

export interface MonthWorkingDayStats {
  totalWorkingDays: number;
  holidayCount: number;
  holidayMap: Map<string, string>;
  workingDaysSet: Set<number>;
}

/**
 * Converts JS Date.getDay() (0=Sun..6=Sat) to ISO weekday (1=Mon..7=Sun).
 */
export function toIsoWeekday(jsDay: number): number {
  return jsDay === 0 ? 7 : jsDay;
}

/**
 * Computes total working days in a given calendar month (1-indexed month),
 * excluding configured non-working weekdays and school holidays.
 */
export function getMonthWorkingDays(params: {
  year: number;
  month: number; // 1..12
  workingDays?: number[] | null;
  holidays?: HolidayDateLike[] | null;
}): MonthWorkingDayStats {
  const { year, month, holidays } = params;
  const validDays = (params.workingDays ?? []).filter((d) => d >= 1 && d <= 7);
  const workingDaysSet = new Set<number>(
    validDays.length > 0 ? validDays : DEFAULT_WORKING_DAYS
  );

  const monthPrefix = `${year}-${String(month).padStart(2, '0')}-`;
  const holidayMap = new Map<string, string>();
  for (const h of holidays ?? []) {
    if (h.holiday_date && h.holiday_date.startsWith(monthPrefix)) {
      holidayMap.set(h.holiday_date, h.title ?? 'Holiday');
    }
  }

  const daysInMonth = new Date(year, month, 0).getDate();
  let totalWorkingDays = 0;
  let holidayCount = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const dateObj = new Date(year, month - 1, d);
    const isoWeekday = toIsoWeekday(dateObj.getDay());
    const isoDate = `${monthPrefix}${String(d).padStart(2, '0')}`;
    const isWorkingWeekday = workingDaysSet.has(isoWeekday);

    if (!isWorkingWeekday) continue;

    if (holidayMap.has(isoDate)) {
      holidayCount += 1;
      continue;
    }
    totalWorkingDays += 1;
  }

  return {
    totalWorkingDays,
    holidayCount,
    holidayMap,
    workingDaysSet,
  };
}

/**
 * Computes attendance percentage against total working days (excluding holidays).
 */
export function calculateAttendancePercentage(params: {
  present: number;
  absent: number;
  leave: number;
  late?: number;
  halfDay?: number;
  workingDays?: number;
}): number {
  const late = params.late ?? 0;
  const halfDay = params.halfDay ?? 0;
  const attendedUnits = params.present + late + halfDay * 0.5;
  const markedTotal = params.present + late + halfDay + params.absent + params.leave;
  const denominator =
    params.workingDays && params.workingDays > 0
      ? Math.max(params.workingDays, markedTotal)
      : markedTotal;
  if (denominator <= 0) return 0;
  return Math.round((attendedUnits / denominator) * 100);
}
