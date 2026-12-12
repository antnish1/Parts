export type TrackKpiBucket =
  | 'pending'
  | 'approved'
  | 'processed'
  | 'dispatched'
  | 'partially_dispatched'
  | 'received'
  | 'partially_received'
  | 'issued'
  | 'partially_issued'
  | 'rejected'
  | 'other';

/** Every order belongs to exactly one card besides the overall Total card. */
export function trackKpiBucket(status: string | null | undefined): TrackKpiBucket {
  const normalized = String(status ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (normalized.includes('pending')) return 'pending';
  switch (normalized) {
    case 'approved':
    case 'processed':
    case 'dispatched':
    case 'partially_dispatched':
    case 'received':
    case 'partially_received':
    case 'issued':
    case 'partially_issued':
    case 'rejected':
      return normalized;
    default:
      return 'other';
  }
}
