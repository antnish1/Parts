import { describe, expect, it } from 'vitest';
import { trackKpiBucket } from './trackKpiBucket';

describe('Track Orders KPI classification', () => {
  it('keeps each partially fulfilled status next to its own parent category', () => {
    expect(trackKpiBucket('partially_dispatched')).toBe('partially_dispatched');
    expect(trackKpiBucket('partially_received')).toBe('partially_received');
    expect(trackKpiBucket('partially_issued')).toBe('partially_issued');
    expect(trackKpiBucket('received')).toBe('received');
    expect(trackKpiBucket('issued')).toBe('issued');
  });

  it('counts pending manager approvals together with pending', () => {
    expect(trackKpiBucket('pending_manager_approval')).toBe('pending');
    expect(trackKpiBucket('pending_approval')).toBe('pending');
  });

  it('places unexpected or missing statuses in Other rather than dropping orders', () => {
    expect(trackKpiBucket('partially_rejected')).toBe('other');
    expect(trackKpiBucket('')).toBe('other');
    expect(trackKpiBucket(null)).toBe('other');
  });

  it('reconciles all buckets with total without double counting', () => {
    const statuses = ['pending_approval', 'issued', 'partially_issued', 'received', 'partially_received', 'partially_dispatched', 'rejected', 'unknown', 'processed'];
    const totals = statuses.reduce<Record<string, number>>((acc, status) => {
      const bucket = trackKpiBucket(status);
      acc[bucket] = (acc[bucket] ?? 0) + 1;
      return acc;
    }, {});
    expect(Object.values(totals).reduce((sum, count) => sum + count, 0)).toBe(statuses.length);
  });
});
