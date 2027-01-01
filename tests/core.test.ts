import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePermission, getPrimaryRole, getHomeRouteForRole } from '../src/permissions/rbac';
import {
  formatCurrency,
  getErrorMessage,
  getInitials,
  isNetworkError,
  NETWORK_ERROR_MESSAGE,
  titleCaseStatus,
} from '../src/utils/format';
import { calculateAttendancePercentage, getMonthWorkingDays } from '../src/utils/attendanceStats';
import { loginSchema, leaveApplicationSchema, collectFeeSchema, otpVerifySchema, resetPasswordSchema } from '../src/schemas';

test('RBAC: explicit user DENY always overrides role ALLOW and even super_admin', () => {
  const denied = resolvePermission(
    'attendance.mark',
    ['teacher'],
    [{ code: 'attendance.mark', effect: 'allow' }],
    [{ code: 'attendance.mark', effect: 'deny' }]
  );
  assert.equal(denied, false);

  const superDenied = resolvePermission(
    'fees.refund',
    ['super_admin'],
    [],
    [{ code: 'fees.refund', effect: 'deny' }]
  );
  assert.equal(superDenied, false);
});

test('RBAC: role DENY overrides another role ALLOW for multi-role user', () => {
  const result = resolvePermission(
    'payroll.view',
    ['teacher', 'accountant'],
    [
      { code: 'payroll.view', effect: 'allow' },
      { code: 'payroll.view', effect: 'deny' },
    ],
    []
  );
  assert.equal(result, false);
});

test('RBAC: explicit user ALLOW grants permission when not denied', () => {
  const result = resolvePermission(
    'fees.collect',
    ['librarian'],
    [],
    [{ code: 'fees.collect', effect: 'allow' }]
  );
  assert.equal(result, true);
});

test('RBAC: multi-role primary selection and home route mapping', () => {
  assert.equal(getPrimaryRole(['teacher', 'principal']), 'principal');
  assert.equal(getHomeRouteForRole('accountant'), '/(accountant)');
  assert.equal(getHomeRouteForRole('librarian'), '/(librarian)');
  assert.equal(getHomeRouteForRole(null), '/(auth)/login');
});

test('Formatters: INR currency, initials, and status labels', () => {
  assert.match(formatCurrency(15000, 'INR'), /15,000/);
  assert.equal(getInitials('Aarav Sharma'), 'AS');
  assert.equal(getInitials('Vidya'), 'VI');
  assert.equal(titleCaseStatus('partially_paid'), 'Partially Paid');
});

test('Zod schemas: auth, OTP, leave dates, and fee validation', () => {
  assert.equal(loginSchema.safeParse({ email: 'bad', password: '123' }).success, false);
  assert.equal(loginSchema.safeParse({ email: 'admin@vidyagrid.school', password: 'secret!' }).success, true);

  assert.equal(otpVerifySchema.safeParse({ email: 'a@b.co', token: '12345' }).success, false);
  assert.equal(otpVerifySchema.safeParse({ email: 'a@b.co', token: '123456' }).success, true);

  assert.equal(resetPasswordSchema.safeParse({ password: '123', confirmPassword: '123' }).success, false);
  assert.equal(resetPasswordSchema.safeParse({ password: 'secret!', confirmPassword: 'other!' }).success, false);
  assert.equal(resetPasswordSchema.safeParse({ password: 'secret!', confirmPassword: 'secret!' }).success, true);

  assert.equal(
    leaveApplicationSchema.safeParse({
      leave_type_id: '00000000-0000-0000-0000-000000000001',
      from_date: '2026-12-10',
      to_date: '2026-12-08',
      reason: 'Medical checkup',
    }).success,
    false
  );

  assert.equal(collectFeeSchema.safeParse({ amount: -100, payment_method: 'cash' }).success, false);
  assert.equal(collectFeeSchema.safeParse({ amount: 2500, payment_method: 'upi' }).success, true);
});

test('Error formatting: hides backend network errors behind friendly internet message', () => {
  assert.equal(isNetworkError(new Error('TypeError: Network request failed')), true);
  assert.equal(isNetworkError('Failed to fetch'), true);
  assert.equal(
    isNetworkError({ message: 'Failed to send a request to the Edge Function' }),
    true
  );
  assert.equal(
    isNetworkError({
      message: 'Something failed',
      details: 'TypeError: Network request failed',
    }),
    true
  );
  assert.equal(getErrorMessage(new TypeError('Network request failed')), NETWORK_ERROR_MESSAGE);
  assert.equal(getErrorMessage('Failed to fetch'), NETWORK_ERROR_MESSAGE);

  // Non-network DB errors still return their specific humanized messages
  assert.equal(isNetworkError('duplicate key value violates unique constraint "uq_timetable_period"'), false);
  assert.match(
    getErrorMessage('duplicate key value violates unique constraint "uq_timetable_period"'),
    /already scheduled/i
  );
});

test('Attendance stats: calculates working days excluding non-working days and holidays', () => {
  // Jan 2027 has 31 days and 5 Sundays (3, 10, 17, 24, 31) => 26 Mon-Sat days.
  // Adding 1 holiday on Tue Jan 26 (Republic Day) => 25 working days.
  const stats = getMonthWorkingDays({
    year: 2027,
    month: 1,
    workingDays: [1, 2, 3, 4, 5, 6],
    holidays: [
      { holiday_date: '2027-01-26', title: 'Republic Day' },
      // Holiday falling on a Sunday should not double-subtract
      { holiday_date: '2027-01-10', title: 'Sunday Event' },
    ],
  });
  assert.equal(stats.holidayCount, 1);
  assert.equal(stats.totalWorkingDays, 25);

  // 3 Present out of 25 working days = 12% (not 100%)
  assert.equal(
    calculateAttendancePercentage({ present: 3, absent: 0, leave: 0, workingDays: stats.totalWorkingDays }),
    12
  );
  // 23 Present, 2 Absent out of 25 working days = 92%
  assert.equal(
    calculateAttendancePercentage({ present: 23, absent: 2, leave: 0, workingDays: stats.totalWorkingDays }),
    92
  );
});
