import { TablePagination } from '../../components/tables/TablePagination';
import { Fragment, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../auth/useAuth';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { PageCard } from '../../components/ui/PageCard';
import { lookupTestDocketRows, normalizeDocketNo, receiveTestDocketRow, type TestDocketRow } from '../../services/testDocket.service';
import { StatusBadge } from '../../components/tables/StatusBadge';
import { OrderTypeBadge } from '../../components/tables/OrderTypeBadge';
import { getStatusRowClasses } from '../../lib/statusRowStyles';

type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue: string }>> };

declare global {
  interface Window {
    BarcodeDetector?: BarcodeDetectorCtor;
  }
}

function formatDate(value: string | null | undefined) {
  if (!value) return '-';
  return new Date(value).toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function effectiveQty(row: TestDocketRow) {
  return Number(row.edited_qty ?? row.ordered_qty ?? 0);
}

function statusKey(value: unknown) {
  return String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
}

function rowKey(row: TestDocketRow) {
  return `${row.source_type}-${row.id}`;
}

function isRowReceived(row: TestDocketRow) {
  const status = statusKey(row.item_status || row.order_status);
  return (row.billed_qty > 0 && row.received_qty >= row.billed_qty) || status === 'received' || status === 'issued';
}

function isCustomerOrder(row: TestDocketRow) {
  return String(row.order_for ?? '').trim().toLowerCase() === 'customer';
}

export function DocketScannerPage() {
  const { profile, role } = useAuth();
  const canReceiveRow = (row: TestDocketRow) => Boolean(profile?.isActive && (role === 'admin' || role === 'developer' || (role === 'branch' && profile.branch?.trim().toUpperCase() === row.branch.trim().toUpperCase())));
  const [docketNo, setDocketNo] = useState('');
  const [scannerStatus, setScannerStatus] = useState('Idle');
  const [rows, setRows] = useState<TestDocketRow[]>([]);
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState('');
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [isScanning, setIsScanning] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const lastScanRef = useRef('');
  const lastScanAtRef = useRef(0);

  async function lookupRows(valueOverride?: string) {
    const value = normalizeDocketNo(valueOverride || docketNo);
    setScannerStatus(value ? `Searching docket ${value}...` : 'Enter or scan docket number.');
    if (!value) return;
    try {
      const result = await lookupTestDocketRows(value);
      setRows(result);
      setExpandedRows({});
      setScannerStatus(result.length ? `${result.length} docket row(s) found.` : 'No matching docket rows found. Check docket number and try again.');
    } catch (error) {
      setScannerStatus(error instanceof Error ? error.message : 'Docket lookup failed.');
    }
  }

  function stopScanner() {
    if (scanTimerRef.current) window.clearInterval(scanTimerRef.current);
    scanTimerRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setIsScanning(false);
    setScannerStatus('Scanner stopped.');
  }

  async function startScanner() {
    if (!window.BarcodeDetector) {
      setScannerStatus('BarcodeDetector is not supported on this browser. Use manual docket search.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const detector = new window.BarcodeDetector({ formats: ['qr_code', 'code_128', 'code_39', 'ean_13', 'ean_8', 'upc_a', 'upc_e', 'itf'] });
      setIsScanning(true);
      setScannerStatus('Scanner running. Point camera at docket barcode.');
      scanTimerRef.current = window.setInterval(() => {
        const video = videoRef.current;
        if (!video || video.readyState < 2) return;
        detector.detect(video).then((codes) => {
          const raw = normalizeDocketNo(codes[0]?.rawValue ?? '');
          if (!raw) return;
          const now = Date.now();
          if (lastScanRef.current === raw && now - lastScanAtRef.current < 2500) return;
          lastScanRef.current = raw;
          lastScanAtRef.current = now;
          setDocketNo(raw);
          setScannerStatus(`Detected docket ${raw}. Searching rows...`);
          void lookupRows(raw);
        }).catch(() => undefined);
      }, 700);
    } catch (error) {
      setScannerStatus(error instanceof Error ? error.message : 'Unable to start camera.');
      stopScanner();
    }
  }

  useEffect(() => () => stopScanner(), []);

  async function receiveRow(row: TestDocketRow) {
    const key = rowKey(row);
    setBusyId(key);
    setScannerStatus(`Receiving ${row.part_no} from docket ${row.docket_no || docketNo}...`);
    try {
      await receiveTestDocketRow(row);
      setScannerStatus(`${row.part_no}: billed quantity marked as received.`);
      await lookupRows(row.docket_no || docketNo);
    } catch (error) {
      setScannerStatus(error instanceof Error ? error.message : 'Receive update failed.');
    } finally {
      setBusyId('');
    }
  }

  async function receiveAllRows() {
    const pendingRows = rows.filter((row) => !isRowReceived(row) && canReceiveRow(row));
    if (pendingRows.length === 0) {
      setScannerStatus(rows.length ? 'All loaded docket rows are already received.' : 'Search or scan a docket before using Receive All.');
      return;
    }

    const docket = normalizeDocketNo(pendingRows[0]?.docket_no || docketNo);
    if (!window.confirm(`Mark all ${pendingRows.length} pending row(s) for docket ${docket || docketNo} as received?`)) return;

    setBusyId('__all__');
    setScannerStatus(`Receiving ${pendingRows.length} row(s) from docket ${docket || docketNo}...`);
    let receivedCount = 0;
    const failedParts: string[] = [];

    try {
      for (const row of pendingRows) {
        try {
          await receiveTestDocketRow(row);
          receivedCount += 1;
        } catch {
          failedParts.push(row.part_no || row.id);
        }
      }

      const refreshedRows = await lookupTestDocketRows(docket || docketNo);
      setRows(refreshedRows);
      setExpandedRows({});
      if (failedParts.length) {
        setScannerStatus(`${receivedCount} row(s) received. ${failedParts.length} row(s) failed: ${failedParts.join(', ')}.`);
      } else {
        setScannerStatus(`All ${receivedCount} pending docket row(s) marked as received.`);
      }
    } catch (error) {
      setScannerStatus(error instanceof Error ? error.message : 'Receive All update failed.');
    } finally {
      setBusyId('');
    }
  }

  function toggleRow(id: string) {
    setExpandedRows((current) => ({ ...current, [id]: !current[id] }));
  }

  const pendingReceiveCount = rows.filter((row) => !isRowReceived(row) && canReceiveRow(row)).length;
  const isReceivingAll = busyId === '__all__';
  const showCustomerColumn = rows.some((row) => isCustomerOrder(row));

  const currentPage = Math.min(page, Math.max(1, Math.ceil(rows.length / 15)));
  const pageRows = rows.slice((currentPage - 1) * 15, currentPage * 15);
  return (
    <PageCard eyebrow="Docket" title="Docket Scanner" description="Search and receive rows by Docket No only.">
      <div className="pc-contrast-dark mb-3 flex items-center justify-between rounded-xl bg-gradient-to-r from-[#082b57] via-[#0b4c96] to-[#1479cb] px-4 py-3 text-white"><div><h2 className="text-sm font-black text-white">Docket Scanner</h2><p className="text-[11px] text-blue-100">Scan and receive docket details</p></div><span className="rounded-full bg-white px-3 py-1 text-[10px] font-bold text-[#0b3765]">DOCKET</span></div><div className="grid gap-3 lg:grid-cols-[240px_minmax(0,1fr)]">
        <div className="min-w-0 rounded-xl border border-[#dbe4ee] bg-white p-3 shadow-sm">
          <p className="mb-2 rounded-lg bg-[#092e63] px-3 py-2 text-xs font-black uppercase tracking-[0.08em] text-white">Scanner Control</p>
          <div className="relative flex h-32 min-w-0 items-center justify-center overflow-hidden rounded-lg border border-dashed border-[#b9d0e5] bg-[#f2f8ff] px-4 text-center text-xs leading-5 text-[#365676]"><video ref={videoRef} className="h-full w-full object-cover" muted playsInline />{!isScanning ? <span className="absolute inset-x-4">Camera scanner area<br />Manual docket search is active</span> : null}</div>
          <div className="mt-3 grid grid-cols-2 gap-2"><button className="min-h-[44px] min-w-0 rounded-lg border border-[#b9d0e5] bg-[#e9f4ff] px-2 text-xs font-black leading-4 text-[#0b4c96] disabled:opacity-40" disabled={isScanning} onClick={() => void startScanner()}>Start Scanner</button><button className="min-h-[44px] min-w-0 rounded-lg border border-[#cbd5e1] bg-white px-2 text-xs font-black leading-4 text-[#475569] disabled:opacity-40" disabled={!isScanning} onClick={stopScanner}>Stop Scanner</button></div>
          <p className="mt-2 rounded-lg border border-[#dbe4ee] bg-[#f8fafc] p-2 text-xs text-[#334155]">Status: {scannerStatus}</p>
        </div>

        <div className="min-w-0 rounded-xl border border-[#dbe4ee] bg-white p-3 shadow-sm">
          <p className="mb-2 rounded-lg bg-[#092e63] px-3 py-2 text-xs font-black uppercase tracking-[0.08em] text-white">Docket Row Receive</p>
          <div className="grid gap-2 lg:grid-cols-[1fr_auto_auto]">
            <input className="min-h-[44px] rounded-md border border-[#cbd5e1] bg-white px-3 py-2 text-sm text-[#0f172a] outline-none focus:border-[#0b4c96] lg:min-h-0 lg:py-1.5 lg:text-xs" value={docketNo} onChange={(event) => setDocketNo(normalizeDocketNo(event.target.value))} placeholder="Enter docket number only" onKeyDown={(event) => { if (event.key === 'Enter') void lookupRows(); }} />
            <button className="min-h-[44px] rounded-lg border border-[#0b4c96] bg-[#0b4c96] px-4 text-xs font-black text-white hover:bg-[#092e63] disabled:opacity-40" disabled={!!busyId} onClick={() => void lookupRows()}>Search</button>
            <button className="min-h-[44px] rounded-xl border border-[#2f855a]/40 bg-[#dcfce7] px-4 text-xs font-black text-[#166534] hover:bg-[#bbf7d0] disabled:border-[#263244] disabled:bg-[#111827] disabled:text-[#6D8196]" disabled={!!busyId || rows.length === 0 || pendingReceiveCount === 0} onClick={() => void receiveAllRows()}>{isReceivingAll ? 'Receiving All' : pendingReceiveCount > 0 ? `Receive All (${pendingReceiveCount})` : 'All Received'}</button>
          </div>
          <p className="mt-2 text-[11px] text-[#475569]">Search is restricted to Docket No only. Invoice, order, machine, customer and part fields are not used here.</p>

          <div className="mt-3 space-y-2 md:hidden">
            {pageRows.map((row) => {
              const isReceived = isRowReceived(row);
              const key = rowKey(row);
              const isExpanded = !!expandedRows[key];
              return (
                <div key={key} className="rounded-2xl border border-[#d9dee7] bg-white p-3 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0"><div className="mb-1"><OrderTypeBadge type={row.order_type || '-'} /></div><p className="truncate text-sm font-black text-[#0f172a]">{row.docket_no || '-'}</p><p className="truncate text-[11px] font-semibold text-[#667085]">{row.final_order_no || row.order_no} • {row.branch}</p></div>
                    <StatusBadge status={row.item_status || row.order_status} />
                  </div>
                  <p className="mt-2 text-xs font-black text-[#0f4c81]">{row.part_no}</p>
                  <p className="mt-0.5 line-clamp-2 text-xs font-semibold text-[#0f172a]">{row.description || '-'}</p>
                  <div className="mt-2 rounded-xl border border-[#e4ebf3] bg-[#fbfdff] px-2.5 py-2 text-xs">
                    <p><span className="font-black text-[#667085]">Order For:</span> <span className="font-black text-[#0f172a]">{row.order_for || '-'}</span></p>
                    {isCustomerOrder(row) ? <p className="mt-1"><span className="font-black text-[#667085]">Customer:</span> <span className="font-black text-[#0f172a]">{row.customer_name || '-'}</span></p> : null}
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 rounded-xl bg-[#f8fbff] p-2 text-center text-xs"><div><p className="text-[10px] uppercase text-[#667085]">Ordered</p><p className="font-black text-[#0f172a]">{effectiveQty(row)}</p></div><div><p className="text-[10px] uppercase text-[#667085]">Billed</p><p className="font-black text-[#0f172a]">{row.billed_qty}</p></div><div><p className="text-[10px] uppercase text-[#667085]">Received</p><p className="font-black text-[#0f172a]">{row.received_qty}</p></div></div>
                  {isExpanded ? <div className="mt-3 grid gap-2 text-xs"><p><span className="font-black text-[#667085]">Order Type:</span> {row.order_type || '-'}</p><p><span className="font-black text-[#667085]">Order For:</span> {row.order_for || '-'}</p>{isCustomerOrder(row) ? <p><span className="font-black text-[#667085]">Customer:</span> {row.customer_name || '-'}</p> : null}<p><span className="font-black text-[#667085]">Machine:</span> {row.machine_no || '-'}</p><p><span className="font-black text-[#667085]">Invoice:</span> {row.invoice_no || '-'}</p><p><span className="font-black text-[#667085]">Transport:</span> {row.transport_name || '-'} • {row.delivery_no || '-'}</p><p><span className="font-black text-[#667085]">Billing Date:</span> {row.billing_date || '-'}</p></div> : null}
                  <div className="mt-3 flex gap-2"><button type="button" className="min-h-[40px] flex-1 rounded-xl border border-[#d9dee7] text-xs font-black text-[#0f4c81]" onClick={() => toggleRow(key)}>{isExpanded ? 'Hide Details' : 'View Details'}</button><button type="button" className="min-h-[40px] flex-1 rounded-xl border border-[#82C8E5]/40 bg-[#e6f4ff] text-xs font-black text-[#0f4c81] disabled:bg-[#f1f5f9] disabled:text-[#94a3b8]" disabled={!!busyId || isReceived || !canReceiveRow(row)} onClick={() => void receiveRow(row)}>{busyId === key ? 'Saving' : isReceived ? 'Received' : 'Receive'}</button></div>
                </div>
              );
            })}
          </div>

          {rows.length > 0 ? <div className="mt-3 hidden overflow-x-auto rounded-md border border-[#dbe4ee] md:block">
            <table className="w-full min-w-[1160px] border-collapse text-left text-xs">
              <thead className="bg-[#092e63] text-[10px] uppercase tracking-[0.08em] text-white">
                <tr><th className="px-2 py-2">View</th><th className="px-2 py-2">Order Type</th><th className="px-2 py-2">Docket</th><th className="px-2 py-2">Invoice</th><th className="px-2 py-2">Part</th><th className="px-2 py-2">Description</th><th className="px-2 py-2">Order For</th>{showCustomerColumn ? <th className="px-2 py-2">Customer</th> : null}<th className="px-2 py-2 text-right">Billed</th><th className="px-2 py-2 text-right">Received</th><th className="px-2 py-2">Order</th><th className="px-2 py-2">Branch</th><th className="px-2 py-2">Row Status</th><th className="px-2 py-2 text-right">Action</th></tr>
              </thead>
              <tbody className="divide-y divide-[#e2e8f0] bg-white">
                {pageRows.map((row) => {
                  const isReceived = isRowReceived(row);
                  const key = rowKey(row);
                  const isExpanded = !!expandedRows[key];
                  return (
                    <Fragment key={key}>
                      <tr className={getStatusRowClasses(row.item_status || row.order_status)}>
                        <td className="px-2 py-2"><button className="inline-flex items-center gap-1 text-xs font-black text-[#82C8E5] hover:underline" onClick={() => toggleRow(key)}>{isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />} View</button></td>
                        <td className="px-2 py-2"><OrderTypeBadge type={row.order_type || '-'} /></td><td className="px-2 py-2 font-black text-white">{row.docket_no || '-'}</td><td className="px-2 py-2 text-[#d8e3ee]">{row.invoice_no || '-'}</td><td className="px-2 py-2 font-black text-[#82C8E5]">{row.part_no}</td><td className="px-2 py-2 text-[#d8e3ee]">{row.description || '-'}</td><td className="px-2 py-2 font-black text-white">{row.order_for || '-'}</td>{showCustomerColumn ? <td className="px-2 py-2 text-[#d8e3ee]">{isCustomerOrder(row) ? (row.customer_name || '-') : ''}</td> : null}<td className="px-2 py-2 text-right font-black text-white">{row.billed_qty}</td><td className="px-2 py-2 text-right text-[#d8e3ee]">{row.received_qty}</td><td className="px-2 py-2 text-[#d8e3ee]">{row.final_order_no || row.order_no}</td><td className="px-2 py-2 text-[#d8e3ee]">{row.branch}</td><td className="px-2 py-2"><StatusBadge status={row.item_status || row.order_status} /></td><td className="px-2 py-2 text-right"><button className="font-black text-[#82C8E5] hover:underline disabled:text-[#6D8196] disabled:no-underline" disabled={!!busyId || isReceived} onClick={() => void receiveRow(row)}>{busyId === key ? 'Saving' : isReceived ? 'Received' : 'Receive'}</button></td>
                      </tr>
                      {isExpanded ? <tr><td colSpan={showCustomerColumn ? 14 : 13} className="bg-[#0b1020] px-4 py-3"><div className="grid gap-2 text-xs md:grid-cols-2 xl:grid-cols-4"><div className="rounded-md border border-[#263244] bg-[#111827] p-2"><p className="text-[10px] uppercase text-[#6D8196]">Order Type / No</p><p className="font-black text-white">{row.order_type || '-'} • {row.order_no}</p></div><div className="rounded-md border border-[#263244] bg-[#111827] p-2"><p className="text-[10px] uppercase text-[#6D8196]">Order For</p><p className="font-black text-white">{row.order_for || '-'}</p>{isCustomerOrder(row) ? <p className="mt-1 text-[10px] font-bold text-[#c7d2df]">Customer: {row.customer_name || '-'}</p> : null}<p className="mt-1 text-[10px] font-bold text-[#c7d2df]">Machine: {row.machine_no || '-'}</p></div><div className="rounded-md border border-[#263244] bg-[#111827] p-2"><p className="text-[10px] uppercase text-[#6D8196]">This Row Qty</p><p className="font-black text-white">Ordered {effectiveQty(row)} • Billed {row.billed_qty} • Received {row.received_qty}</p></div><div className="rounded-md border border-[#263244] bg-[#111827] p-2"><p className="text-[10px] uppercase text-[#6D8196]">Transport</p><p className="font-black text-white">{row.transport_name || '-'} • {row.delivery_no || '-'}</p></div><div className="rounded-md border border-[#263244] bg-[#111827] p-2"><p className="text-[10px] uppercase text-[#6D8196]">Billing Date</p><p className="font-black text-white">{row.billing_date || '-'}</p></div><div className="rounded-md border border-[#263244] bg-[#111827] p-2"><p className="text-[10px] uppercase text-[#6D8196]">Received At</p><p className="font-black text-white">{formatDate(row.received_at)}</p></div><div className="rounded-md border border-[#263244] bg-[#111827] p-2"><p className="text-[10px] uppercase text-[#6D8196]">Row Status</p><StatusBadge status={row.item_status || row.order_status} /></div><div className="rounded-md border border-[#263244] bg-[#111827] p-2"><p className="text-[10px] uppercase text-[#6D8196]">Source</p><p className="font-black text-white">{row.source_type === 'billing' ? 'Billing row' : 'Order item row'}</p></div></div></td></tr> : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            <TablePagination page={currentPage} onPageChange={setPage} total={rows.length} />
          </div> : null}
        </div>
      </div>
    </PageCard>
  );
}
