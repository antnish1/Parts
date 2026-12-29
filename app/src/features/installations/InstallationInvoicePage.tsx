import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, FileText, Plus, Search, Upload, X } from 'lucide-react';
import { PageCard } from '../../components/ui/PageCard';
import {
  createInstallationInvoice,
  findPartMasterMatches,
  getInstallationInvoiceDocumentUrl,
  listInstallationInvoices,
  type EquipmentType,
  type PartMasterMatch,
} from '../../services/installations.service';

const today = new Date().toISOString().slice(0, 10);
const norm = (value: string) => value.trim().toUpperCase();
const PAGE_SIZE = 15;

export function InstallationInvoicePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [invoiceDate, setInvoiceDate] = useState(today);
  const [jcbInvoiceNo, setJcbInvoiceNo] = useState('');
  const [partNo, setPartNo] = useState('');
  const [description, setDescription] = useState('');
  const [equipmentType, setEquipmentType] = useState<EquipmentType>('ENGINE');
  const [serialNo, setSerialNo] = useState('');
  const [dbmsNo, setDbmsNo] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [matches, setMatches] = useState<PartMasterMatch[]>([]);
  const [partLoading, setPartLoading] = useState(false);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [invoiceFilter, setInvoiceFilter] = useState<'all' | 'ENGINE' | 'ROCK_BREAKER' | 'pending'>('all');
  const [message, setMessage] = useState('');

  const invoices = useQuery({
    queryKey: ['installation-invoices'],
    queryFn: listInstallationInvoices,
    staleTime: 15000,
    refetchOnWindowFocus: true,
  });

  const saveMutation = useMutation({
    mutationFn: createInstallationInvoice,
    onSuccess: async () => {
      setMessage('Invoice saved successfully.');
      setInvoiceDate(today);
      setJcbInvoiceNo('');
      setPartNo('');
      setDescription('');
      setEquipmentType('ENGINE');
      setSerialNo('');
      setDbmsNo('');
      setFile(null);
      setMatches([]);
      setDropdownOpen(false);
      setExpanded(false);
      await queryClient.invalidateQueries({ queryKey: ['installation-invoices'] });
    },
    onError: (error) => setMessage(error instanceof Error ? error.message : 'Could not save invoice.'),
  });

  async function changePart(value: string) {
    const next = norm(value);
    setPartNo(next);
    setDescription('');
    if (next.length < 2) {
      setMatches([]);
      setDropdownOpen(false);
      return;
    }
    setPartLoading(true);
    setDropdownOpen(true);
    try {
      setMatches(await findPartMasterMatches(next));
    } catch {
      setMatches([]);
    } finally {
      setPartLoading(false);
    }
  }

  function choosePart(match: PartMasterMatch) {
    setPartNo(match.part_no);
    setDescription(match.description);
    setMatches([]);
    setDropdownOpen(false);
  }

  function save() {
    setMessage('');
    if (!invoiceDate || !jcbInvoiceNo.trim() || !partNo.trim() || !description.trim() || !serialNo.trim() || !file) {
      setMessage('Complete Date, JCB Invoice No., Part No., Type, Serial No. and JCB Invoice upload.');
      return;
    }
    saveMutation.mutate({
      invoice_date: invoiceDate,
      jcb_invoice_no: norm(jcbInvoiceNo),
      part_no: norm(partNo),
      description: description.trim(),
      equipment_type: equipmentType,
      serial_no: norm(serialNo),
      dbms_no: norm(dbmsNo),
      file,
    });
  }

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (invoices.data ?? []).filter((row) => (invoiceFilter === 'all' || (invoiceFilter === 'pending' ? !row.installation_id : row.equipment_type === invoiceFilter)) && (!needle || [
      row.jcb_invoice_no,
      row.part_no,
      row.serial_no,
      row.dbms_no,
      row.equipment_type,
    ].some((value) => String(value ?? '').toLowerCase().includes(needle))));
  }, [invoices.data, search, invoiceFilter]);

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saveMutation.isPending) setExpanded(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [expanded, saveMutation.isPending]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const firstRecord = filtered.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0;
  const lastRecord = Math.min(currentPage * PAGE_SIZE, filtered.length);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const dropdown = inputRef.current?.getBoundingClientRect();

  return <div className="invoice-page-header-fix"><style>{`
    .invoice-page-header-fix .pc-page-card > header.pc-page-heading {
      border-bottom: 1px solid #555555 !important;
      border-bottom-color: #555555 !important;
    }
    .invoice-page-header-fix .pc-page-card > header.pc-page-heading::before,
    .invoice-page-header-fix .pc-page-card > header.pc-page-heading::after {
      border-bottom-color: #555555 !important;
    }
    /* Selected invoice filter uses a teal underline in both themes. */
    .invoice-page-header-fix .pc-page-heading .invoice-kpi-tab[aria-current="true"]::after {
      background:#008e8d!important;
      background-color:#008e8d!important;
    }
    /* Compact glossy TYPE pills: retain cyan for Engine, yellow for Rock Breaker. */
    .invoice-page-header-fix .invoice-table-section .invoice-type-badge {
      position:relative;display:inline-flex;align-items:center;justify-content:center;
      min-height:23px;padding:3px 10px;border:1px solid transparent;border-radius:999px;
      color:#fff!important;-webkit-text-fill-color:#fff!important;
      font-size:10px;font-weight:800;line-height:1.2;white-space:nowrap;
      text-shadow:0 1px 1px rgba(0,0,0,.35);
      box-shadow:inset 0 2px 1px rgba(255,255,255,.55),inset 0 -2px 2px rgba(0,0,0,.18),0 2px 3px rgba(0,0,0,.18);
    }
    .invoice-page-header-fix .invoice-table-section .invoice-type-engine {
      border-color:#0896a7;
      background:linear-gradient(180deg,#a5f6f6 0%,#45dce5 28%,#12b7c7 65%,#078b9f 100%);
    }
    .invoice-page-header-fix .invoice-table-section .invoice-type-rock-breaker {
      border-color:#cda10a;
      background:linear-gradient(180deg,#fff3a6 0%,#f8d954 28%,#e6ba16 65%,#ca9600 100%);
    }
    .invoice-page-header-fix .pc-page-heading .invoice-kpi-tabs {
      flex:0 1 auto!important; min-width:0!important; align-items:center!important;
      gap:6px 10px!important; padding:3px 0!important;
    }
    .invoice-page-header-fix .pc-page-heading .invoice-kpi-tab {
      font-size:12px!important; line-height:1.25!important;
      font-weight:700!important; letter-spacing:0!important;
      min-height:36px!important; padding:8px 9px!important;
      overflow:visible!important; flex-shrink:0!important;
    }
    .invoice-page-header-fix .pc-page-heading .invoice-kpi-tab[aria-current="true"]::after {
      bottom:2px!important; left:8px!important; right:8px!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .pc-page-heading .invoice-kpi-tab {
      color:#334155!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .pc-page-heading .invoice-kpi-tab[aria-current="true"] {
      color:#936900!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .pc-page-heading .invoice-kpi-tab span {
      color:#936900!important; font-weight:800!important;
    }
    @media(max-width:1100px) {
      .invoice-page-header-fix .pc-page-heading .invoice-kpi-tabs {gap:4px 6px!important;}
      .invoice-page-header-fix .pc-page-heading .invoice-kpi-tab {font-size:11px!important;padding:7px!important;}
    }
    .invoice-page-header-fix .pc-page-card > header.pc-page-heading button svg {
      flex-shrink: 0;
    }

    .invoice-page-header-fix .pc-page-card[data-page-title="Invoice"] {
      display:flex!important; flex-direction:column!important;
      min-height:calc(100dvh - 180px)!important; padding:0!important;
      overflow:hidden!important; border:1px solid #a88c3b!important;
      border-radius:12px!important; background:#000!important;
    }
    .invoice-page-header-fix .pc-page-card[data-page-title="Invoice"] > .pc-page-heading {
      width:100%!important; margin:0!important; padding:10px 16px!important;
      border:0!important; border-bottom:1px solid #777!important;
      border-radius:0!important; flex:0 0 auto!important;
    }
    .invoice-page-header-fix .pc-page-card[data-page-title="Invoice"] > .pc-page-body {
      display:flex!important; flex-direction:column!important; flex:1 1 auto!important;
      min-height:0!important; margin:0!important; padding:0!important;
      background:#000!important;
    }
    .invoice-page-header-fix .invoice-table-section {
      display:flex!important; flex-direction:column!important; flex:1 1 auto!important;
      min-height:0!important; margin:0!important; border:0!important;
      border-radius:0!important; background:#000!important; color:#f5f5f5!important;
    }
    .invoice-page-header-fix .invoice-table-section > .overflow-x-auto {
      flex:1 1 auto!important; min-height:0!important; background:#000!important;
    }
    .invoice-page-header-fix .invoice-table-section table,
    .invoice-page-header-fix .invoice-table-section tbody,
    .invoice-page-header-fix .invoice-table-section tbody tr,
    .invoice-page-header-fix .invoice-table-section tbody td {
      background-color:#000!important; color:#f5f5f5;
    }
    .invoice-page-header-fix .invoice-pagination-row {
      display:flex!important; flex-direction:row!important; align-items:center!important;
      justify-content:space-between!important; flex-wrap:wrap!important;
      gap:12px!important; margin-top:auto!important; border-top:1px solid #555!important;
      background:#000!important; color:#e5e5e5!important;
    }
    .invoice-page-header-fix .invoice-pagination-count {
      flex:0 1 auto!important; margin:0!important; text-align:left!important;
      color:#e5e5e5!important;
    }
    .invoice-page-header-fix .invoice-pagination-controls {
      display:flex!important; flex:0 0 auto!important; margin-left:auto!important;
      justify-content:flex-end!important;
    }

    /* Keep the record count and navigation in one bottom-anchored footer.
       The footer must not create a second horizontal divider above it. */
    .invoice-page-header-fix .invoice-table-section {
      position:relative!important;
      padding-bottom:52px!important;
    }
    .invoice-page-header-fix .invoice-table-section > .overflow-x-auto {
      min-height:0!important;
    }
    .invoice-page-header-fix .invoice-pagination-row {
      position:absolute!important;
      bottom:0!important;
      left:0!important;
      right:0!important;
      width:100%!important;
      min-height:52px!important;
      margin:0!important;
      padding:8px 12px!important;
      border:0!important;
      border-top:0!important;
      box-shadow:none!important;
      display:flex!important;
      flex-direction:row!important;
      align-items:center!important;
      justify-content:space-between!important;
      flex-wrap:nowrap!important;
      background:#000!important;
    }
    .invoice-page-header-fix .invoice-pagination-count {
      position:static!important;
      display:block!important;
      margin:0!important;
      white-space:nowrap!important;
    }
    .invoice-page-header-fix .invoice-pagination-controls {
      position:static!important;
      display:flex!important;
      margin:0 0 0 auto!important;
      align-items:center!important;
      justify-content:flex-end!important;
    }

    /* Portal-rendered Add Invoice dialog lives under body, outside .pc-app.
       Scope it by the active theme via :has(), without affecting dark mode. */
    body:has(.pc-app[data-theme="light-pro"]) .installation-invoice-dialog {
      background:#fff!important;color:#172033!important;border-color:#d6dee8!important;
    }
    body:has(.pc-app[data-theme="light-pro"]) .installation-invoice-dialog h3 {
      color:#172033!important;
    }
    body:has(.pc-app[data-theme="light-pro"]) .installation-invoice-dialog label,
    body:has(.pc-app[data-theme="light-pro"]) .installation-invoice-dialog > div.text-xs {
      color:#344054!important;
    }
    body:has(.pc-app[data-theme="light-pro"]) .installation-invoice-dialog input:not([type="file"]),
    body:has(.pc-app[data-theme="light-pro"]) .installation-invoice-dialog select {
      background:#fff!important;color:#172033!important;
      -webkit-text-fill-color:#172033!important;border-color:#cbd5e1!important;
      color-scheme:light!important;
    }
    body:has(.pc-app[data-theme="light-pro"]) .installation-invoice-dialog input::placeholder {
      color:#64748b!important;-webkit-text-fill-color:#64748b!important;opacity:1!important;
    }
    body:has(.pc-app[data-theme="light-pro"]) .installation-invoice-dialog button[aria-label="Close Add Invoice"] {
      color:#475569!important;background:transparent!important;
    }
    body:has(.pc-app[data-theme="light-pro"]) .installation-invoice-dialog button[aria-label="Close Add Invoice"]:hover {
      background:#f1f5f9!important;
    }
    body:has(.pc-app[data-theme="light-pro"]) .installation-invoice-dialog button:not([aria-label]):not(.bg-\\[\\#16a34a\\]) {
      color:#334155;
    }
    body:has(.pc-app[data-theme="light-pro"]) .installation-invoice-dialog button.bg-\\[\\#27272a\\] {
      background:#f1f5f9!important;color:#334155!important;border-color:#cbd5e1!important;
    }
    body:has(.pc-app[data-theme="light-pro"]) .installation-invoice-dialog button.bg-\\[\\#16a34a\\] {
      background:#16a34a!important;color:#fff!important;
    }
    /* Upload-only styling: always-dark label and no blue file picker outline. */
    body .installation-invoice-dialog .invoice-upload-label {
      color:#111827!important;
      -webkit-text-fill-color:#111827!important;
    }
    body .installation-invoice-dialog .invoice-upload-control,
    body .installation-invoice-dialog .invoice-upload-control:focus,
    body .installation-invoice-dialog .invoice-upload-control:focus-within {
      outline:none!important;
      box-shadow:none!important;
      border-color:#cbd5e1!important;
    }
    body .installation-invoice-dialog .invoice-upload-control input,
    body .installation-invoice-dialog .invoice-upload-control input:focus,
    body .installation-invoice-dialog .invoice-upload-control input:focus-visible {
      outline:none!important;
      box-shadow:none!important;
      --tw-ring-shadow:0 0 #0000!important;
    }
    /* Compact raised 3D actions: dialog is portalled directly under body. */
    .installation-invoice-dialog .invoice-dialog-action {
      display:inline-flex;
      box-sizing:border-box;
      align-items:center;
      justify-content:center;
      min-height:30px;
      height:30px;
      padding:0 12px;
      border-radius:8px;
      border:1px solid transparent;
      color:#fff!important;
      -webkit-text-fill-color:#fff!important;
      font-size:12px;
      font-weight:700;
      line-height:1;
      white-space:nowrap;
      transition:filter .15s ease,box-shadow .15s ease,transform .15s ease;
    }
    .installation-invoice-dialog .invoice-dialog-cancel {
      border-color:#a91b26;
      background:linear-gradient(180deg,#ffaaa9 0%,#ef5350 24%,#d92d37 52%,#b91c2a 100%);
      box-shadow:inset 0 2px 1px #ffffffa6,inset 0 -1px 1px #7f1723aa,0 2px 0 #8f1823,0 4px 7px #71162155;
    }
    .installation-invoice-dialog .invoice-dialog-save {
      border-color:#087e3d;
      background:linear-gradient(180deg,#9bf3b9 0%,#3ed477 24%,#16a34a 53%,#0c8039 100%);
      box-shadow:inset 0 2px 1px #ffffffb0,inset 0 -1px 1px #065f2daa,0 2px 0 #087536,0 4px 7px #064b2855;
    }
    .installation-invoice-dialog .invoice-dialog-action:hover:not(:disabled) {filter:brightness(1.09);}
    .installation-invoice-dialog .invoice-dialog-action:active:not(:disabled) {
      transform:translateY(2px);
      box-shadow:inset 0 2px 5px #00000055,0 1px 2px #00000033;
    }
    .installation-invoice-dialog .invoice-dialog-action:disabled {cursor:not-allowed;opacity:.5;}
    body:has(.pc-app[data-theme="light-pro"]) .installation-invoice-dialog button.invoice-dialog-action {
      color:#fff!important;
      -webkit-text-fill-color:#fff!important;
    }
    body:has(.pc-app[data-theme="light-pro"]) .installation-invoice-dialog [role="alert"] {
      color:#b45309!important;
    }
    .pc-app[data-theme="light-pro"] .invoice-page-header-fix .pc-page-heading input[aria-label="Search invoices"] {
      border-color:#eab308!important;
    }

    /* Light theme only: the original invoice styles above are dark-mode defaults. */
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .pc-page-card[data-page-title="Invoice"] {
      background:#fff!important;border-color:#d8e0ea!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .pc-page-card[data-page-title="Invoice"] > .pc-page-body,
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .invoice-table-section,
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .invoice-table-section > .overflow-x-auto {
      background:#fff!important;color:#253746!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .invoice-table-section table,
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .invoice-table-section tbody,
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .invoice-table-section tbody td {
      background:transparent!important;color:#334155!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .invoice-table-section tbody tr {
      background:#fff!important;border-bottom:1px solid #e2e8f0!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .invoice-table-section tbody tr:nth-child(even) {
      background:#f8fafc!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .invoice-table-section tbody tr:hover {
      background:#eef6fc!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .invoice-table-section thead {
      background:#eaf0f6!important;color:#334155!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .invoice-table-section tbody td button:not(.rounded-full) {
      color:#075fb8;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .invoice-table-section tbody td button:where(.bg-\\[\\#222222\\]) {
      background:#fff!important;color:#946200!important;border-color:#d9a900!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .invoice-pagination-row {
      background:#fff!important;color:#475569!important;border-top:1px solid #e2e8f0!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .invoice-pagination-count {
      color:#475569!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .invoice-pagination-controls button:not([aria-current="page"]) {
      background:#fff!important;color:#334155!important;border-color:#cbd5e1!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .pc-page-heading input[aria-label="Search invoices"] {
      background:#fff!important;color:#1f2937!important;-webkit-text-fill-color:#1f2937!important;
      border-color:#cbd5e1!important;box-shadow:none!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .pc-page-heading input[aria-label="Search invoices"]::placeholder {
      color:#64748b!important;-webkit-text-fill-color:#64748b!important;opacity:1!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .pc-page-heading input[aria-label="Search invoices"]:focus {
      border-color:#eab308!important;box-shadow:0 0 0 1px #eab308!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .pc-page-heading label > svg {
      color:#64748b!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .pc-page-heading nav[aria-label="Invoice filters"] button:not([aria-current="true"]) {
      color:#475569!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .pc-page-heading nav[aria-label="Invoice filters"] button[aria-current="true"] {
      color:#9a7400!important;
    }

    /* Light Invoice List: white record rows, retain pale-blue header and hover. */
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .invoice-table-section tbody tr,
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .invoice-table-section tbody tr:nth-child(even) {
      background:#fff!important;
    }
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .invoice-table-section tbody tr:hover {
      background:#eef6fc!important;
    }
    /* Light header: white overlay softens the existing machinery texture by 20%. */
    .pc-app:not([data-theme="dark-pro"]) .invoice-page-header-fix .pc-page-card[data-page-title="Invoice"] > .pc-page-heading {
      background-image:linear-gradient(rgba(255,255,255,.20),rgba(255,255,255,.20)),var(--pc-summary-texture)!important;
      background-size:cover!important;
      background-position:center!important;
    }
    /* Compact 32px glossy 3D Add button; preserve its existing yellow. */
    .invoice-page-header-fix .pc-page-heading .invoice-add-glossy {
      position:relative!important;isolation:isolate;overflow:hidden;
      height:32px!important;min-height:32px!important;padding:0 12px!important;
      font-size:12px!important;border-radius:8px!important;
      background:#facc15!important;color:#111111!important;
      border:1px solid #d4a900!important;
      box-shadow:inset 0 2px 1px #ffffffb8,inset 0 -3px 3px #00000029,0 3px 7px #0000002e!important;
      transition:transform .16s ease,box-shadow .16s ease;
    }
    .invoice-page-header-fix .pc-page-heading .invoice-add-glossy::before {
      content:"";position:absolute;pointer-events:none;inset:2px 5px auto;height:42%;
      border-radius:7px 7px 50% 50%;background:linear-gradient(180deg,#ffffff9c,#ffffff09);
    }
    .invoice-page-header-fix .pc-page-heading .invoice-add-glossy:hover {
      transform:translateY(-1px);
      box-shadow:inset 0 2px 1px #ffffffc7,inset 0 -3px 3px #00000024,0 5px 10px #00000035!important;
    }
    .invoice-page-header-fix .pc-page-heading .invoice-add-glossy:active {
      transform:translateY(1px);
      box-shadow:inset 0 2px 4px #00000032,0 1px 2px #00000020!important;
    }
    .invoice-page-header-fix .pc-page-heading .invoice-add-glossy svg {width:14px!important;height:14px!important}
    @media(prefers-reduced-motion:reduce) {
      .invoice-page-header-fix .pc-page-heading .invoice-add-glossy {transition:none!important}
    }
  `}</style><PageCard eyebrow="" title="Invoice" description=""
    headerLeadingAction={<label className="relative block w-full min-w-0 max-w-[340px] lg:w-[340px]">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#facc15]" />
      <input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} aria-label="Search invoices" placeholder="Search Serial" className="h-9 w-full rounded-md border border-[#facc15] bg-[#151515] pl-9 pr-3 text-xs text-white outline-none focus:border-[#facc15] focus:ring-0" />
    </label>}
    headerAction={<>
      <nav aria-label="Invoice filters" className="invoice-kpi-tabs flex flex-wrap items-center gap-x-3 gap-y-2">
        {([
          ['all', 'TOTAL INVOICES', invoices.data?.length],
          ['ENGINE', 'ENGINE PARTS', invoices.data?.filter(row => row.equipment_type === 'ENGINE').length],
          ['ROCK_BREAKER', 'ROCK BREAKERS', invoices.data?.filter(row => row.equipment_type === 'ROCK_BREAKER').length],
          ['pending', 'PENDING REGISTER', invoices.data?.filter(row => !row.installation_id).length],
        ] as const).map(([value, label, count]) => (
          <button key={value} type="button" onClick={() => { setInvoiceFilter(value); setPage(1); }} aria-current={invoiceFilter === value ? 'true' : undefined}
            className={'invoice-kpi-tab relative inline-flex min-h-9 items-center justify-center gap-1.5 whitespace-nowrap border-0 bg-transparent px-2 py-2 text-[12px] font-bold uppercase tracking-normal shadow-none hover:text-[#facc15] ' + (invoiceFilter === value ? 'text-[#facc15] after:absolute after:inset-x-2 after:bottom-[3px] after:h-[2px] after:rounded-full after:bg-[#facc15]' : 'text-[#e5e5e5]')}>
            {label} <span className="invoice-kpi-count-glossy inline-flex h-[25px] min-w-[29px] shrink-0 items-center justify-center rounded-full border border-[#185ba4] px-2 text-[12px] font-bold leading-none !text-white" style={{ background: 'linear-gradient(180deg, #2774c4 0%, #1056a3 52%, #08468e 100%)', color: '#ffffff', boxShadow: 'none', textShadow: 'none' }}>{invoices.isError ? '—' : count ?? '—'}</span>
          </button>
        ))}
      </nav>
      <button type="button" onClick={() => { setMessage(''); setExpanded(true); }} className="invoice-add-glossy inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-[#facc15] px-3 text-xs font-semibold text-[#111111] hover:bg-[#eab308]"><Plus aria-hidden="true" className="h-4 w-4 shrink-0 !text-[#111111]" color="#111111" strokeWidth={2.75} />Add</button>
    </>}>
    {expanded ? createPortal(<div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/75 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !saveMutation.isPending) setExpanded(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="invoice-dialog-title" className="installation-invoice-dialog max-h-[90vh] w-full max-w-[750px] overflow-y-auto rounded-xl border border-[#3f3f46] bg-[#000000] p-5 text-white shadow-2xl">
      <div className="flex items-center justify-between gap-3"><h3 id="invoice-dialog-title" className="text-base font-semibold">Add Invoice</h3><button type="button" aria-label="Close Add Invoice" disabled={saveMutation.isPending} onClick={() => setExpanded(false)} className="rounded-md p-1 text-white hover:bg-[#333]"><X className="h-5 w-5" /></button></div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs font-semibold text-[#d1d5db]">Date *
          <input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} className="mt-1 h-10 w-full rounded-md border border-[#52525b] bg-[#181818] px-3 text-sm text-white" />
        </label>
        <label className="text-xs font-semibold text-[#d1d5db]">JCB Invoice No. *
          <input value={jcbInvoiceNo} onChange={(e) => setJcbInvoiceNo(e.target.value.toUpperCase())} className="mt-1 h-10 w-full rounded-md border border-[#52525b] bg-[#181818] px-3 text-sm text-white uppercase" />
        </label>
        <label className="relative text-xs font-semibold text-[#d1d5db]">Part No. *
          <div className="relative mt-1"><Search className="absolute left-2.5 top-3 h-3.5 w-3.5 text-[#64748b]" /><input ref={inputRef} value={partNo} onFocus={() => partNo.length >= 2 && setDropdownOpen(true)} onChange={(e) => changePart(e.target.value)} placeholder="Start typing part no." className="h-10 w-full rounded-md border border-[#52525b] bg-[#181818] pl-8 pr-2 text-sm text-white placeholder:text-[#a1a1aa] uppercase" /></div>
          {description ? <span className="mt-1 block truncate text-[10px] font-normal text-[#64748b]">{description}</span> : null}
        </label>
        <label className="text-xs font-semibold text-[#d1d5db]">Type *
          <select value={equipmentType} onChange={(e) => setEquipmentType(e.target.value as EquipmentType)} className="mt-1 h-10 w-full rounded-md border border-[#52525b] bg-[#181818] px-3 text-sm text-white">
            <option value="ENGINE">Engine</option>
            <option value="ROCK_BREAKER">Rock Breaker</option>
          </select>
        </label>
        <label className="text-xs font-semibold text-[#d1d5db]">Serial No. *
          <input value={serialNo} onChange={(e) => setSerialNo(e.target.value.toUpperCase())} className="mt-1 h-10 w-full rounded-md border border-[#52525b] bg-[#181818] px-3 text-sm text-white uppercase" />
        </label>
        <label className="text-xs font-semibold text-[#d1d5db]">DBMS No.
          <input value={dbmsNo} onChange={(e) => setDbmsNo(e.target.value.toUpperCase())} className="mt-1 h-10 w-full rounded-md border border-[#52525b] bg-[#181818] px-3 text-sm text-white uppercase" />
        </label>
        <div className="col-span-full min-w-0 text-xs font-semibold text-[#d1d5db]">
          <span className="invoice-upload-label block">JCB Invoice *</span>
          <label className="invoice-upload-control relative mt-1 block w-full cursor-pointer">
            <input
              type="text"
              readOnly
              value={file?.name ?? ''}
              aria-label="Selected JCB invoice file"
              className="h-10 w-full cursor-pointer rounded-lg border border-[#52525b] bg-[#181818] px-3 pr-9 text-sm font-normal text-white"
            />
            <Upload className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-[#0f5fa8]" />
            <input
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>
      </div>
      {message ? <p role="alert" className="mt-3 text-xs text-[#facc15]">{message}</p> : null}
      <div className="mt-5 flex justify-end gap-2"><button type="button" disabled={saveMutation.isPending} onClick={() => setExpanded(false)} className="invoice-dialog-action invoice-dialog-cancel">Cancel</button><button type="button" disabled={saveMutation.isPending} onClick={save} className="invoice-dialog-action invoice-dialog-save disabled:opacity-50">{saveMutation.isPending ? 'Saving…' : 'Save Invoice'}</button></div>
      </section></div>, document.body) : null}

    {dropdownOpen && dropdown ? createPortal(<div style={{ position: 'fixed', left: dropdown.left, top: dropdown.bottom + 4, width: Math.max(dropdown.width, 360), zIndex: 9999 }} className="max-h-72 overflow-y-auto rounded-lg border border-[#b9cee2] bg-white shadow-2xl">
      {partLoading ? <p className="px-3 py-3 text-xs text-[#64748b]">Searching Parts Master…</p> : matches.length ? matches.map((match) => <button type="button" key={match.part_no} onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); choosePart(match); }} onClick={(e) => { e.stopPropagation(); choosePart(match); }} className="block w-full border-b px-3 py-1.5 text-left last:border-0 hover:bg-[#eef7ff]"><strong className="block text-sm text-[#075fb8]">{match.part_no}</strong><span className="mt-0.5 block text-xs text-[#64748b]">{match.description || 'No description'}</span></button>) : <p className="px-3 py-3 text-xs text-[#64748b]">No matching part.</p>}
    </div>, document.body) : null}

    {message ? <p className="mt-3 rounded-md border border-[#d8e0ea] bg-[#f8fafc] px-3 py-1.5 text-xs font-semibold text-[#334155]">{message}</p> : null}

    <section className="invoice-table-section mt-3 overflow-hidden rounded-xl border border-[#d8e0ea] bg-white">
      {invoices.isLoading ? <p className="p-5 text-center text-xs text-[#64748b]">Loading invoice details…</p> : invoices.error ? <p className="p-5 text-center text-xs text-red-700">Could not load invoice details.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[980px] text-left text-xs">
        <thead className="bg-[#eaf0f6] text-[10px] uppercase text-[#334155]"><tr><th className="px-3 py-1.5">Date</th><th className="px-3 py-1.5">JCB Invoice No.</th><th className="px-3 py-1.5">Part No.</th><th className="px-3 py-1.5">Type</th><th className="px-3 py-1.5">Serial No.</th><th className="px-3 py-1.5">DBMS No.</th><th className="px-3 py-1.5">JCB Invoice</th><th className="px-3 py-1.5 text-right">Action</th></tr></thead>
        <tbody>{pageRows.map((row) => <tr key={row.id} className="border-b last:border-0">
          <td className="px-3 py-1.5">{new Date(row.invoice_date).toLocaleDateString('en-IN')}</td>
          <td className="px-3 py-1.5 font-semibold text-[#0f172a]">{row.jcb_invoice_no}</td>
          <td className="px-3 py-1.5 font-semibold text-[#075fb8]">{row.part_no}</td>
          <td className="px-3 py-1.5"><span className={`invoice-type-badge ${row.equipment_type === 'ROCK_BREAKER' ? 'invoice-type-rock-breaker' : 'invoice-type-engine'}`}>{row.equipment_type === 'ROCK_BREAKER' ? 'Rock Breaker' : 'Engine'}</span></td>
          <td className="px-3 py-1.5">{row.serial_no}</td>
          <td className="px-3 py-1.5">{row.dbms_no || '-'}</td>
          <td className="px-3 py-1.5"><button type="button" onClick={async () => window.open(await getInstallationInvoiceDocumentUrl(row.document_path), '_blank', 'noopener,noreferrer')} className="inline-flex items-center gap-1 rounded border border-slate-200 px-1.5 py-0.5 font-semibold text-[#075fb8]"><FileText className="h-3.5 w-3.5" />{row.document_name}</button></td>
          <td className="px-3 py-1.5 text-right">{row.installation_id ? <button type="button" onClick={() => navigate(`/installations/${row.installation_id}`)} className="h-8 rounded-md border border-[#b9cee2] bg-[#eef7ff] px-3 text-[11px] font-semibold text-[#0b4d8a]">Registered</button> : <button type="button" onClick={() => navigate('/installations/new', { state: { sourceInvoiceId: row.id } })} className="h-7 rounded-md border border-[#facc15] bg-[#222222] px-3 text-[11px] font-semibold text-[#facc15] hover:bg-[#333333]">Register</button>}</td>
        </tr>)}</tbody>
      </table>{filtered.length === 0 ? <p className="p-5 text-center text-xs text-[#64748b]">No invoice details found.</p> : null}</div>}
      <div className="invoice-pagination-row flex items-center justify-between gap-3 px-3 py-2.5 text-xs text-[#e5e5e5]">
        <span className="invoice-pagination-count">Showing {firstRecord}–{lastRecord} of {filtered.length} records</span>
        <nav aria-label="Invoice table pagination" className="invoice-pagination-controls flex items-center gap-1">
          <button type="button" aria-label="Previous page" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#555555] bg-[#222222] text-white disabled:cursor-not-allowed disabled:opacity-35"><ChevronLeft className="h-4 w-4" /></button>
          {Array.from({ length: pageCount }, (_, index) => index + 1).filter((number) => pageCount <= 7 || number === 1 || number === pageCount || Math.abs(number - currentPage) <= 1).map((number) => (
            <button key={number} type="button" aria-label={`Page ${number}`} aria-current={currentPage === number ? 'page' : undefined} onClick={() => setPage(number)}
              className={`h-8 min-w-8 rounded px-2 text-xs font-semibold ${currentPage === number ? 'bg-[#facc15] text-[#111111]' : 'border border-[#555555] bg-[#222222] text-white hover:border-[#facc15]'}`}>{number}</button>
          ))}
          <button type="button" aria-label="Next page" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)} className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#555555] bg-[#222222] text-white disabled:cursor-not-allowed disabled:opacity-35"><ChevronRight className="h-4 w-4" /></button>
        </nav>
      </div>
    </section>
  </PageCard></div>;
}
