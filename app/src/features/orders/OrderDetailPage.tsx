import './InTransitReferenceModal.css';
import './OrderDetailReference.css';
import { ChangeEvent, Fragment, FormEvent, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { CalendarDays, Check, ChevronDown, ChevronRight, ClipboardList, Link2, Package, Pencil, Paperclip, X } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as XLSX from 'xlsx-js-style';
import { PageCard } from '../../components/ui/PageCard';
import { StatusBadge } from '../../components/tables/StatusBadge';
import { ApprovalOverrideConfirm } from '../../components/ui/ApprovalOverrideConfirm';
import { BlockingActionOverlay } from '../../components/ui/FeedbackModal';
import { useAuth } from '../../auth/useAuth';
import { setTestOrderApproved, setTestOrderManagerApproved, setTestOrderManagerRejected, setTestOrderRejected, updateTestOrderItemQty, resetTestOrderItemQty } from '../../services/testApproval.service';
import { setTestOrderProcessed } from '../../services/testAdmin.service';
import { addTestOrderComment, getTestOrderView } from '../../services/testOrderView.service';
import { formatInventoryReportDate, getCurrentInventoryByBranchParts } from '../../services/testInventoryLookup.service';
import { supabase } from '../../lib/supabase';
import { getInTransitQtyByBranchParts } from '../../services/inTransit.service';
import { getInTransitDetails } from '../../services/inTransit.service';
import { getCommentAttachmentSignedUrl, uploadCommentAttachment } from '../../services/commentAttachment.service';
import { getBilledQty, getEffectiveQty, getEffectiveValue, getPendingQty, getOrderStatusLabel, getResolvedRowStatus, normalizePartNo } from '../../lib/orderLogic';
import type { TestOrder } from '../../services/testData.service';
import { OrderActivityPanel } from './OrderActivityPanel';

function formatMoney(value: number) {
  return `₹${value.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;
}

function formatDate(value: string | null | undefined) {
  if (!value) return '-';
  return new Date(value).toLocaleString('en-IN', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function formatDateOnly(value: string | null | undefined) {
  if (!value) return '-';
  return new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

function formatBytes(value: number) {
  if (!value) return '0 KB';
  if (value < 1024 * 1024) return `${Math.ceil(value / 1024)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

function compactUniqueLabel(values: Array<string | null | undefined>, fallback?: string | null) {
  const unique = [...new Set(values.map((value) => (value || '').trim()).filter(Boolean))];
  if (fallback) return fallback;
  if (unique.length === 0) return '-';
  if (unique.length === 1) return unique[0];
  return `Multiple (${unique.length})`;
}

function summaryValue(value: string | number | null | undefined) {
  return value === null || value === undefined || value === '' ? '-' : String(value);
}

function normalizeWorkflowStatus(value: string) {
  return value.toLowerCase().replace(/[^a-z]/g, '');
}

export function OrderDetailPage() {
  const { orderId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { role, profile } = useAuth();

  const [commentText, setCommentText] = useState('');
  const [commentFile, setCommentFile] = useState<File | null>(null);
  const [commentFileInputKey, setCommentFileInputKey] = useState(0);
  const [commentMessage, setCommentMessage] = useState('');
  const [attachmentMessage, setAttachmentMessage] = useState('');
  const [attachmentBusy, setAttachmentBusy] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [busyAction, setBusyAction] = useState('');
  const [processReference, setProcessReference] = useState('');
  const [showLogs, setShowLogs] = useState(false);
  const [showManagerOverride, setShowManagerOverride] = useState(false);
  const [expandedItems, setExpandedItems] = useState<Record<string, boolean>>({});
  const [editingQtyId, setEditingQtyId] = useState<string | null>(null);
  const [editingQtyValue, setEditingQtyValue] = useState('');
  const [qtySaving, setQtySaving] = useState(false);
  const [selectedInTransit, setSelectedInTransit] = useState<{ partNo: string; qty: number } | null>(null);

  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['test-order-view', orderId], queryFn: () => getTestOrderView(orderId), enabled: !!orderId });
  const inventoryQuery = useQuery({
    queryKey: ['test-order-inventory', data?.order.branch, data?.items.map((item) => item.part_no).join('|')],
    queryFn: () => getCurrentInventoryByBranchParts(data!.order.branch, data!.items.map((item) => item.part_no)),
    enabled: !!data?.order.branch && data.items.length > 0,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const fcvInventoryQuery = useQuery({
    queryKey: ['order-detail-fcv-inventory-v2', data?.items.map(item => item.part_no).join('|')],
    queryFn: async () => {
      const parts = [...new Set(data!.items.map(item => normalizePartNo(item.part_no)).filter(Boolean))];
      const { data: response, error } = await supabase.functions.invoke('diary-part-action', {
        body: { action: 'inventory', partNos: parts },
      });
      if (error) throw error;
      if (!response || response.ok === false || !response.quantities) {
        throw new Error(response?.error || 'FCV inventory lookup failed');
      }
      return response.quantities as Record<string, number | null>;
    },
    enabled: !!data?.items.length,
    staleTime: 0,
    refetchOnMount: 'always',
  });
  const inTransitQuery = useQuery({
    queryKey: ['order-detail-in-transit', data?.order.branch, data?.items.map((item) => item.part_no).join('|')],
    queryFn: () => getInTransitQtyByBranchParts(data!.order.branch, data!.items.map((item) => item.part_no)),
    enabled: !!data?.order.branch && data.items.length > 0,
    staleTime: 0,
  });
  const inTransitDetailsQuery = useQuery({
    queryKey: ['order-detail-in-transit-details', data?.order.branch, selectedInTransit?.partNo],
    queryFn: () => getInTransitDetails(data!.order.branch, selectedInTransit!.partNo),
    enabled: !!data?.order.branch && !!selectedInTransit,
    staleTime: 0,
  });
  const commentMutation = useMutation({
    mutationFn: async () => {
      const comment = await addTestOrderComment(orderId, commentText);
      if (commentFile) await uploadCommentAttachment(orderId, comment.id, commentFile);
      return comment;
    },
    onSuccess: () => {
      setCommentText('');
      setCommentFile(null);
      setCommentFileInputKey((current) => current + 1);
      setCommentMessage('Comment posted.');
      setAttachmentMessage('');
      queryClient.invalidateQueries({ queryKey: ['test-order-view', orderId] });
    },
    onError: (commentError) => setCommentMessage(commentError instanceof Error ? commentError.message : 'Comment failed.'),
  });

  if (isLoading) return <PageCard eyebrow="Orders" title="Order Detail" description="Loading order detail..."><p className="text-xs text-[#667085]">Loading...</p></PageCard>;
  if (error || !data) return <PageCard eyebrow="Orders" title="Order Detail" description="Unable to load order detail."><p className="text-xs text-[#ef6f7b]">Order detail not found.</p></PageCard>;

  const { order, items, events, comments } = data;
  const inventoryMap = inventoryQuery.data?.quantities ?? {};
  const inventoryReportDate = inventoryQuery.data?.reportDate ?? null;
  const inTransitMap = inTransitQuery.data ?? {};
  const status = getOrderStatusLabel({ ...order, items });
  const rawStatus = (order.status || '').toLowerCase();
  const workflowStatusKey = normalizeWorkflowStatus(`${order.status ?? ''} ${order.approval_status ?? ''} ${status ?? ''} ${items.map((item) => getResolvedRowStatus(item)).join(' ')}`);
  const isManagerApprovalWorkflow = workflowStatusKey.includes('pendingmanagerapproval');
  const displayStatus = isManagerApprovalWorkflow ? 'PENDING MANAGER APPROVAL' : status;
  const isPendingWorkflow = workflowStatusKey.includes('pending');
  const isSelectedSuperApprover = role === 'super' && order.approver_id === profile?.id;
  const canApprove = (role === 'developer' || role === 'manager' || role === 'director') && isPendingWorkflow
    || isSelectedSuperApprover && !isManagerApprovalWorkflow && isPendingWorkflow;
  const canAdmin = role === 'developer' || role === 'admin' || role === 'director';
  const canProcess = (canAdmin || role === 'manager') && rawStatus === 'approved';
  const pendingStatuses = new Set(['pending', 'pending_approval', 'pending_super_approval', 'pending_manager_approval']);
  const canEditQty = (['developer', 'manager', 'director'].includes(role ?? '') || isSelectedSuperApprover)
    && pendingStatuses.has((order.status ?? '').toLowerCase().replace(/[\s-]+/g, '_'))
    && pendingStatuses.has((order.approval_status ?? '').toLowerCase().replace(/[\s-]+/g, '_'));
  const isBlockingAction = !!busyAction || commentMutation.isPending || !!attachmentBusy;
  const blockingLabel = busyAction === 'approve' ? 'Approving order' : busyAction === 'reject' ? 'Rejecting order' : busyAction === 'process' ? 'Processing order' : commentMutation.isPending ? 'Posting comment' : attachmentBusy ? 'Opening attachment' : 'Working';

  const displayItems = items.filter((item) => getEffectiveQty(item) > 0);
  const totalQty = items.reduce((sum, item) => sum + getEffectiveQty(item), 0);
  const totalBilled = items.reduce((sum, item) => sum + getBilledQty(item), 0);
  const totalPending = items.reduce((sum, item) => sum + getPendingQty(item), 0);
  const totalValue = items.reduce((sum, item) => sum + getEffectiveValue(item), 0);
  const orderRegDateLabel = compactUniqueLabel(items.map((item) => item.order_reg_date), order.order_reg_date);

  const summaryRows = [
    { label: 'Order Type', value: order.order_type },
    { label: 'Order For', value: order.order_for === 'Customer' ? 'Customer' : 'Stock' },
    { label: 'Branch', value: order.branch },
    { label: 'Call ID', value: order.call_id || '-' },
    { label: 'Machine No', value: order.machine_no || '-' },
    { label: 'Customer', value: order.customer_name || '-' },
    { label: 'Machine Type', value: order.warranty_status || '-' },
    { label: 'Approved By', value: order.approver?.full_name || '-' },
  ];

  async function saveEditedQty(itemId: string) {
    const next = Number(editingQtyValue);
    if (!/^\d+$/.test(editingQtyValue.trim()) || !Number.isSafeInteger(next)) {
      setActionMessage('Enter a valid whole-number quantity.');
      return;
    }
    setQtySaving(true);
    setActionMessage('');
    try {
      await updateTestOrderItemQty(itemId, next);
      setEditingQtyId(null);
      await refetch();
      await queryClient.invalidateQueries({ queryKey: ['test-orders'] });
      await queryClient.invalidateQueries({ queryKey: ['order-list-paged'] });
      setActionMessage('Quantity updated for approval review.');
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : 'Could not update quantity.');
    } finally {
      setQtySaving(false);
    }
  }

  async function deleteItemFromReview(itemId: string) {
    setQtySaving(true);
    setActionMessage('');
    try {
      await updateTestOrderItemQty(itemId, 0);
      setEditingQtyId(null);
      await refetch();
      await queryClient.invalidateQueries({ queryKey: ['test-orders'] });
      await queryClient.invalidateQueries({ queryKey: ['order-list-paged'] });
      setActionMessage('Item removed from this order review.');
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : 'Could not remove item.');
    } finally {
      setQtySaving(false);
    }
  }

  async function clearEditedQty(itemId: string) {
    setQtySaving(true);
    try {
      await resetTestOrderItemQty(itemId);
      setEditingQtyId(null);
      await refetch();
      setActionMessage('Original quantity restored.');
    } catch (error) {
      setActionMessage(error instanceof Error ? error.message : 'Could not restore quantity.');
    } finally {
      setQtySaving(false);
    }
  }

  function toggleItem(itemId: string) {
    setExpandedItems((current) => ({ ...current, [itemId]: !current[itemId] }));
  }

  function needsManagerOverride() {
    if (role !== 'manager' && role !== 'director') return false;
    if (isManagerApprovalWorkflow) return false;
    if ((order.approver?.role === 'manager' || order.approver?.role === 'director') || order.approver_id === profile?.id) return false;
    return true;
  }

  async function runApprovalAction(action: 'approve' | 'reject', confirmedOverride = false) {
    setActionMessage('');
    if (action === 'approve' && !confirmedOverride && needsManagerOverride()) {
      setShowManagerOverride(true);
      return;
    }
    setBusyAction(action);
    try {
      if (action === 'approve') {
        if (role === 'manager' || role === 'director') await setTestOrderManagerApproved(order as unknown as TestOrder);
        else await setTestOrderApproved(order as unknown as TestOrder);
      } else {
        if (role === 'manager' || role === 'director') await setTestOrderManagerRejected(order as unknown as TestOrder);
        else await setTestOrderRejected(order as unknown as TestOrder);
      }
      setActionMessage(`${order.order_no} ${action === 'approve' ? ((role === 'manager' || role === 'director') ? 'approved by manager' : 'sent to manager approval') : 'rejected'}.`);
      setShowManagerOverride(false);
      await refetch();
      await queryClient.invalidateQueries({ queryKey: ['test-orders'] });
      await queryClient.invalidateQueries({ queryKey: ['order-list-paged'] });
    } catch (approvalError) {
      setActionMessage(approvalError instanceof Error ? approvalError.message : 'Approval action failed.');
    } finally {
      setBusyAction('');
    }
  }

  async function runProcessAction() {
    const finalNo = processReference.trim().toUpperCase();
    if (!finalNo) return setActionMessage('DBMS order number is required.');
    setActionMessage('');
    setBusyAction('process');
    try {
      await setTestOrderProcessed(order as unknown as TestOrder, finalNo);
      setProcessReference('');
      setActionMessage(`Order processed with DBMS Order No. ${finalNo}.`);
      await refetch();
      await queryClient.invalidateQueries({ queryKey: ['test-orders'] });
      await queryClient.invalidateQueries({ queryKey: ['order-list-paged'] });
    } catch (adminError) {
      setActionMessage(adminError instanceof Error ? adminError.message : 'Admin action failed.');
    } finally {
      setBusyAction('');
    }
  }

  function handleCommentSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCommentMessage('');
    setAttachmentMessage('');
    commentMutation.mutate();
  }

  function handleCommentFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    setCommentFile(file);
    setAttachmentMessage(file ? `Selected attachment: ${file.name}` : '');
  }

  async function handleAttachmentDownload(attachmentId: string) {
    setAttachmentMessage('');
    setAttachmentBusy(attachmentId);
    try {
      const result = await getCommentAttachmentSignedUrl(attachmentId);
      window.open(result.signedUrl, '_blank', 'noopener,noreferrer');
    } catch (downloadError) {
      setAttachmentMessage(downloadError instanceof Error ? downloadError.message : 'Attachment download failed.');
    } finally {
      setAttachmentBusy('');
    }
  }

  function downloadOrderWorkbook() {
    const orderNo = order.final_order_no || order.order_no;
    const rows: Array<Array<string | number>> = [];
    const merges: XLSX.Range[] = [];

    const addMergedRow = (text: string, startColumn = 0, endColumn = 14) => {
      const row = rows.length;
      const values = Array(15).fill('');
      values[startColumn] = text;
      rows.push(values);
      merges.push({ s: { r: row, c: startColumn }, e: { r: row, c: endColumn } });
      return row;
    };

    const titleRow = addMergedRow('PARTS CONNECT PORTAL');
    const subtitleRow = addMergedRow('Complete Parts Order Details');
    const orderIdRow = addMergedRow(`Order ID: ${orderNo}`);
    rows.push(Array(15).fill(''));

    const summaryHeaderRow = addMergedRow('ORDER SUMMARY');
    const summaryPairs: Array<[string, string | number, string, string | number]> = [
      ['Order Date & Time', formatDate(order.created_at), 'Current Status', displayStatus],
      ['Branch', summaryValue(order.branch), 'Number of Line Items', items.length],
      ['Order Type', summaryValue(order.order_type), 'Order For', String(order.order_for ?? '').toLowerCase() === 'stock' ? 'Stock' : 'Customer'],
      ['Employee Name', summaryValue(order.employee?.full_name || order.employee_name_legacy), 'Call ID', summaryValue(order.call_id)],
      ['Machine No', summaryValue(order.machine_no), 'Machine Type', summaryValue(order.warranty_status)],
      ['Customer', summaryValue(order.customer_name), 'Approved By', summaryValue(order.approved_by_name || order.approved_by_super_name || order.approver?.full_name)],
      ['DBMS Order No', summaryValue(order.final_order_no || order.processing_reference), 'Processed Date', formatDate(order.processed_date)],
      ['Order Registration Date', orderRegDateLabel, 'Order Status', displayStatus],
    ];
    const summaryStartRow = rows.length;
    summaryPairs.forEach(([leftLabel, leftValue, rightLabel, rightValue]) => {
      const row = rows.length;
      rows.push([leftLabel, leftValue, '', '', '', '', '', rightLabel, rightValue, '', '', '', '', '', '']);
      merges.push({ s: { r: row, c: 1 }, e: { r: row, c: 6 } });
      merges.push({ s: { r: row, c: 8 }, e: { r: row, c: 14 } });
    });

    rows.push(Array(15).fill(''));
    const partsHeaderRow = addMergedRow('PARTS DETAILS');
    const partsColumnRow = rows.length;
    rows.push(['Part', 'Description', 'Qty', 'Billed', 'Pending', `Inv ${formatInventoryReportDate(inventoryReportDate)}`, 'FCV INV', 'Value', 'Status', 'Processed', 'Registration Date', 'Bill No', 'Billing Date', 'Transport', 'Docket', 'In Transit']);
    const partsStartRow = rows.length;
    displayItems.forEach((item) => rows.push([
      item.part_no,
      item.description || '-',
      getEffectiveQty(item),
      getBilledQty(item),
      getPendingQty(item),
      inventoryReportDate ? (inventoryMap[normalizePartNo(item.part_no)] ?? 0) : '',
      fcvInventoryQuery.data?.[normalizePartNo(item.part_no)] ?? '',
      getEffectiveValue(item),
      getResolvedRowStatus(item),
      formatDate(order.processed_date),
      item.order_reg_date || orderRegDateLabel,
      item.dbms_invoice_no || (item.billing_chunks.length > 1 ? 'Multiple' : '-'),
      item.dbms_invoice_date || (item.billing_chunks.length > 1 ? 'Multiple' : '-'),
      item.transport_name || (item.billing_chunks.length > 1 ? 'Multiple' : '-'),
      item.docket_no || (item.billing_chunks.length > 1 ? 'Multiple' : '-'),
      item.in_transit_qty ?? item.previous_30d_qty ?? 0,
    ]));
    const partsEndRow = rows.length - 1;

    const totalsStartRow = rows.length;
    rows.push(['TOTALS', '', totalQty, totalBilled, totalPending, '', totalValue, '', '', '', '', '', '', '', items.length]);
    merges.push({ s: { r: totalsStartRow, c: 0 }, e: { r: totalsStartRow, c: 1 } });

    rows.push(Array(15).fill(''));
    const billingHeaderRow = addMergedRow('BILLING & DOCKET DETAILS');
    const billingColumnRow = rows.length;
    rows.push(['Part', 'Description', 'Invoice', 'Billing Date', 'Docket', 'Transport', 'Delivery No', 'Billed Qty', 'Received Qty', 'Received At', 'Status', 'Uploaded', '', '', '']);
    merges.push({ s: { r: billingColumnRow, c: 11 }, e: { r: billingColumnRow, c: 14 } });
    const billingStartRow = rows.length;
    const billingRows = items.flatMap((item) => item.billing_chunks.map((chunk) => [
      item.part_no,
      item.description || '-',
      chunk.invoice_no || '-',
      chunk.billing_date || '-',
      chunk.docket_no || '-',
      chunk.transport_name || '-',
      chunk.delivery_no || '-',
      Number(chunk.billed_qty ?? 0),
      Number(chunk.received_qty ?? 0),
      formatDate(chunk.received_at),
      chunk.raw_status || '-',
      formatDate(chunk.created_at),
      '', '', '',
    ]));
    if (billingRows.length) rows.push(...billingRows);
    else {
      const row = rows.length;
      rows.push(['No billing or docket entries recorded', '', '', '', '', '', '', '', '', '', '', '', '', '', '']);
      merges.push({ s: { r: row, c: 0 }, e: { r: row, c: 14 } });
    }
    const billingEndRow = rows.length - 1;

    rows.push(Array(15).fill(''));
    const historyHeaderRow = addMergedRow('COMMENTS & ORDER ACTIVITY');
    const historyColumnRow = rows.length;
    rows.push(['Type', 'User', 'Details', '', '', '', '', '', '', '', 'Attachments', '', '', 'Date', '']);
    merges.push({ s: { r: historyColumnRow, c: 2 }, e: { r: historyColumnRow, c: 9 } });
    merges.push({ s: { r: historyColumnRow, c: 10 }, e: { r: historyColumnRow, c: 12 } });
    merges.push({ s: { r: historyColumnRow, c: 13 }, e: { r: historyColumnRow, c: 14 } });
    const historyStartRow = rows.length;
    const historyRows = [
      ...comments.map((comment) => ({
        type: 'Comment',
        user: comment.author?.full_name || 'Unknown User',
        details: comment.body || '-',
        attachments: comment.attachments.map((attachment) => attachment.original_file_name).join(', ') || '-',
        date: formatDate(comment.created_at),
      })),
      ...events.map((event) => ({
        type: 'Activity',
        user: '-',
        details: event.notes || [event.old_status, event.new_status].filter(Boolean).join(' → ') || event.event_type.replace(/_/g, ' '),
        attachments: '-',
        date: formatDate(event.created_at),
      })),
    ];
    if (historyRows.length) {
      historyRows.forEach((entry) => {
        const row = rows.length;
        rows.push([entry.type, entry.user, entry.details, '', '', '', '', '', '', '', entry.attachments, '', '', entry.date, '']);
        merges.push({ s: { r: row, c: 2 }, e: { r: row, c: 9 } });
        merges.push({ s: { r: row, c: 10 }, e: { r: row, c: 12 } });
        merges.push({ s: { r: row, c: 13 }, e: { r: row, c: 14 } });
      });
    } else {
      const row = rows.length;
      rows.push(['No comments or activity recorded', '', '', '', '', '', '', '', '', '', '', '', '', '', '']);
      merges.push({ s: { r: row, c: 0 }, e: { r: row, c: 14 } });
    }
    const historyEndRow = rows.length - 1;

    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    worksheet['!merges'] = merges;
    worksheet['!cols'] = [
      { wch: 17 }, { wch: 32 }, { wch: 9 }, { wch: 9 }, { wch: 9 },
      { wch: 14 }, { wch: 20 }, { wch: 18 }, { wch: 19 }, { wch: 18 },
      { wch: 18 }, { wch: 21 }, { wch: 18 }, { wch: 11 }, { wch: 12 },
    ];
    worksheet['!rows'] = rows.map((_, index) => ({ hpt: index === titleRow ? 28 : index === subtitleRow ? 22 : index === orderIdRow ? 18 : index === partsColumnRow || index === billingColumnRow || index === historyColumnRow ? 26 : 20 }));
    worksheet['!freeze'] = { xSplit: 0, ySplit: partsColumnRow + 1 };
    worksheet['!autofilter'] = { ref: `A${partsColumnRow + 1}:O${Math.max(partsColumnRow + 1, partsEndRow + 1)}` };

    const thinBorder = {
      top: { style: 'thin', color: { rgb: 'CBD5E1' } },
      bottom: { style: 'thin', color: { rgb: 'CBD5E1' } },
      left: { style: 'thin', color: { rgb: 'CBD5E1' } },
      right: { style: 'thin', color: { rgb: 'CBD5E1' } },
    };
    const sectionRows = [summaryHeaderRow, partsHeaderRow, billingHeaderRow, historyHeaderRow];

    for (let row = 0; row < rows.length; row += 1) {
      for (let column = 0; column < 15; column += 1) {
        const address = XLSX.utils.encode_cell({ r: row, c: column });
        if (!worksheet[address]) worksheet[address] = { t: 's', v: '' };
        worksheet[address].s = {
          font: { name: 'Calibri', sz: 10, color: { rgb: '0F172A' } },
          alignment: { vertical: 'center', wrapText: true },
        };
      }
    }

    worksheet['A1'].s = { font: { name: 'Calibri', sz: 20, bold: true, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: '0F4C81' } }, alignment: { horizontal: 'center', vertical: 'center' } };
    worksheet['A2'].s = { font: { name: 'Calibri', sz: 14, bold: true, color: { rgb: '0F4C81' } }, fill: { fgColor: { rgb: 'EAF3FB' } }, alignment: { horizontal: 'center', vertical: 'center' } };
    worksheet['A3'].s = { font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: '475569' } }, alignment: { horizontal: 'center', vertical: 'center' } };

    sectionRows.forEach((row) => {
      const address = XLSX.utils.encode_cell({ r: row, c: 0 });
      worksheet[address].s = { font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: '1677B8' } }, alignment: { horizontal: 'left', vertical: 'center' } };
    });

    for (let row = summaryStartRow; row < summaryStartRow + summaryPairs.length; row += 1) {
      [0, 7].forEach((column) => {
        const address = XLSX.utils.encode_cell({ r: row, c: column });
        worksheet[address].s = { font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: '334155' } }, fill: { fgColor: { rgb: 'EAF3FB' } }, border: thinBorder, alignment: { vertical: 'center' } };
      });
      [1, 8].forEach((column) => {
        const address = XLSX.utils.encode_cell({ r: row, c: column });
        worksheet[address].s = { font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: '0F172A' } }, fill: { fgColor: { rgb: 'FFFFFF' } }, border: thinBorder, alignment: { horizontal: 'right', vertical: 'center', wrapText: true } };
      });
    }

    [partsColumnRow, billingColumnRow, historyColumnRow].forEach((row) => {
      for (let column = 0; column < 15; column += 1) {
        const address = XLSX.utils.encode_cell({ r: row, c: column });
        worksheet[address].s = { font: { name: 'Calibri', sz: 9, bold: true, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: '334155' } }, border: thinBorder, alignment: { horizontal: 'center', vertical: 'center', wrapText: true } };
      }
    });

    for (let row = partsStartRow; row <= partsEndRow; row += 1) {
      for (let column = 0; column < 15; column += 1) {
        const address = XLSX.utils.encode_cell({ r: row, c: column });
        worksheet[address].s = { ...worksheet[address].s, fill: { fgColor: { rgb: row % 2 ? 'F8FAFC' : 'FFFFFF' } }, border: thinBorder };
      }
      worksheet[XLSX.utils.encode_cell({ r: row, c: 5 })].z = '₹#,##0.00';
    }

    for (let column = 0; column < 15; column += 1) {
      const address = XLSX.utils.encode_cell({ r: totalsStartRow, c: column });
      worksheet[address].s = { font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: '0F172A' } }, fill: { fgColor: { rgb: 'DDF3E4' } }, border: thinBorder, alignment: { vertical: 'center' } };
    }
    worksheet[XLSX.utils.encode_cell({ r: totalsStartRow, c: 5 })].z = '₹#,##0.00';

    for (let row = billingStartRow; row <= billingEndRow; row += 1) {
      for (let column = 0; column < 15; column += 1) {
        const address = XLSX.utils.encode_cell({ r: row, c: column });
        worksheet[address].s = { ...worksheet[address].s, fill: { fgColor: { rgb: row % 2 ? 'F8FAFC' : 'FFFFFF' } }, border: thinBorder };
      }
    }

    for (let row = historyStartRow; row <= historyEndRow; row += 1) {
      for (let column = 0; column < 15; column += 1) {
        const address = XLSX.utils.encode_cell({ r: row, c: column });
        worksheet[address].s = { ...worksheet[address].s, fill: { fgColor: { rgb: row % 2 ? 'F8FAFC' : 'FFFFFF' } }, border: thinBorder, alignment: { vertical: 'top', wrapText: true } };
      }
    }

    worksheet['!printHeader'] = '&CParts Connect Portal — Order Details';
    worksheet['!printFooter'] = '&LOrder ' + orderNo + '&RPage &P of &N';
    worksheet['!pageSetup'] = { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
    worksheet['!margins'] = { left: 0.25, right: 0.25, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 };

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Order Details');
    XLSX.writeFile(workbook, `${orderNo}-order-details.xlsx`, { cellStyles: true });
  }

  return (
    <PageCard eyebrow="" title="Order Detail" description="Shared order review workspace." headerTitleIcon={<Package size={19} strokeWidth={2.2} />} headerLeadingAction={<div className="order-detail-hero-meta"><span className="order-detail-hero-date"><CalendarDays size={17} />{formatDate(order.created_at)}</span><span className="order-detail-hero-number"><Link2 size={17} />{order.final_order_no || order.order_no}</span></div>} headerAction={<div className="order-detail-header-utilities no-print">
      {canApprove ? <button type="button" className="order-detail-approve" disabled={isBlockingAction} onClick={() => void runApprovalAction('approve')}><Check size={16} /> Approve</button> : null}
      {canProcess ? <input aria-label="DBMS Order No." className="order-detail-process-reference" placeholder="DBMS Order No." value={processReference} onChange={(event) => setProcessReference(event.target.value)} disabled={isBlockingAction} /> : null}
      {canProcess ? <button type="button" className="order-detail-process" disabled={isBlockingAction} onClick={() => void runProcessAction()}>{busyAction === 'process' ? 'Processing' : 'Process'}</button> : null}
      {canApprove ? <button type="button" className="order-detail-reject" disabled={isBlockingAction} onClick={() => void runApprovalAction('reject')}><X size={16} /> Reject</button> : null}
      {(role === 'manager' || role === 'director' || role === 'developer') ? <button type="button" className="order-detail-correct" disabled={isBlockingAction} onClick={() => navigate(`/orders/${orderId}/correct`)}><Pencil className="h-4 w-4" /> Correct Data</button> : null}
      <button type="button" disabled={isBlockingAction} className="order-detail-download" onClick={downloadOrderWorkbook}>Download</button>
      <button type="button" disabled={isBlockingAction} className="order-detail-print" onClick={() => window.print()}>Print</button>
      <button type="button" disabled={isBlockingAction} className="order-detail-comment" onClick={() => { setShowLogs(false); window.requestAnimationFrame(() => { const input = document.querySelector<HTMLInputElement>('#order-comments-panel input[placeholder="Add comment for this order"]'); const target = input ?? document.getElementById('order-comments'); target?.scrollIntoView({ behavior: 'smooth', block: 'center' }); input?.focus({ preventScroll: true }); }); }}>Comment</button>
      <button type="button" disabled={isBlockingAction} className="order-detail-back" onClick={() => navigate(-1)}>Back</button>
    </div>}>
      <BlockingActionOverlay show={isBlockingAction} label={blockingLabel} />


      {actionMessage ? <p className="no-print mb-2 rounded-md border border-[#d9dee7] bg-[#f8fbff] px-3 py-2 text-xs font-medium text-[#344054]">{actionMessage}</p> : null}

      <article id="order-print-document" className="order-print-document" aria-label="Printable order document">
        <header className="print-doc-header">
          <div className="print-brand-block">
            <div className="print-logo-mark">PC</div>
            <div><div className="print-brand">Parts Connect Portal</div><div className="print-subtitle">Internal Parts Order &amp; Approval Document</div></div>
          </div>
          <div><div className="print-title">Parts Order Details</div><div className="print-order-id">Order ID: {order.final_order_no || order.order_no}</div></div>
        </header>

        <div className="print-top-facts">
          <div className="print-fact"><strong>Order Date &amp; Time</strong><span>{formatDate(order.created_at)}</span></div>
          <div className="print-fact"><strong>Branch</strong><span>{summaryValue(order.branch)}</span></div>
          <div className="print-fact"><strong>Current Status</strong><span>{displayStatus}</span></div>
          <div className="print-fact"><strong>Line Items</strong><span>{items.length}</span></div>
        </div>

        <h2 className="print-section-title">Order Summary</h2>
        <div className="print-summary-grid">
          <div className="print-summary-row"><strong>Order Type:</strong><span>{summaryValue(order.order_type)}</span></div>
          <div className="print-summary-row"><strong>Order For:</strong><span>{order.order_for === 'Customer' ? 'Customer' : summaryValue(order.order_for)}</span></div>
          <div className="print-summary-row"><strong>Branch:</strong><span>{summaryValue(order.branch)}</span></div>
          <div className="print-summary-row"><strong>Employee Name:</strong><span>{summaryValue(order.employee?.full_name)}</span></div>
          <div className="print-summary-row"><strong>Call ID:</strong><span>{summaryValue(order.call_id)}</span></div>
          <div className="print-summary-row"><strong>Status:</strong><span>{displayStatus}</span></div>
          <div className="print-summary-row"><strong>Machine No:</strong><span>{summaryValue(order.machine_no)}</span></div>
          <div className="print-summary-row"><strong>Customer:</strong><span>{summaryValue(order.customer_name)}</span></div>
          <div className="print-summary-row"><strong>Machine Type:</strong><span>{summaryValue(order.warranty_status)}</span></div>
          <div className="print-summary-row"><strong>Approved By:</strong><span>{summaryValue(order.approver?.full_name)}</span></div>
          <div className="print-summary-row"><strong>DBMS Order No:</strong><span>{summaryValue(order.final_order_no || order.processing_reference)}</span></div>
          <div className="print-summary-row"><strong>Processed Date:</strong><span>{formatDate(order.processed_date)}</span></div>
        </div>

        <h2 className="print-section-title">Parts Details</h2>
        <table className="print-table">
          <thead><tr><th>Part</th><th>Description</th><th>Qty</th><th>Billed</th><th>Pending</th><th>Value</th><th>Status</th><th>Processed</th><th>Reg Dt</th><th>Bill No</th><th>Billing Dt</th><th>Transport</th><th>Docket</th></tr></thead>
          <tbody>
            {displayItems.map((item) => (
              <Fragment key={`print-item-${item.id}`}>
                <tr>
                  <td>{item.part_no}</td><td>{item.description || '-'}</td>
                  <td className="print-num">{getEffectiveQty(item)}</td><td className="print-num">{getBilledQty(item)}</td><td className="print-num">{getPendingQty(item)}</td>
                  <td className="print-num">{formatMoney(getEffectiveValue(item))}</td><td>{getResolvedRowStatus(item)}</td><td>{formatDate(order.processed_date)}</td>
                  <td>{item.order_reg_date || orderRegDateLabel}</td><td>{item.dbms_invoice_no || (item.billing_chunks.length > 1 ? 'Multiple' : '-')}</td>
                  <td>{item.dbms_invoice_date || (item.billing_chunks.length > 1 ? 'Multiple' : '-')}</td><td>{item.transport_name || (item.billing_chunks.length > 1 ? 'Multiple' : '-')}</td>
                  <td>{item.docket_no || (item.billing_chunks.length > 1 ? 'Multiple' : '-')}</td>
                </tr>
                {item.billing_chunks.length > 1 ? item.billing_chunks.map((chunk) => (
                  <tr className="print-chunk-row" key={`print-chunk-${chunk.id}`}>
                    <td>↳ {item.part_no}</td><td>Billing chunk</td><td>-</td><td className="print-num">{Number(chunk.billed_qty ?? 0)}</td><td>-</td><td>-</td>
                    <td>{chunk.raw_status || '-'}</td><td>{formatDate(chunk.created_at)}</td><td>{chunk.order_reg_date || '-'}</td><td>{chunk.invoice_no || '-'}</td>
                    <td>{chunk.billing_date || '-'}</td><td>{chunk.transport_name || '-'}</td><td>{chunk.docket_no || '-'}</td>
                  </tr>
                )) : null}
              </Fragment>
            ))}
          </tbody>
        </table>

        <div className="print-totals">
          <div className="print-total"><span>Total Qty</span><strong>{totalQty}</strong></div>
          <div className="print-total"><span>Total Billed Qty</span><strong>{totalBilled}</strong></div>
          <div className="print-total"><span>Total Pending Qty</span><strong>{totalPending}</strong></div>
          <div className="print-total"><span>Total Value</span><strong>{formatMoney(totalValue)}</strong></div>
          <div className="print-total"><span>Number of line items</span><strong>{items.length}</strong></div>
        </div>

        <h2 className="print-section-title">Comments &amp; Order Activity</h2>
        <div className="print-history-list">
          {comments.map((comment) => (
            <div className="print-history-row" key={`print-comment-${comment.id}`}>
              <strong>{comment.author?.full_name || 'Unknown User'}</strong><span> — {comment.body || '-'}</span>
              <small>{formatDate(comment.created_at)}{comment.attachments.length ? ` • Attachments: ${comment.attachments.map((attachment) => attachment.original_file_name).join(', ')}` : ''}</small>
            </div>
          ))}
          {events.map((event) => (
            <div className="print-history-row" key={`print-event-${event.id}`}>
              <strong>{event.event_type.replace(/_/g, ' ')}</strong><span> — {event.notes || [event.old_status, event.new_status].filter(Boolean).join(' → ') || '-'}</span>
              <small>{formatDate(event.created_at)}</small>
            </div>
          ))}
          {!comments.length && !events.length ? <div className="print-history-row">No comments or activity recorded.</div> : null}
        </div>
      </article>

      <div className="order-detail-reference-layout order-detail-ref-redesign">
        <div className="order-detail-group order-detail-group-summary">
        <section className="order-detail-summary order-detail-information order-detail-stepped-card">
          <svg className="order-detail-card-outline" aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 1000 200"><path d="M 10 1 H 205 L 229 23 H 990 Q 999 23 999 32 V 190 Q 999 199 990 199 H 10 Q 1 199 1 190 V 10 Q 1 1 10 1 Z" /></svg>
          <div className="order-detail-stepped-heading"><ClipboardList className="order-detail-summary-title-icon" size={18} aria-hidden="true" /><h2 className="order-detail-info-title">Order Summary</h2></div>
          <div className="order-detail-summary-totals"><span>Total Ordered Qty: <strong>{totalQty}</strong></span><span>Total Value: <strong>{formatMoney(totalValue)}</strong></span></div>
          <div className="order-detail-info-grid order-detail-summary-grid">
            {summaryRows.map((row) => (
              <div key={row.label} className="order-detail-summary-field min-w-0">
                <p className="order-detail-summary-label text-[10px] font-medium uppercase"><span className="order-detail-field-dot" aria-hidden="true" />{row.label}</p>
                {<p className={`mt-0.5 text-sm ${row.label === 'Order Type' ? 'order-detail-glossy-value order-detail-glossy-red' : row.label === 'Order For' ? 'order-detail-glossy-value order-detail-glossy-teal' : row.label === 'Machine No' && summaryValue(row.value) !== '-' ? 'order-detail-glossy-value order-detail-glossy-gold' : row.label === 'Approved By' && summaryValue(row.value) !== '-' ? 'order-detail-glossy-value order-detail-glossy-green' : ''}`} title={summaryValue(row.value)}>{summaryValue(row.value)}</p>}
              </div>
            ))}
          </div>
        </section>
        </div>
        <div className="order-detail-group order-detail-group-parts-comments">
      <section className="order-detail-parts order-detail-stepped-card">
          <svg className="order-detail-card-outline" aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 1000 200"><path d="M 10 1 H 178 L 199 20 H 990 Q 999 20 999 30 V 190 Q 999 199 990 199 H 10 Q 1 199 1 190 V 10 Q 1 1 10 1 Z" /></svg>
        <p className="order-detail-stepped-heading mb-2 text-xs font-black uppercase tracking-[0.16em] text-[#0f4c81]"><span className="order-detail-heading-icon" aria-hidden="true"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/><path d="m7.5 5.5 9 5"/></svg></span><span className="order-detail-part-heading-divider" aria-hidden="true" />Part Details · {displayItems.length} {displayItems.length === 1 ? "item" : "items"}</p>
        {inTransitQuery.isError ? <p className="mb-2 rounded-md border border-[#f2c8c8] bg-[#fff7f7] px-2.5 py-1.5 text-[11px] font-semibold text-[#b42318]">In Transit quantity could not be loaded. Refresh the page or contact Developer support.</p> : null}
        {inventoryQuery.isError ? <p className="mb-2 text-[11px] font-semibold text-[#b42318]">Current inventory could not be loaded. Refresh to retry.</p> : null}
        <div className="overflow-hidden rounded-lg border border-[#d9dee7]">
          <table className="w-full min-w-[1540px] border-collapse text-left text-xs">
            <thead data-adaptive-ignore className="bg-[#f3f6fb] text-[10px] uppercase tracking-[0.12em] text-[#344054]">
              <tr><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2">Chunks</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2">Part</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2">Description</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2 text-right">Qty</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2 text-right">Billed</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2 text-right">Pending</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2 text-right" title="Inventory from latest uploaded branch stock report">Inv <span className="block whitespace-nowrap text-[9px] font-medium tracking-normal">{formatInventoryReportDate(inventoryReportDate)}</span></th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2 text-right whitespace-nowrap" title="Total stock across latest reports of all reporting FCV branches">FCV INV</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2 text-center">Value</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2">Status</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2 text-right">In Transit</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2">Processed</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2">Reg Dt</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2">Bill No</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2">Billing Dt</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2">Transport</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2">Docket</th></tr>
            </thead>
            <tbody className="divide-y divide-[#e4e7ec] bg-white">
              {displayItems.map((item) => {
                const inventoryQty = inventoryMap[normalizePartNo(item.part_no)] ?? 0;
                const isExpanded = !!expandedItems[item.id];
                const chunkCount = item.billing_chunks.length;
                const rowDisplayStatus = getResolvedRowStatus(item);
                return (
                  <Fragment key={item.id}>
                    <tr className="hover:bg-[#f8fbff]">
                      <td className="px-2 py-2">
                        {chunkCount ? (
                          <button type="button" className="order-chunk-toggle order-parts-water-pill order-parts-water-green inline-flex items-center gap-1 text-[11px] font-semibold" onClick={() => toggleItem(item.id)}>
                            {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                            {chunkCount}
                          </button>
                        ) : <span className="text-[#94a3b8]">-</span>}
                      </td>
                      <td className="px-2 py-2 font-black text-[#0f4c81]">{item.part_no}</td><td className="px-2 py-2 text-[#0f172a]">{item.description || '-'}</td><td className="px-2 py-2 text-right font-semibold text-[#0f172a]">
                        {canEditQty && editingQtyId === item.id ? (
                          <div className="flex items-center justify-end gap-1">
                            <input aria-label={`Quantity for ${item.part_no}`} type="number" min="0" step="1" value={editingQtyValue} disabled={qtySaving} onChange={(event) => setEditingQtyValue(event.target.value)} className="h-8 w-16 rounded border border-[#94a3b8] px-1 text-right text-xs" />
                            <button type="button" disabled={qtySaving || isBlockingAction} onClick={() => void saveEditedQty(item.id)} className="rounded bg-[#0f5fa8] px-2 py-1 text-xs text-white disabled:opacity-50">Save</button>
                            <button type="button" disabled={qtySaving || isBlockingAction} onClick={() => setEditingQtyId(null)} className="rounded border px-2 py-1 text-xs disabled:opacity-50">Cancel</button>
                            <button type="button" disabled={qtySaving || isBlockingAction} onClick={() => void deleteItemFromReview(item.id)} className="rounded border border-[#f0b7b7] bg-[#fff5f5] px-2 py-1 text-xs font-semibold text-[#b42318] hover:bg-[#ffe8e8] disabled:opacity-50">Delete</button>
                            {item.edited_qty != null ? <button type="button" disabled={qtySaving || isBlockingAction} onClick={() => void clearEditedQty(item.id)} className="text-xs text-[#475569] underline">Reset</button> : null}
                          </div>
                        ) : (
                          <div className="flex items-center justify-end gap-1">
                            <span className="order-parts-water-pill order-parts-water-blue">{getEffectiveQty(item)}</span>
                            {canEditQty ? <button type="button" aria-label={`Edit quantity for ${item.part_no}`} title="Edit quantity before approval" disabled={qtySaving || isBlockingAction} onClick={() => { setEditingQtyId(item.id); setEditingQtyValue(String(getEffectiveQty(item))); }} className="rounded p-1 text-[#0f5fa8] hover:bg-[#eef8ff]"><Pencil className="h-3.5 w-3.5" /></button> : null}
                          </div>
                        )}
                      </td><td className="px-2 py-2 text-right text-[#0f172a]">{getBilledQty(item)}</td><td className="px-2 py-2 text-right font-black text-[#0f4c81]"><span className="order-parts-water-pill order-parts-water-gold">{getPendingQty(item)}</span></td><td className="px-2 py-2 text-right font-semibold text-[#0f172a]">{inventoryQuery.isLoading ? '...' : inventoryQuery.isError || !inventoryReportDate ? '—' : inventoryQty}</td><td className="fcv-inv-qty px-2 py-2 text-right font-semibold text-[#0f172a]">{fcvInventoryQuery.isLoading ? '...' : fcvInventoryQuery.isError ? <span title="FCV inventory lookup failed. Retry by refreshing the page." className="text-amber-400">Error</span> : fcvInventoryQuery.data?.[normalizePartNo(item.part_no)] ?? '—'}</td><td className="px-2 py-2 text-center font-black text-[#0f172a]"><span className="order-parts-water-pill order-parts-water-cyan">{formatMoney(getEffectiveValue(item))}</span></td><td className="px-2 py-2"><span className={`order-parts-water-status order-parts-water-pill ${rowDisplayStatus.toLowerCase().includes("received") ? "order-parts-water-green" : "order-parts-water-purple"}`} title={rowDisplayStatus}>{rowDisplayStatus}</span></td><td className="px-2 py-2 text-center">{inTransitQuery.isLoading ? <span className="text-[#8fa1b5]">...</span> : inTransitQuery.isError ? <span className="font-black text-[#b42318]">—</span> : (inTransitMap[normalizePartNo(item.part_no)] ?? 0) > 0 ? <button type="button" onClick={() => setSelectedInTransit({ partNo: item.part_no, qty: inTransitMap[normalizePartNo(item.part_no)] ?? 0 })} className="order-in-transit-warning-pill inline-flex items-center justify-center gap-1.5 rounded-full border border-[#e7b400] bg-white px-2.5 py-1 text-center text-xs font-bold text-[#111827] transition hover:border-[#d69c00] hover:bg-[#fffdf3] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e7b400]" title="View orders contributing to this In Transit quantity"><span aria-hidden="true" className="text-[13px] leading-none text-[#f59e0b]">⚠</span><span>{inTransitMap[normalizePartNo(item.part_no)] ?? 0}</span></button> : <span className="font-bold text-[#111827]">0</span>}</td><td className="px-2 py-2 text-[#344054]">{order.processed_date || '-'}</td><td className="px-2 py-2 text-[#344054]">{item.order_reg_date || orderRegDateLabel}</td><td className="px-2 py-2 text-[#344054]">{item.dbms_invoice_no || (chunkCount > 1 ? 'Multiple' : '-')}</td><td className="px-2 py-2 text-[#344054]">{item.dbms_invoice_date || (chunkCount > 1 ? 'Multiple' : '-')}</td><td className="px-2 py-2 text-[#344054]">{item.transport_name || (chunkCount > 1 ? 'Multiple' : '-')}</td><td className="px-2 py-2 text-[#344054]">{item.docket_no || (chunkCount > 1 ? 'Multiple' : '-')}</td></tr>
                    {isExpanded ? (
                      <tr>
                        <td colSpan={17} className="bg-[#f8fbff] px-4 py-3">
                          <div className="order-billing-chunks rounded-lg border border-[#008f95] bg-white">
                            <div className="border-b border-[#eef2f6] px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#0f4c81]">Billing / Docket Chunks</div>
                            <table className="w-full min-w-[1180px] border-collapse text-left text-[11px]">
                              <thead data-adaptive-ignore className="bg-[#f8fafc] text-[10px] uppercase tracking-[0.1em] text-[#64748b]"><tr><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2">Invoice</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2">Billing Date</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2">Docket</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2">Transport</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2">Delivery</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2 text-right">Billed Qty</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2 text-right">Received Qty</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2">Received At</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2">Raw Status</th><th data-adaptive-ignore style={{ color: "#243449", WebkitTextFillColor: "#243449" }} className="px-2 py-2">Uploaded</th></tr></thead>
                              <tbody className="divide-y divide-[#eef2f6]">
                                {item.billing_chunks.map((chunk) => (
                                  <tr key={chunk.id}>
                                    <td className="px-2 py-2 text-[#0f172a]">{chunk.invoice_no ? <span className="order-parts-water-pill order-parts-water-cyan">{chunk.invoice_no}</span> : '-'}</td>
                                    <td className="px-2 py-2 text-[#475569]">{chunk.billing_date || '-'}</td>
                                    <td className="px-2 py-2 font-semibold text-[#0f4c81]">{chunk.docket_no ? <span className="order-parts-water-pill order-parts-water-blue">{chunk.docket_no}</span> : '-'}</td>
                                    <td className="px-2 py-2 text-[#475569]">{chunk.transport_name || '-'}</td>
                                    <td className="px-2 py-2 text-[#475569]">{chunk.delivery_no || '-'}</td>
                                    <td className="px-2 py-2 text-right font-semibold text-[#0f172a]"><span className="order-parts-water-pill order-parts-water-blue">{Number(chunk.billed_qty ?? 0)}</span></td><td className="px-2 py-2 text-right font-semibold text-[#0f172a]"><span className="order-parts-water-pill order-parts-water-green">{Number(chunk.received_qty ?? 0)}</span></td><td className="px-2 py-2 text-[#475569]">{chunk.received_at ? formatDate(chunk.received_at) : '-'}</td>
                                    <td className="px-2 py-2 text-[#475569]">{chunk.raw_status ? <span className="order-parts-water-pill order-parts-water-purple">{chunk.raw_status}</span> : '-'}</td>
                                    <td className="px-2 py-2 text-[#475569]">{formatDate(chunk.created_at)}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="mt-4 rounded-xl border border-[#c7d7e5] bg-gradient-to-br from-[#f8fbff] via-white to-[#eef8ff] p-3 shadow-[0_10px_26px_rgba(15,76,129,0.08)]">
          <div className="mb-3 flex items-center justify-between gap-3 border-b border-[#d9e7f2] pb-2"><div><p className="text-[10px] font-black uppercase tracking-[0.18em] text-[#0f4c81]">Order Totals</p><p className="text-[11px] font-semibold text-[#667085]">Separate summary calculated from all part rows</p></div><div className="rounded-full border border-[#82C8E5] bg-white px-3 py-1 text-[10px] font-black uppercase tracking-[0.12em] text-[#0f4c81]">Summary</div></div>
          <div className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[#d9dee7] bg-white px-3 py-2 shadow-sm"><span className="text-[10px] font-black uppercase tracking-[0.12em] text-[#667085]">Total Qty</span><p className="mt-1 text-lg font-black text-[#0f172a]">{totalQty}</p></div>
            <div className="rounded-lg border border-[#d9dee7] bg-white px-3 py-2 shadow-sm"><span className="text-[10px] font-black uppercase tracking-[0.12em] text-[#667085]">Billed Qty</span><p className="mt-1 text-lg font-black text-[#0f172a]">{totalBilled}</p></div>
            <div className="rounded-lg border border-[#d9dee7] bg-white px-3 py-2 shadow-sm"><span className="text-[10px] font-black uppercase tracking-[0.12em] text-[#667085]">Pending Qty</span><p className="mt-1 text-lg font-black text-[#0f4c81]">{totalPending}</p></div>
            <div className="rounded-lg border border-[#d9dee7] bg-white px-3 py-2 shadow-sm"><span className="text-[10px] font-black uppercase tracking-[0.12em] text-[#667085]">Total Value</span><p className="mt-1 text-lg font-black text-[#0f172a]">{formatMoney(totalValue)}</p></div>
          </div>
        </div>
      </section>
      <section id="order-comments" className={`order-detail-comments order-detail-stepped-card${showLogs ? ' order-detail-logs-open' : ''}`}>
          <svg className="order-detail-card-outline" aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 1000 200"><path d="M 10 1 H 205 L 229 23 H 990 Q 999 23 999 32 V 190 Q 999 199 990 199 H 10 Q 1 199 1 190 V 10 Q 1 1 10 1 Z" /></svg>
        <div className="order-detail-stepped-heading mb-2 flex flex-wrap items-center gap-4" role="tablist" aria-label="Order comments and activity">
          <span className="order-detail-heading-icon" aria-hidden="true">▤</span>
          <button type="button" role="tab" aria-selected={!showLogs} aria-controls="order-comments-panel" className={`order-detail-history-tab ${!showLogs ? 'is-active' : ''}`} onClick={() => setShowLogs(false)}>Comments ({comments.length})</button>
          <button type="button" role="tab" aria-selected={showLogs} aria-controls="order-activity-panel" className={`order-detail-history-tab ${showLogs ? 'is-active' : ''}`} onClick={() => setShowLogs(true)}>Activity Logs ({events.length})</button>
          {attachmentMessage && !showLogs ? <p className="text-xs text-[#667085]">{attachmentMessage}</p> : null}
        </div>

        {!showLogs ? <div id="order-comments-panel" role="tabpanel">
        <form onSubmit={handleCommentSubmit} className="order-detail-comment-composer no-print mb-2 flex flex-col gap-2 md:flex-row md:items-center">
          <input className="h-9 flex-1 rounded-md border border-[#d9dee7] bg-white px-3 text-xs text-[#0f172a] outline-none focus:border-[#82C8E5]" placeholder="Add comment for this order" value={commentText} onChange={(event) => setCommentText(event.target.value)} disabled={isBlockingAction} />
          <label className="order-comment-attach inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-full border px-3 text-xs font-black">
            <Paperclip className="h-3.5 w-3.5" />
            Attach
            <input key={commentFileInputKey} type="file" className="hidden" disabled={isBlockingAction} onChange={handleCommentFileChange} />
          </label>
          {commentFile ? (
            <button type="button" className="inline-flex h-9 items-center gap-1 rounded-md border border-[#d9dee7] bg-[#f8fbff] px-2 text-[11px] font-semibold text-[#344054]" onClick={() => { setCommentFile(null); setCommentFileInputKey((current) => current + 1); setAttachmentMessage(''); }} disabled={isBlockingAction}>
              <span className="max-w-[180px] truncate">{commentFile.name}</span><X className="h-3.5 w-3.5" />
            </button>
          ) : null}
          <button type="submit" disabled={isBlockingAction} className="order-comment-post h-8 rounded-full border px-4 text-xs font-black disabled:opacity-50">{commentMutation.isPending ? 'Posting' : 'Post'}</button>
        </form>

        {commentMessage ? <p className="mb-2 text-xs text-[#667085]">{commentMessage}</p> : null}

        <div className="space-y-2">
          {comments.map((comment) => {
            const authorName = comment.author?.full_name || 'Unknown User';
            return (
              <div key={comment.id} className="order-detail-comment-record order-comment-inline-record rounded-xl border border-[#91cdd0] bg-white px-3 py-2 text-xs">
                <div className="order-comment-inline-content flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 md:flex-nowrap">
                  <span className="order-detail-comment-author shrink-0 font-bold text-[#0f172a]">{authorName}</span>
                  <span className="hidden h-5 w-px shrink-0 bg-[#cbd5e1] md:block" aria-hidden="true" />
                  <p className="order-detail-comment-body min-w-0 shrink-0 font-semibold text-[#0f172a]">{comment.body || '-'}</p>
                  {comment.attachments.length ? (
                    <>
                      <span className="hidden h-5 w-px shrink-0 bg-[#cbd5e1] md:block" aria-hidden="true" />
                      <div className="order-comment-inline-attachments no-print flex min-w-0 flex-1 flex-wrap items-center gap-2">
                        {comment.attachments.map((attachment) => (
                          <button key={attachment.id} type="button" className="order-comment-inline-file inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border border-[#82c8cc] bg-white px-2.5 py-1 text-[11px] font-bold text-[#07546b] hover:bg-[#f1fbfb] disabled:opacity-50" disabled={isBlockingAction} onClick={() => void handleAttachmentDownload(attachment.id)} title={attachment.original_file_name}>
                            <Paperclip className="h-3.5 w-3.5 shrink-0" />
                            <span className="min-w-0 truncate">{attachmentBusy === attachment.id ? 'Opening...' : `${attachment.original_file_name} (${formatBytes(attachment.file_size_bytes)})`}</span>
                          </button>
                        ))}
                      </div>
                    </>
                  ) : null}
                  <time className="order-detail-comment-date ml-auto shrink-0 text-[10px] text-[#667085]">{formatDate(comment.created_at)}</time>
                </div>
              </div>
            );
          })}
        </div>

        </div> : null}

        {showLogs ? <div id="order-activity-panel" role="tabpanel" className="mt-3"><OrderActivityPanel events={events} /></div> : null}
      </section>
        </div>
      </div>

      {selectedInTransit ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0f172a]/45 p-4 backdrop-blur-[1px]" role="dialog" aria-modal="true" aria-label="In Transit details" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedInTransit(null); }}>
          <div className="in-transit-reference-modal flex max-h-[calc(100vh-2rem)] w-full max-w-[1100px] flex-col overflow-hidden rounded-[22px] border border-[#d9dee7] bg-white shadow-2xl">
            <div className="flex items-center justify-between gap-4 border-b border-[#e4e7ec] px-7 py-6">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-base text-[#475569]">
                <span className="inline-flex items-center gap-2"><Package className="h-7 w-7 text-[#3987d2]" aria-hidden="true" /> Part No. <strong className="text-[#0f172a]">{selectedInTransit.partNo}</strong></span>
                <span className="hidden h-6 w-px bg-[#cbd5e1] sm:block" />
                <span className="inline-flex items-center gap-2">Qty In Transit <strong data-adaptive-ignore className="in-transit-gloss-pill in-transit-gloss-blue in-transit-qty-pill">{selectedInTransit.qty}</strong></span>
              </div>
              <button type="button" onClick={() => setSelectedInTransit(null)} className="in-transit-close-x inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" aria-label="Close In Transit details"><X className="h-6 w-6" /></button>
            </div>

            <div className="min-h-0 flex-1 overflow-auto px-7 py-6">
              {inTransitDetailsQuery.isLoading ? <p className="py-6 text-center text-sm text-[#64748b]">Loading In Transit details...</p> : null}
              {inTransitDetailsQuery.isError ? <p className="rounded-lg border border-[#f2c8c8] bg-[#fff7f7] px-3 py-2 text-sm font-semibold text-[#b42318]">Unable to load In Transit details. Please refresh and try again.</p> : null}
              {!inTransitDetailsQuery.isLoading && !inTransitDetailsQuery.isError ? (
                <div className="overflow-x-auto rounded-xl border border-[#cbd5e1]">
                  <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                    <thead className="bg-[#e4eefc] text-[11px] uppercase tracking-[0.08em] text-[#334155]">
                      <tr><th className="px-3 py-3">Branch</th><th className="px-3 py-3">Type</th><th className="px-3 py-3">Order No.</th><th className="px-3 py-3">Date</th><th className="px-3 py-3">For</th><th className="px-3 py-3">Status</th><th className="px-3 py-3 text-right">Qty</th></tr>
                    </thead>
                    <tbody className="divide-y divide-[#e4e7ec] bg-white">
                      {(inTransitDetailsQuery.data ?? []).map((detail) => (
                        <tr key={`${detail.order_id}-${detail.order_no ?? ''}-${detail.qty}`} className="hover:bg-[#f8fbff]">
                          <td className="px-3 py-3 font-semibold text-[#1e293b]">{detail.branch || '-'}</td>
                          <td className="px-3 py-3"><span data-adaptive-ignore className="in-transit-gloss-pill in-transit-gloss-blue text-[11px] font-bold uppercase">{detail.order_type || '-'}</span></td>
                          <td className="px-3 py-3"><button type="button" onClick={() => { setSelectedInTransit(null); navigate(`/orders/${detail.order_id}`); }} className="font-bold text-[#0f5fa8] hover:underline">{detail.order_no || '-'}</button></td>
                          <td className="whitespace-nowrap px-3 py-3 text-[#334155]">{formatDateOnly(detail.order_date)}</td>
                          <td className="px-3 py-3 text-[#334155]">{detail.order_for || '-'}</td>
                          <td className="px-3 py-3"><span data-adaptive-ignore className="in-transit-gloss-pill in-transit-gloss-green text-[11px] font-bold uppercase">{detail.status || '-'}</span></td>
                          <td className="px-3 py-3 text-right"><span data-adaptive-ignore className="in-transit-gloss-pill in-transit-gloss-blue in-transit-qty-pill">{detail.qty}</span></td>
                        </tr>
                      ))}
                      {(inTransitDetailsQuery.data ?? []).length === 0 ? <tr><td colSpan={7} className="px-3 py-8 text-center text-sm text-[#64748b]">No active In Transit rows found.</td></tr> : null}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>

            <div className="flex justify-end border-t border-[#e4e7ec] bg-[#f8fafc] px-7 py-5">
              <button type="button" onClick={() => setSelectedInTransit(null)} className="in-transit-footer-close rounded-xl border border-[#cbd5e1] bg-white px-6 py-3 text-sm font-semibold text-[#334155] hover:bg-[#f8fafc]">Close</button>
            </div>
          </div>
        </div>
      ) : null}

      <ApprovalOverrideConfirm open={showManagerOverride} approverName={order.approver?.full_name || 'The selected super approver'} orderNo={order.order_no} busy={busyAction === 'approve'} onCancel={() => setShowManagerOverride(false)} onConfirm={() => void runApprovalAction('approve', true)} />
    </PageCard>
  );
}
