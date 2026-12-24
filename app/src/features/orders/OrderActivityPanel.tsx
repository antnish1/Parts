import type { TestOrderEvent } from '../../services/testOrderView.service';

function formatDate(value: string | null | undefined) {
  if (!value) return '-';
  return new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

function readableEventType(value: string) {
  return value.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function OrderActivityPanel({ events }: { events: TestOrderEvent[] }) {
  return (
    <div className="order-activity-panel rounded-lg border border-[#34383d] bg-[#101317] p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-black uppercase tracking-[0.12em] text-[#d4af37]">Order Activity ({events.length})</p>
      </div>
      <div className="order-activity-scroll">
        {events.map((event) => (
          <div key={event.id} className="order-activity-record" title={`${readableEventType(event.event_type)} — ${event.notes || '-'} — ${formatDate(event.created_at)}`}>
            <span className="order-activity-status">{readableEventType(event.event_type)}</span>
            <span className="order-activity-notes">{event.notes || '-'}</span>
            <time className="order-activity-date" dateTime={event.created_at}>{formatDate(event.created_at)}</time>
          </div>
        ))}
        {events.length === 0 ? <p className="text-xs text-[#667085]">No activity yet.</p> : null}
      </div>
    </div>
  );
}
