import { describe, expect, it } from 'vitest';
import { canRecordCreditDispatchPayment } from './creditDispatchProgress';

const row = {
  created_by: 'creator',
  branch: 'DAMOH',
  approval_status: 'Pending Accounts Approval',
  recovery_status: 'Pending Payment',
  credit_amount: 1000,
  total_received_amount: 200,
  balance_amount: 800,
  due_date: '2026-12-31',
} as const;
const branch = { currentRole: 'branch', canPay: true, currentBranch: 'KATNI', currentProfileId: 'creator', saloniCrossOfficePayments: false };

describe('Credit Dispatch payment authorization', () => {
  it('allows the original creator even when their office has changed', () => {
    expect(canRecordCreditDispatchPayment(row, branch)).toBe(true);
  });
  it('allows an active creator whose current role otherwise cannot add payments', () => {
    expect(canRecordCreditDispatchPayment(row, { ...branch, currentRole: 'accounts', canPay: false })).toBe(true);
  });
  it('does not confer cross-office access on other branch users or missing creators', () => {
    expect(canRecordCreditDispatchPayment(row, { ...branch, currentProfileId: 'other' })).toBe(false);
    expect(canRecordCreditDispatchPayment({ ...row, created_by: null }, { ...branch, currentProfileId: '' })).toBe(false);
  });
  it('preserves same-office and Saloni access', () => {
    expect(canRecordCreditDispatchPayment(row, { ...branch, currentBranch: 'DAMOH', currentProfileId: 'other' })).toBe(true);
    expect(canRecordCreditDispatchPayment(row, { ...branch, currentProfileId: 'other', saloniCrossOfficePayments: true })).toBe(true);
  });
  it.each(['manager', 'developer', 'admin', 'director', 'super'])('preserves %s access', currentRole => {
    expect(canRecordCreditDispatchPayment(row, { ...branch, currentRole, currentProfileId: 'other' })).toBe(true);
  });
  it('does not give a non-creator accounts user an Add Payment button', () => {
    expect(canRecordCreditDispatchPayment(row, { ...branch, currentRole: 'accounts', canPay: false, currentProfileId: 'other' })).toBe(false);
  });
  it('keeps approved payments available but blocks closed and ineligible approval stages', () => {
    expect(canRecordCreditDispatchPayment({ ...row, approval_status: 'Approved' }, branch)).toBe(true);
    expect(canRecordCreditDispatchPayment({ ...row, balance_amount: 0 }, branch)).toBe(false);
    expect(canRecordCreditDispatchPayment({ ...row, recovery_status: 'Closed' }, branch)).toBe(false);
    expect(canRecordCreditDispatchPayment({ ...row, approval_status: 'Pending Manager Approval' }, branch)).toBe(false);
    expect(canRecordCreditDispatchPayment({ ...row, approval_status: 'Rejected by Accounts' }, branch)).toBe(false);
    expect(canRecordCreditDispatchPayment({ ...row, approval_status: 'Correction Requested by Manager' }, branch)).toBe(false);
    expect(canRecordCreditDispatchPayment({ ...row, approval_status: 'Draft' }, branch)).toBe(false);
  });
});
