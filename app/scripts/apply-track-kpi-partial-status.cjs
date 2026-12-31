const fs = require('fs');
const path = require('path');

// This runs AFTER the existing Track Orders KPI generation/formatting scripts.
// Keep it idempotent so predev / prebuild can be run repeatedly.
const filePath = path.resolve(__dirname, '../src/features/tracking/TrackOrdersPage.tsx');
let source = fs.readFileSync(filePath, 'utf8');

function replaceOnce(from, to, label) {
  if (source.includes(to)) return;
  if (!source.includes(from)) throw new Error('Track KPI partial-status patch: missing ' + label);
  source = source.replace(from, to);
}

replaceOnce(
  "import { useAuth } from '../../auth/useAuth';",
  "import { useAuth } from '../../auth/useAuth';\nimport { trackKpiBucket } from '../../lib/trackKpiBucket';",
  'bucket import',
);

const countsStart = '  const counts = useMemo(() => {';
const valuesStart = '  const kpiValues = useMemo(() => {';
const listsEnd = '\n\n  const filteredOrders = useMemo(() => {';
if (!source.includes('const { counts, kpiValues } = useMemo(')) {
  const start = source.indexOf(countsStart);
  const end = source.indexOf(listsEnd, start);
  if (start === -1 || end === -1 || source.indexOf(valuesStart, start) < 0 || source.indexOf(valuesStart, start) > end) {
    throw new Error('Track KPI partial-status patch: cannot locate KPI computations');
  }

  const calculation = [
    '  const { counts, kpiValues } = useMemo(() => {',
    '    const counts = { total: orders.length, pending: 0, approved: 0, processed: 0, dispatched: 0, partially_dispatched: 0, received: 0, partially_received: 0, issued: 0, partially_issued: 0, rejected: 0, other: 0 };',
    '    const kpiValues = { all: 0, pending: 0, approved: 0, processed: 0, dispatched: 0, partially_dispatched: 0, received: 0, partially_received: 0, issued: 0, partially_issued: 0, rejected: 0, other: 0 };',
    '    for (const order of orders) {',
    '      const meta = getTrackingMeta(order, metaMap[order.id]);',
    '      const category = trackKpiBucket(meta.resolvedStatus || order.status);',
    '      counts[category] += 1;',
    '      kpiValues[category] += meta.totalValue;',
    '      kpiValues.all += meta.totalValue;',
    '    }',
    '    return { counts, kpiValues };',
    '  }, [orders, metaMap]);',
  ].join('\n');
  source = source.slice(0, start) + calculation + source.slice(end);
}

// The integrated Track Orders header intentionally has no native status dropdown.
// Keep legacy dropdown patching for pages still using that control.
if (!source.includes('className="track-orders-top-controls"')) {
  replaceOnce(
    '<option value="received">Received</option><option value="rejected">Rejected</option>',
    '<option value="received">Received</option><option value="partially_received">Partially Received</option><option value="rejected">Rejected</option><option value="other">Other / Unclassified</option>',
    'dropdown partial received / other',
  );
}

replaceOnce(
  "statusFilter === 'pending' ? resolvedStatus.includes('pending') : resolvedStatus === statusFilter",
  "(statusFilter === 'pending' || statusFilter === 'other') ? trackKpiBucket(resolvedStatus) === statusFilter : resolvedStatus === statusFilter",
  'other status filter',
);

// Keep page/section widths untouched. Only the KPI strip scrolls horizontally.
replaceOnce(
  '<div className="mb-2 grid grid-cols-2 gap-2 md:grid-cols-8">{[',
  '<div className="mb-2 w-full max-w-full min-w-0 overflow-x-auto overscroll-x-contain pb-1" aria-label="Order status cards" tabIndex={0}><div className="flex w-max min-w-full gap-2">{[',
  'horizontal KPI scroll container',
);

replaceOnce(
  "['dispatched', 'Dispatched', counts.dispatched, kpiValues.dispatched],\n        ['received', 'Received', counts.received, kpiValues.received],\n        ['issued', 'Issued', counts.issued, kpiValues.issued],\n        ['rejected', 'Rejected', counts.rejected, kpiValues.rejected],",
  "['dispatched', 'Dispatched', counts.dispatched, kpiValues.dispatched],\n        ['partially_dispatched', 'Partially Dispatched', counts.partially_dispatched, kpiValues.partially_dispatched],\n        ['received', 'Received', counts.received, kpiValues.received],\n        ['partially_received', 'Partially Received', counts.partially_received, kpiValues.partially_received],\n        ['issued', 'Issued', counts.issued, kpiValues.issued],\n        ['partially_issued', 'Partially Issued', counts.partially_issued, kpiValues.partially_issued],\n        ['rejected', 'Rejected', counts.rejected, kpiValues.rejected],\n        ['other', 'Other', counts.other, kpiValues.other],",
  'ordered KPI cards',
);

replaceOnce(
  'pc-kpi-card rounded-md px-2 py-1.5 text-left',
  'pc-kpi-card w-[160px] shrink-0 rounded-md px-2 py-1.5 text-left sm:w-[180px] xl:w-[190px]',
  'fixed card width within scroller',
);

// Close the KPI scroller independently of whether the header is before or after it.
// Match the status-card map's end, not the following header layout.
if (!source.includes('))}</div></div>')) {
  const marker = '))}</div>';
  const stripStart = source.indexOf('aria-label="Order status cards"');
  const closingAt = source.indexOf(marker, stripStart);
  if (stripStart < 0 || closingAt < 0) throw new Error('Track KPI partial-status patch: KPI strip closing marker missing');
  source = source.slice(0, closingAt) + '))}</div></div>' + source.slice(closingAt + marker.length);
}

// Text-only scroll tabs: retain the existing KPI map and click-to-filter handlers.
const tabOrder = ['all', 'pending', 'processed', 'issued', 'approved', 'dispatched', 'partially_dispatched', 'received', 'partially_received', 'partially_issued', 'rejected', 'other'];
const tabArrayStart = source.indexOf("['all', 'Total',");
if (tabArrayStart < 0) throw new Error('Track KPI tabs: missing Total KPI entry');
const tabArrayEnd = source.indexOf('].map(([key, label, count, value])', tabArrayStart);
if (tabArrayEnd < 0) throw new Error('Track KPI tabs: missing KPI map');
const tabArrayText = source.slice(tabArrayStart, tabArrayEnd);
const entryRegex = /\['([^']+)',\s*'([^']+)',\s*counts\.([a-z_]+),\s*kpiValues\.([a-z_]+)\],?/g;
const entries = [...tabArrayText.matchAll(entryRegex)];
if (entries.length !== tabOrder.length) throw new Error('Track KPI tabs: expected 12 status entries, found ' + entries.length);
const byKey = new Map(entries.map((match) => [match[1], match[0].replace(/,$/, '')]));
if (tabOrder.some((key) => !byKey.has(key))) throw new Error('Track KPI tabs: status key mismatch');
const newArray = tabOrder.map((key) => byKey.get(key)).join(',\n        ') + ',\n      ';
source = source.slice(0, tabArrayStart) + newArray + source.slice(tabArrayEnd);

// PR #971's CSS-only underline can be hidden by legacy pseudo-element rules.
// Render a real, absolutely positioned child for each tab so the active line
// is reliable across all 12 statuses, hover states, and themes.
const underlineMarker = 'data-track-active-underline';
if (!source.includes(underlineMarker)) {
  const tabMapStart = source.indexOf('].map(([key, label, count, value])');
  if (tabMapStart < 0) throw new Error('Track KPI underline: status tab map not found');
  // The tab markup contains nested JSX expressions; do not stop at the first '))}'.
  // Locate the actual closing button tag following the status map.
  const closing = '</button>';
  const closingAt = source.indexOf(closing, tabMapStart);
  if (closingAt < 0) throw new Error('Track KPI underline: tab button closing tag missing');
  const activeUnderline = '<span data-track-active-underline aria-hidden="true" style={{ position: "absolute", left: 0, right: 0, bottom: 2, height: 4, pointerEvents: "none", zIndex: 5 }} />';
  source = source.slice(0, closingAt) + activeUnderline + '\n        ' + source.slice(closingAt);
}

// Keep the active tab in view when the filter or viewport size changes.
// The status strip scrolls horizontally; do not scroll the entire page.
if (!source.includes('track-orders-active-tab-visibility')) {
  const effectAnchor = '  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));';
  if (!source.includes(effectAnchor)) throw new Error('Track KPI visibility: totalPages anchor missing');
  const effect = [
    '  // track-orders-active-tab-visibility',
    '  useEffect(() => {',
    '    const strip = document.querySelector<HTMLElement>(\'[aria-label="Order status cards"]\');',
    '    if (!strip) return;',
    '    const keepVisible = () => {',
    '      const active = strip.querySelector<HTMLElement>(\'button.pc-kpi-card[data-active="true"]\');',
    '      if (!active) return;',
    '      const container = strip.getBoundingClientRect();',
    '      const tab = active.getBoundingClientRect();',
    '      if (tab.left < container.left) strip.scrollLeft -= container.left - tab.left;',
    '      else if (tab.right > container.right) strip.scrollLeft += tab.right - container.right;',
    '    };',
    '    const frame = requestAnimationFrame(keepVisible);',
    '    window.addEventListener(\'resize\', keepVisible);',
    '    return () => { cancelAnimationFrame(frame); window.removeEventListener(\'resize\', keepVisible); };',
    '  }, [statusFilter]);',
    '',
  ].join('\n');
  source = source.replace(effectAnchor, effect + effectAnchor);
}

// Render the status label and count as a single border-interrupting legend.
// Preserve the button and its existing filter handler for accessibility.
if (!source.includes('data-track-status-legend')) {
  const tabMapStart = source.indexOf('].map(([key, label, count, value])');
  const buttonStart = source.indexOf('<button', tabMapStart);
  const buttonEnd = source.indexOf('</button>', buttonStart);
  if (tabMapStart < 0 || buttonStart < 0 || buttonEnd < 0) throw new Error('Track status legend: generated tab button missing');
  const button = source.slice(buttonStart, buttonEnd);
  const labelStart = button.indexOf('pc-kpi-label');
  const countStart = button.indexOf('pc-kpi-count');
  const labelOpen = button.lastIndexOf('<p', labelStart);
  const countOpen = button.lastIndexOf('<p', countStart);
  const labelClose = button.indexOf('</p>', labelStart) + 4;
  const countClose = button.indexOf('</p>', countStart) + 4;
  if (labelStart < 0 || countStart < 0 || labelOpen < 0 || countOpen < 0 || labelClose < 4 || countClose < 4) throw new Error('Track status legend: label/count markers missing');
  const labelTag = button.slice(labelOpen, labelClose);
  const countTag = button.slice(countOpen, countClose);
  const withLegend = button.replace(labelTag, '<span className="track-status-pill-label">{label}</span><span className="track-status-pill-count">{count}</span>').replace(countTag, '');
  source = source.slice(0, buttonStart) + withLegend + source.slice(buttonEnd);
}

// Separate the status cards from the table's full-height container.
// The generated strip ends with two closing divs; move the table to a sibling.
if (!source.includes('track-status-filter-section')) {
  const wrapper = '<div className="track-reference track-orders-full-height">';
  const strip = 'aria-label="Order status cards"';
  const start = source.indexOf(wrapper);
  const stripAt = source.indexOf(strip, start);
  const mapAt = source.indexOf('].map(([key, label, count, value])', stripAt);
  const stripEnd = source.indexOf('))}</div></div>', mapAt);
  if (start < 0 || stripAt < 0 || mapAt < 0 || stripEnd < 0) throw new Error('Track status separation: expected generated strip missing');
  source = source.slice(0, stripEnd + '))}</div></div>'.length) + '\n      </div>\n      <div className="track-reference track-orders-full-height track-orders-table-container">' + source.slice(stripEnd + '))}</div></div>'.length);
  source = source.replace(wrapper, '<div className="track-reference track-status-filter-section">');
}

// Keep the mobile order cards hidden at desktop widths after separating containers.
if (!source.includes('track-orders-mobile-cards')) {
  source = source.replace('<div className="space-y-2 md:hidden">', '<div className="track-orders-mobile-cards space-y-2 md:hidden">');
}

fs.writeFileSync(filePath, source);
console.log('Track Orders partial-status KPI cards and horizontal scrolling applied.');
