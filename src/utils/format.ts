import { APP_CONFIG } from '../constants';

export function formatCurrency(
  amount: number | string | null | undefined,
  currency: string = APP_CONFIG.defaultCurrency
): string {
  const num = Number(amount ?? 0);
  if (!Number.isFinite(num)) return `${currency} 0`;
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: num % 1 === 0 ? 0 : 2,
    }).format(num);
  } catch {
    return `${currency} ${num.toFixed(0)}`;
  }
}

export function formatDate(
  input: string | Date | null | undefined,
  timezone: string = APP_CONFIG.defaultTimezone
): string {
  if (!input) return '—';
  const date = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return String(input);
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: timezone,
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function formatTime(timeStr: string | null | undefined): string {
  if (!timeStr) return '—';
  const [hStr, mStr] = timeStr.split(':');
  const h = Number(hStr);
  const m = mStr ?? '00';
  if (!Number.isFinite(h)) return timeStr;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 || 12;
  return `${hour12}:${m.slice(0, 2)} ${suffix}`;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getInitials(name: string | null | undefined): string {
  if (!name) return 'VG';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const NETWORK_ERROR_MESSAGE =
  'Internet error. Please check your internet connection and try again.';

const NETWORK_ERROR_PATTERNS = [
  'network request failed',
  'failed to fetch',
  'fetch failed',
  'load failed',
  'network error',
  'networkerror',
  'failed to send a request to the edge function',
  'internet connection',
  'no internet',
  'appears to be offline',
  'err_internet_disconnected',
  'err_name_not_resolved',
  'err_network',
  'err_connection',
  'enotfound',
  'econnrefused',
  'econnreset',
  'etimedout',
  'enetunreach',
  'ehostunreach',
  'eai_again',
  'unable to resolve host',
  'unknownhostexception',
  'sockettimeoutexception',
  'connectexception',
  'request timed out',
  'connection timed out',
  'hostname could not be found',
];

function extractErrorText(error: unknown): string {
  if (!error) return '';
  if (typeof error === 'string') return error;
  if (error instanceof Error) {
    const extra = error as Error & { details?: unknown; hint?: unknown; code?: unknown };
    return [error.name, error.message, extra.details, extra.hint, extra.code]
      .filter((v) => v !== undefined && v !== null && String(v).trim().length > 0)
      .map(String)
      .join(' ');
  }
  if (typeof error === 'object') {
    const obj = error as Record<string, unknown>;
    return [obj.name, obj.message, obj.details, obj.hint, obj.error, obj.error_description, obj.code]
      .filter((v) => v !== undefined && v !== null && String(v).trim().length > 0)
      .map(String)
      .join(' ');
  }
  return String(error);
}

export function isNetworkError(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  const combined = extractErrorText(error).toLowerCase();
  if (!combined) return false;
  return NETWORK_ERROR_PATTERNS.some((pattern) => combined.includes(pattern));
}

function humanizeDatabaseError(raw: string): string {
  if (isNetworkError(raw)) {
    return NETWORK_ERROR_MESSAGE;
  }
  const lower = raw.toLowerCase();
  if (lower.includes('uq_timetable_period')) {
    return 'This period is already scheduled for this class on the selected day. Edit the existing entry or pick another period.';
  }
  if (lower.includes('uq_timetable_period_number')) {
    return 'A period with this number already exists. Please use a different period number.';
  }
  if (lower.includes('uq_staff_attendance_date')) {
    return 'Attendance for this staff member on the selected date already exists.';
  }
  if (lower.includes('uq_student_attendance_date')) {
    return 'Attendance for this student on the selected date already exists.';
  }
  if (lower.includes('uq_student_session_enrollment')) {
    return 'This student is already enrolled in the selected academic session.';
  }
  if (lower.includes('duplicate key value violates unique constraint')) {
    return 'This record already exists. Please check for duplicates or edit the existing entry.';
  }
  if (lower.includes('cannot coerce the result to a single json object')) {
    return 'Record not found or you do not have permission to modify it.';
  }
  return raw;
}

export function getErrorMessage(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!error) return isNetworkError(error) ? NETWORK_ERROR_MESSAGE : fallback;
  if (isNetworkError(error)) return NETWORK_ERROR_MESSAGE;
  if (typeof error === 'string') return humanizeDatabaseError(error);
  if (error instanceof Error) return humanizeDatabaseError(error.message || fallback);
  if (typeof error === 'object' && 'message' in error) {
    return humanizeDatabaseError(String((error as { message: unknown }).message) || fallback);
  }
  return fallback;
}

export function createIdempotencyKey(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${rand}`;
}

export function titleCaseStatus(status: string | null | undefined): string {
  if (!status) return '';
  return status
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
