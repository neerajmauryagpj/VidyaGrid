import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePermission, getPrimaryRole, getHomeRouteForRole } from '../src/permissions/rbac';
import { formatCurrency, getInitials, titleCaseStatus } from '../src/utils/format';
import { loginSchema, leaveApplicationSchema, collectFeeSchema, otpVerifySchema } from '../src/schemas';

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
