import type { TestOrderEvent } from '../../services/testOrderView.service';

function formatDate(value: string | null | undefined) {
  if (!value) return '-';
  return new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function readableEventType(value: string) {
  return value.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

/** Highlight only structured identifiers in activity notes; never interpret notes as HTML. */
function renderActivityNotes(notes: string) {
  const pattern = /(final order number:\\s*)([A-Za-z0-9/-]+)|(Original approver:\\s*|Approver:\\s*|Created by\\s*|Branch:\\s*)([A-Za-z][A-Za-z _-]*?)(?=\\.|,|\\s+\\d+\\s+item\\b|$)/gi;
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const match of notes.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > last) parts.push(notes.slice(last, index));
    const label = match[1] ?? match[3] ?? '';
    const value = match[2] ?? match[4] ?? '';
    parts.push(label);
    parts.push(<strong key={index} className="order-activity-highlight">{value}</strong>);
    last = index + match[0].length;
  }
  if (last < notes.length) parts.push(notes.slice(last));
  return parts.length ? parts : notes;
}

export function OrderActivityPanel({ events }: { events: TestOrderEvent[] }) {
  return (
    <div className="order-activity-panel rounded-lg border border-[#34383d] bg-[#101317] p-3">
      <div className="order-activity-scroll">
        {events.map((event) => (
          <div key={event.id} className="order-activity-record" title={`${readableEventType(event.event_type)} — ${renderActivityNotes(event.notes || '-')} — ${formatDate(event.created_at)}`}>
            <span className="order-activity-status" title={readableEventType(event.event_type)}>{readableEventType(event.event_type)}</span>
            <span className="order-activity-notes">{event.notes || '-'}</span>
            <time className="order-activity-date" dateTime={event.created_at}>{formatDate(event.created_at)}</time>
          </div>
        ))}
        {events.length === 0 ? <p className="text-xs text-[#667085]">No activity yet.</p> : null}
      </div>
    </div>
  );
}
