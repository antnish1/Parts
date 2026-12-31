import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { type LucideIcon, Save, Send, X, FilePenLine, PenLine, Calculator, AlertCircle, ClipboardCheck, Info, UserRound, Phone, UsersRound, IdCard, MapPin, FileText, CalendarDays, IndianRupee, Hourglass, MessageSquareText, PenLine as SignatureIcon } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../auth/useAuth';
import { calculateDueDate, createCreditDispatch, formatMoney, type CreditDispatchFormInput } from '../../services/creditDispatch.service';
import { SignaturePad } from './SignaturePad';
import { SalesEmployeeAutocomplete } from './SalesEmployeeAutocomplete';
import './NewCreditDispatchPage.css';

const customerTypes = ['Retailer', 'Customer', 'PO'] as const;
const documentTypes = ['DC', 'Tax Invoice', 'PI'] as const;
const closureOptions = [7, 15, 30] as const;
const today = new Date().toISOString().slice(0, 10);

type FormState = Omit<CreditDispatchFormInput, 'creditAmount'> & { creditAmount: string };

function initialState(branch: string): FormState {
  return {
    branch,
    customerName: '',
    customerType: 'Customer',
    poNumber: '',
    mobileNo: '',
    documentType: 'DC',
    documentNo: '',
    documentDate: today,
    creditAmount: '',
    tentativeClosureDays: 7,
    remarks: '',
    customerSignatureDataUrl: '',
    issuerSignatureDataUrl: '',
  };
}

function Field({ label, children, required = false }: { label: string; children: ReactNode; required?: boolean }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">{required || label.endsWith(" *") ? <>{(label.endsWith(" *") ? label.slice(0, -2) : label)} <span className="text-red-600">*</span></> : label}</span>
      {children}
    </label>
  );
}

const inputClass = 'w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 text-sm font-bold uppercase text-slate-900 outline-none transition placeholder:normal-case placeholder:text-slate-300 focus:border-blue-400 focus:ring-4 focus:ring-blue-100';

export function NewCreditDispatchPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { profile } = useAuth();
  const draftKey = `credit-dispatch-draft:${profile?.id ?? 'guest'}`;
  const [form, setForm] = useState<FormState>(() => initialState(profile?.branch ?? ''));
  const [reviewOpen, setReviewOpen] = useState(false);
  const [poFile, setPoFile] = useState<File | null>(null);
  const [validationIssues, setValidationIssues] = useState<string[]>([]);
  const [checkingSubmit, setCheckingSubmit] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem(draftKey);
    if (saved) {
      try {
        setForm({ ...initialState(profile?.branch ?? ''), ...JSON.parse(saved), customerSignatureDataUrl: '', issuerSignatureDataUrl: '' });
        return;
      } catch {
        localStorage.removeItem(draftKey);
      }
    }
    setForm((current) => ({ ...current, branch: profile?.branch ?? current.branch }));
  }, [draftKey, profile?.branch]);

  useEffect(() => {
    const { customerSignatureDataUrl, issuerSignatureDataUrl, ...safeDraft } = form;
    localStorage.setItem(draftKey, JSON.stringify(safeDraft));
  }, [draftKey, form]);

  const dueDate = useMemo(() => calculateDueDate(form.documentDate, form.tentativeClosureDays), [form.documentDate, form.tentativeClosureDays]);
  const creditAmountNumber = Number(form.creditAmount || 0);

  const createMutation = useMutation({
    mutationFn: () => createCreditDispatch({ ...form, poFile, branch: form.branch.toUpperCase(), customerName: form.customerName.toUpperCase(), documentNo: form.documentNo.toUpperCase(), remarks: form.remarks.toUpperCase(), creditAmount: creditAmountNumber }),
    onSuccess: async () => {
      localStorage.removeItem(draftKey);
      await queryClient.invalidateQueries({ queryKey: ['credit-dispatches'] });
      navigate('/credit-dispatch');
    },
  });

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function validateAll(): string[] {
    const issues: string[] = [];
    if (form.customerType === 'PO' && !form.poNumber?.trim()) issues.push('PO Number: PO Number is required.');
    if (form.customerType === 'PO' && !poFile) issues.push('Attach PO: PO attachment is required.');
    if (!form.customerName.trim()) issues.push('Customer Name: Customer name is required.');
    if (!/^\d{10}$/.test(form.mobileNo.trim())) issues.push('Mobile No.: Enter a valid 10-digit mobile number.');
    if (!form.documentType) issues.push('Document Type: Document type is required.');
    if (!form.documentNo.trim()) issues.push('Document No.: Document number is required.');
    if (!form.documentDate || Number.isNaN(Date.parse(form.documentDate))) issues.push('Document Date: Enter a valid document date.');
    if (!Number.isFinite(creditAmountNumber) || creditAmountNumber <= 0) issues.push('Credit Amount: Amount must be greater than zero.');
    if (!(form.salesEmployeeName ?? '').trim()) issues.push('Sales Employee Name: Sales employee name is required.');
    if (!form.customerSignatureDataUrl) issues.push('Customer Signature: Customer signature is required.');
    if (!form.issuerSignatureDataUrl) issues.push('Issuer Signature: Issuer signature is required.');
    return issues;
  }

  function closeValidation() {
    const first = validationIssues[0]?.split(':')[0];
    setValidationIssues([]);
    if (!first) return;
    window.requestAnimationFrame(() => {
      const labels = Array.from(document.querySelectorAll<HTMLLabelElement>('.credit-dispatch-redesign label'));
      const label = labels.find((node) => node.querySelector('span')?.textContent?.replace('*', '').trim().toLowerCase() === first.toLowerCase());
      const field = label?.querySelector<HTMLElement>('input,select,textarea,[role="combobox"]');
      if (field) { field.scrollIntoView({ block: 'center', behavior: 'smooth' }); field.focus(); }
      else {
        const heading = Array.from(document.querySelectorAll<HTMLElement>('.credit-dispatch-redesign *')).find((node) => node.children.length === 0 && node.textContent?.trim().toLowerCase() === first.toLowerCase());
        heading?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    });
  }

  function submit() {
    if (checkingSubmit || createMutation.isPending) return;
    setCheckingSubmit(true);
    const issues = validateAll();
    if (issues.length) setValidationIssues(issues);
    else setReviewOpen(true);
    window.requestAnimationFrame(() => setCheckingSubmit(false));
  }

  function confirmSubmit() {
    if (createMutation.isPending) return;
    const issues = validateAll();
    if (issues.length) { setReviewOpen(false); setValidationIssues(issues); return; }
    createMutation.mutate();
  }

  return (
    <div className="credit-dispatch-redesign mx-auto w-full max-w-none pb-4">
      <section className="cd-hero rounded-[1.5rem] border border-slate-200 bg-white px-3 py-2 shadow-sm">
        <div className="cd-hero-row flex w-full items-center justify-between gap-3">
          <div className="cd-hero-identity flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
            <FilePenLine className="h-5 w-5 text-amber-400" /><p className="cd-hero-title text-sm font-black text-slate-900 dark:text-slate-100">Credit Dispatch</p>
            <span className="rounded-full border border-blue-100 bg-blue-50 px-3 py-1 text-[11px] font-black uppercase tracking-wide text-blue-700 dark:border-slate-600 dark:bg-slate-800 dark:text-yellow-300">{profile?.branch ?? 'Unassigned'}</span>
          </div>
          <div className="cd-hero-amount flex shrink-0 items-center gap-2 rounded-xl bg-slate-950 px-3 py-2 text-white">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-blue-200">Amount</p>
            <p className="text-lg font-black">{formatMoney(creditAmountNumber)}</p>
          </div>
        </div>
      </section>

      <section className="cd-panel cd-unified mt-0">

          <div className="cd-subsection">
            <div className="cd-panel-heading mb-3 flex items-center gap-2">
              
              <div>
                <h2 className="text-lg font-black text-slate-950">Customer &amp; Employee Details</h2>
                
              </div>
            </div>
            <div className="credit-dispatch-customer-grid" >
              <Field label="Customer Name"><input className={`${inputClass} cd-customer-name-input`} value={form.customerName} onChange={(event) => update('customerName', event.target.value.toUpperCase())} placeholder="Enter customer name" /></Field>
              <Field label="Mobile No."><input className={inputClass} inputMode="numeric" maxLength={10} value={form.mobileNo} onChange={(event) => update('mobileNo', event.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="10 digit mobile no." /></Field>
              <Field label="Customer Type"><select className={inputClass} value={form.customerType} onChange={(event) => update('customerType', event.target.value as FormState['customerType'])}>{customerTypes.map((item) => <option key={item} value={item}>{item === 'PO' ? 'PO/MAJOR ACCOUNT' : item}</option>)}</select></Field>
              {form.customerType === 'PO' ? <Field label="PO Number *"><input className={inputClass} value={form.poNumber ?? ''} onChange={(event) => update('poNumber', event.target.value.toUpperCase())} placeholder="Enter PO number" required /></Field> : null}
              {form.customerType === 'PO' ? <Field label="Attach PO *"><input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp" className={`${inputClass} credit-dispatch-attach-po !bg-white !shadow-none !ring-0 focus:!bg-white focus:!ring-0`} style={{ backgroundColor: '#fff', backgroundImage: 'none', boxShadow: 'none' }} onChange={(event) => setPoFile(event.target.files?.[0] ?? null)} aria-required="true" /></Field> : null}
              <Field label="Branch"><input className={`${inputClass} bg-slate-50`} value={form.branch} readOnly /></Field>
              <Field label="Sales Employee Name *"><SalesEmployeeAutocomplete inputClassName={inputClass} value={form.salesEmployeeName ?? ''} onChange={(value) => update('salesEmployeeName', value)} /></Field>
            </div>
          </div>
          <div className="cd-subsection">
            <div className="cd-panel-heading mb-2 flex items-center gap-2">
              
              <div>
                <h2 className="text-lg font-black text-slate-950">Document &amp; Amount Details</h2>
                
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 xl:grid-cols-6">
              <Field label="Document Type"><select className={inputClass} value={form.documentType} onChange={(event) => update('documentType', event.target.value as FormState['documentType'])}>{documentTypes.map((item) => <option key={item} value={item}>{item}</option>)}</select></Field>
              <Field label="Document No."><input className={inputClass} value={form.documentNo} onChange={(event) => update('documentNo', event.target.value.toUpperCase())} placeholder="DC / Invoice / PI number" /></Field>
              <Field label="Document Date"><input className={inputClass} type="date" value={form.documentDate} onChange={(event) => update('documentDate', event.target.value)} /></Field>
              <Field label="Credit Amount"><input className={inputClass} type="number" min="0" inputMode="decimal" value={form.creditAmount} onChange={(event) => update('creditAmount', event.target.value)} placeholder="0" /></Field>
              <Field label="Tentative Closure"><select className={inputClass} value={form.tentativeClosureDays} onChange={(event) => update('tentativeClosureDays', Number(event.target.value) as FormState['tentativeClosureDays'])}>{closureOptions.map((days) => <option key={days} value={days}>Within {days} Days</option>)}</select></Field>
              <Field label="Due Date"><input className={`${inputClass} bg-slate-50`} value={dueDate} readOnly /></Field>
              <div className="sm:col-span-3 xl:col-span-6"><Field label="Remarks"><textarea className={`${inputClass} min-h-16 resize-y`} value={form.remarks} onChange={(event) => update('remarks', event.target.value.toUpperCase())} placeholder="Optional remarks" /></Field></div>
            </div>
          </div>

      <div className="cd-subsection cd-signatures"><div className="cd-panel-heading"><PenLine className="h-5 w-5" /><h2>Signatures &amp; Consent</h2></div><div className="grid gap-3 lg:grid-cols-2 [&_canvas]:!h-32">
            <SignaturePad title="Customer Signature" subtitle="Customer acceptance" agreement="I confirm receipt of goods/document on credit and agree to clear the pending amount within the selected closure period." value={form.customerSignatureDataUrl} onChange={(value) => update('customerSignatureDataUrl', value)} />
            <SignaturePad title="Issuer Signature" subtitle="Issuing official confirmation" agreement="I confirm that this credit dispatch entry is correct and submitted for Accounts approval first." value={form.issuerSignatureDataUrl} onChange={(value) => update('issuerSignatureDataUrl', value)} />
      </div></div>
      </section>

      <div className="cd-footer mt-3 w-full rounded-xl border border-slate-200/60 bg-transparent px-2 py-2 dark:border-slate-700/60">
        <div className="mx-auto flex w-full items-center justify-between gap-3">
          <span className="cd-total"><Calculator className="h-6 w-6" /> Total: {formatMoney(creditAmountNumber)}</span>
          <div className="hidden items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 sm:flex"><Save className="h-4 w-4" />Draft auto-saved on this device</div>
          <div className="flex shrink-0 items-center gap-2">
            <Button type="button" variant="secondary" onClick={() => navigate('/credit-dispatch')} disabled={createMutation.isPending}>Cancel</Button>
          <Button type="button" onClick={submit} disabled={createMutation.isPending || checkingSubmit}><Send className="h-4 w-4" />{createMutation.isPending ? 'Submitting...' : checkingSubmit ? 'Checking...' : 'Submit Dispatch'}</Button>
          </div>
        </div>
      </div>
      {validationIssues.length > 0 ? createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-900/55 p-3">
          <section role="alertdialog" aria-modal="true" aria-labelledby="credit-validation-title" aria-describedby="credit-validation-description" className="w-full max-w-[320px] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex flex-col items-center px-4 pb-3 pt-4 text-center">
              <div className="mb-2 flex h-9 w-9 items-center justify-center rounded-full bg-orange-50"><AlertCircle className="h-5 w-5 text-orange-500" /></div>
              <h2 id="credit-validation-title" className="text-base font-bold text-[#193454]">Check details</h2>
              <p id="credit-validation-description" className="mt-1 text-xs text-slate-500">Please correct the following fields.</p>
            </div>
            <ul className="mx-3 mb-3 max-h-40 space-y-1 overflow-y-auto rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{validationIssues.map((issue) => <li key={issue}>• {issue}</li>)}</ul>
            <div className="border-t border-slate-100 px-3 py-3"><button type="button" autoFocus onClick={closeValidation} className="w-full rounded-lg bg-[#193C69] px-3 py-2 text-sm font-semibold text-white transition hover:bg-[#244e83] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#193C69]">OK</button></div>
          </section>
        </div>,
        document.body
      ) : null}
      {reviewOpen ? createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-[2px] sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget && !createMutation.isPending) setReviewOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="credit-review-title" className="max-h-[92dvh] w-full max-w-[900px] overflow-y-auto rounded-[22px] border border-slate-200 bg-white shadow-2xl">
            <header className="flex items-center justify-between gap-3 border-b border-teal-300 px-4 py-3 sm:px-5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cyan-100 text-teal-700"><ClipboardCheck className="h-5 w-5" /></span>
                <span className="h-9 w-[3px] rounded-full bg-teal-600" aria-hidden="true" />
                <h2 id="credit-review-title" className="text-base font-semibold text-slate-950 sm:text-lg">Review Credit Dispatch</h2>
              </div>
              <button type="button" aria-label="Close review" disabled={createMutation.isPending} onClick={() => setReviewOpen(false)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 disabled:opacity-50"><X className="h-5 w-5" /></button>
            </header>
            <div className="space-y-3 px-4 py-3 sm:px-5">
              <p className="flex items-center gap-2 rounded-lg border border-cyan-200 bg-cyan-50 px-3 py-2 text-xs font-medium text-slate-800"><Info className="h-4 w-4 shrink-0 text-teal-700" />Verify the details before sending to Accounts for approval.</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {([
                  ['Customer', form.customerName, UserRound],
                  ['Mobile', form.mobileNo, Phone],
                  ['Customer Type', form.customerType, UsersRound],
                  ...(form.customerType === 'PO' ? [['PO Number', form.poNumber ?? '', FileText], ['Attached PO', poFile?.name ?? 'Missing', FileText]] as Array<[string, string, LucideIcon]> : []),
                  ['Sales Employee', form.salesEmployeeName ?? '—', IdCard],
                  ['Branch', form.branch, MapPin],
                  ['Document', `${form.documentType} • ${form.documentNo}`, FileText],
                  ['Document Date', form.documentDate, CalendarDays],
                  ['Credit Amount', formatMoney(creditAmountNumber), IndianRupee],
                  ['Closure', `Within ${form.tentativeClosureDays} Days`, Hourglass],
                  ['Due Date', dueDate, CalendarDays],
                  ['Remarks', form.remarks || '—', MessageSquareText],
                  ['Customer Signature', form.customerSignatureDataUrl ? 'Signed' : 'Missing', SignatureIcon],
                  ['Issuer Signature', form.issuerSignatureDataUrl ? 'Signed' : 'Missing', SignatureIcon],
                ] as Array<[string, string, LucideIcon]>).map(([label, value, Icon]) => <div key={label as string} className="flex min-w-0 items-center gap-2.5 rounded-xl border border-cyan-200 bg-white px-3 py-2 shadow-sm">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-cyan-100 text-teal-700"><Icon className="h-[18px] w-[18px]" /></span>
                  <div className="min-w-0"><p className="text-[11px] font-medium text-slate-600">{label}</p><p className="break-words text-sm font-semibold text-slate-950">{value}</p></div>
                </div>)}
              </div>
              <p className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-slate-800"><Info className="h-4 w-4 shrink-0 text-amber-600" />Accounts approval is required before Manager approval.</p>
              {createMutation.error ? <p role="alert" className="text-sm font-semibold text-red-600">{(createMutation.error as Error).message || 'Could not submit credit dispatch.'}</p> : null}
            </div>
            <footer className="flex flex-wrap justify-end gap-2 border-t border-slate-200 px-4 py-3 sm:px-5">
              <button type="button" disabled={createMutation.isPending} onClick={() => setReviewOpen(false)} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#132d57] bg-[linear-gradient(180deg,#47658c_0%,#1b355d_45%,#0b1c39_100%)] px-4 text-xs font-semibold !text-white shadow-[inset_0_1px_1px_rgba(255,255,255,.55),0_3px_6px_rgba(0,0,0,.18)] hover:brightness-110 disabled:opacity-50" style={{color:'#fff',WebkitTextFillColor:'#fff'}}><PenLine className="h-4 w-4" />Edit Details</button>
              <button type="button" disabled={createMutation.isPending} onClick={confirmSubmit} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#007d87] bg-[linear-gradient(180deg,#74e7e5_0%,#00b4bc_45%,#007a85_100%)] px-4 text-xs font-semibold !text-white shadow-[inset_0_1px_1px_rgba(255,255,255,.65),0_3px_6px_rgba(0,0,0,.18)] hover:brightness-110 disabled:opacity-50" style={{color:'#fff',WebkitTextFillColor:'#fff'}}><Send className="h-4 w-4" />{createMutation.isPending ? 'Submitting...' : 'Submit Details'}</button>
            </footer>
          </section>
        </div>
      , document.body) : null}
    </div>
  );
}
