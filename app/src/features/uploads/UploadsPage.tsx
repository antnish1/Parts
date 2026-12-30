import { UploadFileErrorDialog, isExcelUploadFile } from './UploadFileErrorDialog';
import './UploadsDarkTheme.css';
import { Boxes, FileSpreadsheet, Check, Download, Trash2, Upload } from 'lucide-react';
import { TablePagination } from '../../components/tables/TablePagination';
import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { PageCard } from '../../components/ui/PageCard';
import { uploadInventoryExcel } from '../../services/inventoryUploadWriter';
import { applyStatusReportRows, downloadStatusReportResultExcel, parseStatusReportFile, previewStatusReportRows, type StatusReportResult, type StatusReportRow } from '../../services/statusReport.service';
import { readUploadMeta, saveUploadMeta, uploadProgress, type UploadMeta } from '../../lib/uploadMeta';
import { DealerPriceListUploadSection } from './DealerPriceListUploadSection';

export function UploadsPage() {
  const queryClient = useQueryClient();
  const inventoryInputRef = useRef<HTMLInputElement>(null);
  const statusInputRef = useRef<HTMLInputElement>(null);
  const [inventoryReportDate, setInventoryReportDate] = useState('');
  const [inventoryRequiredOpen, setInventoryRequiredOpen] = useState(false);
  const [statusRequiredOpen, setStatusRequiredOpen] = useState(false);
  const [uploadFileError, setUploadFileError] = useState('');
  const [inventoryFile, setInventoryFile] = useState<File | null>(null);
  const [inventoryMessage, setInventoryMessage] = useState('');
  const [inventoryStep, setInventoryStep] = useState('idle');
  const [isInventoryUploading, setIsInventoryUploading] = useState(false);
  const [inventoryMeta, setInventoryMeta] = useState<UploadMeta | null>(() => readUploadMeta('partsConnectInventoryUploadMeta'));

  const [statusMessage, setStatusMessage] = useState('');
  const [statusResult, setStatusResult] = useState<StatusReportResult | null>(null);
  const [statusStep, setStatusStep] = useState('idle');
  const [isStatusUploading, setIsStatusUploading] = useState(false);
  const [statusRows, setStatusRows] = useState<StatusReportRow[]>([]);
  const [statusParsedCount, setStatusParsedCount] = useState(0);
  const [statusFileName, setStatusFileName] = useState('');
  const [statusMeta, setStatusMeta] = useState<UploadMeta | null>(() => readUploadMeta('partsConnectStatusUploadMeta'));

  const inventoryProgress = uploadProgress(inventoryStep);
  const statusProgress = statusStep === 'preview' ? 100 : uploadProgress(statusStep);

  async function handleInventoryUpload() {
    setInventoryMessage('');
    if (!inventoryFile) { setInventoryMessage('Please select an inventory Excel file.'); return; }
    if (!inventoryReportDate) { setInventoryMessage('Please select inventory report date.'); return; }

    setIsInventoryUploading(true);
    setInventoryStep('reading');
    try {
      setInventoryMessage('Reading and validating inventory file...');
      await new Promise((resolve) => setTimeout(resolve, 80));
      setInventoryStep('server');
      setInventoryMessage('Sending validated inventory rows to server...');
      const result = await uploadInventoryExcel(inventoryFile, inventoryReportDate);
      setInventoryStep('refreshing');
      setInventoryMessage('Refreshing inventory data...');
      const meta: UploadMeta = {
        at: new Date().toISOString(),
        module: 'inventory',
        file: inventoryFile.name,
        reportDate: inventoryReportDate,
        totalRows: result.totalRows,
        validRows: result.validRows,
        failedRows: result.failedRows,
        updatedRows: result.changedRows ?? 0,
        batchId: result.batchId ?? '',
      };
      setInventoryMeta(meta);
      saveUploadMeta('partsConnectInventoryUploadMeta', meta);
      setInventoryFile(null);
      if (inventoryInputRef.current) inventoryInputRef.current.value = '';
      await queryClient.invalidateQueries({ queryKey: ['test-inventory'] });
      setInventoryStep('complete');
      setInventoryMessage(`Inventory upload complete. Total ${result.totalRows}, valid ${result.validRows}, failed ${result.failedRows}, excluded ${result.excludedRows}, staged ${result.stagedRows ?? 0}, changed ${result.changedRows ?? 0}${result.batchId ? `, batch ${result.batchId}` : ''}.`);
    } catch (error) {
      setInventoryStep('failed');
      setInventoryMessage(error instanceof Error ? error.message : 'Inventory upload failed.');
    } finally {
      setIsInventoryUploading(false);
    }
  }

  async function handleStatusPreview(file: File | undefined) {
    if (!file) return;
    if (!isExcelUploadFile(file)) { setUploadFileError('Order Status Upload accepts Excel files (.xlsx or .xls) only.'); if (statusInputRef.current) statusInputRef.current.value = ''; return; }
    setIsStatusUploading(true);
    setStatusStep('reading');
    setStatusMessage('Reading order status Excel file...');
    setStatusResult(null);
    setStatusRows([]);
    setStatusParsedCount(0);
    setStatusFileName(file.name);
    try {
      const rows = await parseStatusReportFile(file);
      setStatusParsedCount(rows.length);
      if (!rows.length) throw new Error('No valid status rows found. Expected columns include Order No, Material No, Billed Qty and Billing Dt.');
      setStatusRows(rows);
      setStatusStep('server');
      setStatusMessage(`Previewing ${rows.length} status row(s) using Order No + Part No matching...`);
      const preview = await previewStatusReportRows(rows);
      setStatusResult(preview);
      setStatusStep('preview');
      setStatusMessage(`Preview ready. Matched ${preview.updated}, skipped ${preview.skipped}, failed ${preview.failed}. No database rows were changed.`);
    } catch (error) {
      setStatusStep('failed');
      setStatusMessage(error instanceof Error ? error.message : 'Order status preview failed.');
    } finally {
      setIsStatusUploading(false);
    }
  }

  async function handleStatusApply() {
    if (!statusRows.length) { setStatusMessage('Please select and preview a status report first.'); return; }
    setIsStatusUploading(true);
    setStatusStep('server');
    setStatusMessage(`Applying ${statusRows.length} previewed status row(s) on server...`);
    try {
      const result = await applyStatusReportRows(statusRows);
      setStatusStep('refreshing');
      setStatusResult(result);
      let reportNote = '';
      try {
        downloadStatusReportResultExcel(result, statusRows, statusFileName || 'status-report.xlsx');
        reportNote = ' Excel report downloaded.';
      } catch (reportError) {
        reportNote = ` Excel report generation failed: ${reportError instanceof Error ? reportError.message : 'unknown error'}.`;
      }
      const meta: UploadMeta = {
        at: new Date().toISOString(),
        module: 'status-report',
        file: statusFileName || 'status-report.xlsx',
        totalRows: result.total,
        updatedRows: result.updated,
        failedRows: result.failed,
        skippedRows: result.skipped,
      };
      setStatusMeta(meta);
      saveUploadMeta('partsConnectStatusUploadMeta', meta);
      setStatusMessage('Refreshing orders...');
      await queryClient.invalidateQueries({ queryKey: ['order-list-paged'] });
      await queryClient.invalidateQueries({ queryKey: ['test-order-view'] });
      setStatusStep('complete');
      setStatusMessage(`Order status upload complete. Billing chunks ${result.inserted}, item rows updated ${result.updated}, skipped ${result.skipped}, failed ${result.failed}.${reportNote}`);
    } catch (error) {
      setStatusStep('failed');
      setStatusMessage(error instanceof Error ? error.message : 'Order status upload failed.');
    } finally {
      setIsStatusUploading(false);
    }
  }

  function handleDownloadStatusReport() {
    if (!statusResult) return;
    try {
      downloadStatusReportResultExcel(statusResult, statusRows, statusFileName || 'status-report.xlsx');
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : 'Excel report generation failed.');
    }
  }

  function clearStatusPreview() {
    if (statusInputRef.current) statusInputRef.current.value = '';
    setStatusRows([]);
    setStatusParsedCount(0);
    setStatusResult(null);
    setStatusFileName('');
    setStatusStep('idle');
    setStatusMessage('');
  }

  const previewRows = statusResult?.previewRows ?? [];
  const [previewPage, setPreviewPage] = useState(1);
  const currentPreviewPage = Math.min(previewPage, Math.max(1, Math.ceil(previewRows.length / 15)));
  const pagedPreview = previewRows.slice((currentPreviewPage - 1) * 15, currentPreviewPage * 15);
  const canApplyStatus = statusRows.length > 0 && !!statusResult?.previewRows && (statusResult?.updated ?? 0) > 0 && !isStatusUploading;
  const canDownloadStatusReport = !!statusResult?.reportRows?.length && !isStatusUploading;

  return (
    <PageCard description="" eyebrow="" title="Uploads" headerAction={<span className="text-xs font-medium text-slate-500">Inventory and order documents</span>}>
      <UploadFileErrorDialog message={uploadFileError} onClose={() => setUploadFileError("")} />
      <div className="uploads-reference grid gap-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <section className="flex h-full min-w-0 flex-col rounded-lg border border-[#dbe4ee] bg-white p-3 shadow-sm">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-3"><p className="text-sm font-bold uppercase text-[#102b4c]"><Boxes className="mr-1 inline h-4 w-4" />Inventory Upload</p><button type="button" aria-expanded={inventoryRequiredOpen} onClick={() => setInventoryRequiredOpen((open) => !open)} className="shrink-0 text-[11px] text-slate-600 hover:underline">{inventoryRequiredOpen ? "▾" : "▸"} Required columns</button></div>

            </div>
            <div className="flex flex-wrap items-center gap-2">{inventoryMeta ? <span className="rounded-full border border-[#d9dee7] px-2.5 py-1 text-[11px] font-black text-[#475569]">Last: {inventoryMeta.reportDate} • {inventoryMeta.validRows ?? 0} valid</span> : null}</div>
          </div>
          {inventoryRequiredOpen ? <div className="mb-2 text-[11px] text-slate-600">Branch/Br Code, Item Code, Item Name, Item Group, UOM, DNP, Closing Balance, Closing Inv Val.</div> : null}
          <div className="grid grid-cols-[minmax(0,138px)_minmax(0,1fr)] items-center gap-2">
            <input type="date" aria-label="Inventory report date" className="h-[38px] w-full min-w-0 rounded-md border border-[#cbd5e1] bg-white px-2 text-xs text-[#0f172a] outline-none focus:border-[#82C8E5]" value={inventoryReportDate} onChange={(event) => setInventoryReportDate(event.target.value)} disabled={isInventoryUploading} />
            <div onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (!isInventoryUploading) { const file = event.dataTransfer.files[0]; if (file && isExcelUploadFile(file)) setInventoryFile(file); else if (file) setUploadFileError("Inventory Upload accepts Excel files (.xlsx or .xls) only."); } }} className="uploads-aqua-file relative flex h-[38px] min-w-0 items-center gap-1.5 px-2 text-xs font-semibold">
              <input ref={inventoryInputRef} id="inventory-upload-file" type="file" accept=".xlsx,.xls" aria-label="Choose inventory Excel file" className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed" onChange={(event) => { const file = event.target.files?.[0]; if (file && !isExcelUploadFile(file)) { setUploadFileError("Inventory Upload accepts Excel files (.xlsx or .xls) only."); event.target.value = ""; return; } setInventoryFile(file ?? null); }} disabled={isInventoryUploading} />
              <span aria-hidden="true" className="uploads-aqua-file-button pointer-events-none shrink-0">Choose File</span>
              <span className="pointer-events-none min-w-0 flex-1 truncate">{inventoryFile?.name || 'No file chosen'}</span>
              {inventoryFile ? <button type="button" className="uploads-primary relative z-10 inline-flex h-[28px] shrink-0 items-center gap-1 rounded bg-[#0866c6] px-2 text-[11px] text-white disabled:opacity-40" disabled={isInventoryUploading} onClick={() => void handleInventoryUpload()}><Upload className="h-3.5 w-3.5" />{isInventoryUploading ? 'Uploading' : 'Upload'}</button> : null}
            </div>
          </div>
          {inventoryFile && !isInventoryUploading ? <button type="button" aria-label="Remove selected inventory file" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline" onClick={() => { setInventoryFile(null); if (inventoryInputRef.current) inventoryInputRef.current.value = ''; }}><Trash2 className="h-3.5 w-3.5" />Remove selected file</button> : null}
          {isInventoryUploading ? <p className="mt-1 text-xs text-slate-600">{inventoryStep}</p> : null}
          {isInventoryUploading ? <div className="mt-2 h-1 overflow-hidden rounded-full bg-[#eef2f6]"><div className="h-full bg-[#1677ff] transition-all" style={{ width: `${inventoryProgress}%` }} /></div> : null}
          {inventoryMessage ? <p className="mt-2 whitespace-pre-wrap text-xs font-semibold text-[#101827]">{inventoryMessage}</p> : null}
          {inventoryMeta ? <p className="mt-1 text-[11px] text-[#6D8196]">Last file: {inventoryMeta.file} • Changed: {inventoryMeta.updatedRows ?? 0} • Batch: {inventoryMeta.batchId || '-'}</p> : null}

        </section>

        <section className="rounded-lg border border-[#dbe4ee] bg-white p-3 shadow-sm">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-3"><p className="text-sm font-bold uppercase text-[#102b4c]"><FileSpreadsheet className="mr-1 inline h-4 w-4" />Order Status Upload</p><button type="button" aria-expanded={statusRequiredOpen} onClick={() => setStatusRequiredOpen((open) => !open)} className="shrink-0 text-[11px] text-slate-600 hover:underline">{statusRequiredOpen ? "▾" : "▸"} Required columns</button></div>

            </div>
            <div className="flex flex-wrap items-center gap-2">
              {statusMeta ? <span className="rounded-full border border-[#d9dee7] px-2.5 py-1 text-[11px] font-black text-[#475569]">Last: {statusMeta.updatedRows ?? 0} updated • {statusMeta.failedRows} failed</span> : null}
              <div className="flex flex-wrap items-center gap-2">
            <button type="button" aria-label="Download report" title="Download report" className="uploads-action rounded-md border border-[#a9c5e1] bg-[#eef6fd] p-2 text-[#124780] disabled:opacity-40" disabled={!canDownloadStatusReport} onClick={handleDownloadStatusReport}><Download className="h-4 w-4" /></button>
            <button type="button" aria-label="Clear order status upload" title="Clear" className="uploads-clear-red rounded-md border border-red-200 bg-red-50 p-2 text-red-700 hover:bg-red-100 disabled:opacity-40" disabled={isStatusUploading || (!statusRows.length && !statusResult && !statusFileName)} onClick={clearStatusPreview}><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          </div>
          {statusRequiredOpen ? <div className="mb-2 text-[11px] text-slate-600">Order No, Material No, Billed Qty, Billing Dt, Bill No, Docket, Transport, Delivery No</div> : null}
          <div className="flex min-w-0 items-center gap-2">
            <div className="min-w-0 flex-1 rounded-md transition-colors" onDragOver={(event) => { if (!isStatusUploading) { event.preventDefault(); event.currentTarget.classList.add('uploads-drop-active'); } }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) event.currentTarget.classList.remove('uploads-drop-active'); }} onDrop={(event) => { event.preventDefault(); event.currentTarget.classList.remove('uploads-drop-active'); if (!isStatusUploading) { const file = event.dataTransfer.files[0]; if (file) void handleStatusPreview(file); } }}><input ref={statusInputRef} type="file" accept=".xlsx,.xls" className="uploads-aqua-file h-[38px] w-full min-w-0 px-2 text-xs outline-none" disabled={isStatusUploading} onChange={(event) => void handleStatusPreview(event.target.files?.[0])} /></div>
            <button className="uploads-action inline-flex h-[38px] shrink-0 items-center justify-center gap-1 rounded-md border border-[#a9c5e1] bg-[#eef6fd] px-2 text-[11px] font-semibold text-[#124780] disabled:opacity-40" disabled={!canApplyStatus} onClick={() => void handleStatusApply()}><Check className="h-4 w-4" />Apply Previewed Rows</button>
          </div>
          {isStatusUploading ? <p className="mt-1 text-xs text-slate-600">{statusStep}</p> : null}
          {isStatusUploading ? <div className="mt-2 h-1 overflow-hidden rounded-full bg-[#eef2f6]"><div className="h-full bg-[#1677ff] transition-all" style={{ width: `${statusProgress}%` }} /></div> : null}
          {statusFileName ? <p className="mt-2 text-[11px] text-[#6D8196]">Selected: {statusFileName} • Parsed rows: {statusParsedCount} • Ready rows: {statusRows.length}</p> : null}
          {statusMessage ? <p className="mt-2 whitespace-pre-wrap text-xs font-semibold text-[#101827]">{statusMessage}</p> : null}
          {statusResult ? <div className="mt-2 grid grid-cols-5 gap-2 text-xs"><p className="text-[#667085]">Total: <b className="text-[#101827]">{statusResult.total}</b></p><p className="text-[#667085]">Chunks: <b className="text-[#101827]">{statusResult.inserted}</b></p><p className="text-[#667085]">Matched: <b className="text-[#101827]">{statusResult.updated}</b></p><p className="text-[#667085]">Skipped: <b className="text-[#101827]">{statusResult.skipped}</b></p><p className="text-[#667085]">Failed: <b className="text-[#101827]">{statusResult.failed}</b></p></div> : null}
          {previewRows.length ? <div className="mt-3 max-h-64 overflow-auto rounded-lg border border-[#d9dee7] bg-[#ffffff] text-[11px]"><table className="w-full min-w-[760px] border-collapse"><thead className="bg-[#092e63] text-left uppercase tracking-[0.08em] !text-white"><tr><th className="px-2 py-2">Result</th><th className="px-2 py-2">Order No</th><th className="px-2 py-2">Part No</th><th className="px-2 py-2">Billed</th><th className="px-2 py-2">Current</th><th className="px-2 py-2">Reason</th></tr></thead><tbody>{pagedPreview.map((row, index) => <tr key={`${row.orderNo}-${row.partNo}-${index}`} className="border-t border-[#edf1f6]"><td className="px-2 py-2 font-black text-[#101827]">{row.status}</td><td className="px-2 py-2">{row.orderNo}</td><td className="px-2 py-2 font-black">{row.partNo}</td><td className="px-2 py-2">{row.billedQty ?? '-'}</td><td className="px-2 py-2">{row.currentRowStatus ?? '-'} {row.currentBilledQty !== undefined ? `• billed ${row.currentBilledQty}` : ''}</td><td className="px-2 py-2">{row.warning || row.reason}</td></tr>)}</tbody></table>{<TablePagination page={currentPreviewPage} onPageChange={setPreviewPage} total={previewRows.length} />}</div> : null}
          {statusResult?.errors.length ? <div className="mt-2 max-h-24 overflow-auto rounded-md border border-[#d9dee7] bg-[#f8fafc] p-2 text-[11px] text-[#475569]">{statusResult.errors.slice(0, 10).map((item) => <p key={item}>{item}</p>)}</div> : null}
        </section>

        <DealerPriceListUploadSection />
      </div>
    </PageCard>
  );
}
