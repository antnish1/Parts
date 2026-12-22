import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ClipboardCheck, IndianRupee, Save, Send, X, FilePenLine, UserRound, PenLine, Calculator } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../auth/useAuth';
import { calculateDueDate, createCreditDispatch, formatMoney, type CreditDispatchFormInput } from '../../services/creditDispatch.service';
import { SignaturePad } from './SignaturePad';
import { SalesEmployeeAutocomplete } from './SalesEmployeeAutocomplete';
import './NewCreditDispatchPage.css';

const customerTypes = ['Major Account', 'Retailer', 'Customer'] as const;
const documentTypes = ['DC', 'Tax Invoice', 'PI'] as const;
const closureOptions = [7, 15, 30] as const;
const today = new Date().toISOString().slice(0, 10);

type FormState = Omit<CreditDispatchFormInput, 'creditAmount'> & { creditAmount: string };

function initialState(branch: string): FormState {
  return {
    branch,
    customerName: '',
    customerType: 'Customer',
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

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">{label}</span>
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
    mutationFn: () => createCreditDispatch({ ...form, branch: form.branch.toUpperCase(), customerName: form.customerName.toUpperCase(), documentNo: form.documentNo.toUpperCase(), remarks: form.remarks.toUpperCase(), creditAmount: creditAmountNumber }),
    onSuccess: async () => {
      localStorage.removeItem(draftKey);
      await queryClient.invalidateQueries({ queryKey: ['credit-dispatches'] });
      navigate('/credit-dispatch');
    },
  });

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function validate(targetStep: number) {
    if (targetStep === 0) {
      if (!form.customerName.trim()) return 'Customer name is required.';
      if (!/^\d{10}$/.test(form.mobileNo.trim())) return 'Enter a valid 10 digit mobile number.';
    }
    if (targetStep === 1) {
      if (!form.documentType || !form.documentNo.trim()) return 'Document type and number are required.';
      if (!form.documentDate) return 'Document date is required.';
      if (!creditAmountNumber || creditAmountNumber <= 0) return 'Credit amount must be greater than zero.';
    }
    if (targetStep === 2) {
      if (!(form.salesEmployeeName ?? '').trim()) return 'Sales employee name is required.';
      if (!form.customerSignatureDataUrl) return 'Customer signature is required.';
      if (!form.issuerSignatureDataUrl) return 'Issuing official signature is required.';
    }
    return '';
  }

  function submit() {
    for (let index = 0; index <= 2; index += 1) {
      const error = validate(index);
      if (error) {
        alert(error);
        return;
      }
    }
    setReviewOpen(true);
  }

  function confirmSubmit() {
    if (createMutation.isPending) return;
    for (let index = 0; index <= 2; index += 1) {
      const error = validate(index);
      if (error) { setReviewOpen(false); alert(error); return; }
    }
    createMutation.mutate();
  }

  return (
    <div className="credit-dispatch-redesign mx-auto w-full max-w-none pb-4">
      <section className="cd-hero rounded-[1.5rem] border border-slate-200 bg-white px-3 py-2 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
            <FilePenLine className="h-8 w-8 text-amber-400" /><p className="cd-hero-title text-sm font-black text-slate-900 dark:text-slate-100">Credit Dispatch</p>
            <span className="rounded-full border border-blue-100 bg-blue-50 px-3 py-1 text-[11px] font-black uppercase tracking-wide text-blue-700 dark:border-slate-600 dark:bg-slate-800 dark:text-yellow-300">{profile?.branch ?? 'Unassigned'}</span>
          </div>
          <div className="cd-hero-amount flex shrink-0 items-center gap-2 rounded-xl bg-slate-950 px-3 py-2 text-white">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-blue-200">Amount</p>
            <p className="text-lg font-black">{formatMoney(creditAmountNumber)}</p>
          </div>
        </div>
      </section>

      <div className="cd-steps mt-3"><span>Step 1: Customer Info</span><span>Step 2: Sales &amp; Document</span><span>Step 3: Signatures &amp; Authorizations</span></div>
      <div className="mt-3 flex flex-col gap-3">

          <section className="cd-panel rounded-[1.5rem] border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
            <div className="cd-panel-heading mb-3 flex items-center gap-2">
              <div className="grid h-11 w-11 place-items-center rounded-2xl bg-blue-50 text-blue-600"><UserRound className="h-5 w-5" /></div>
              <div>
                <h2 className="text-lg font-black text-slate-950">Customer &amp; Employee Details</h2>
                
              </div>
            </div>
            <div className="credit-dispatch-customer-grid grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5 md:gap-3 [&>label]:min-w-0 [&>label>input]:min-w-0 [&>label>select]:min-w-0">
              <Field label="Customer Name"><input className={inputClass} value={form.customerName} onChange={(event) => update('customerName', event.target.value.toUpperCase())} placeholder="Enter customer name" /></Field>
              <Field label="Mobile No."><input className={inputClass} inputMode="numeric" maxLength={10} value={form.mobileNo} onChange={(event) => update('mobileNo', event.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="10 digit mobile no." /></Field>
              <Field label="Customer Type"><select className={inputClass} value={form.customerType} onChange={(event) => update('customerType', event.target.value as FormState['customerType'])}>{customerTypes.map((item) => <option key={item} value={item}>{item}</option>)}</select></Field>
              <Field label="Branch"><input className={`${inputClass} bg-slate-50`} value={form.branch} readOnly /></Field>
              <Field label="Sales Employee Name"><SalesEmployeeAutocomplete inputClassName={inputClass} value={form.salesEmployeeName ?? ''} onChange={(value) => update('salesEmployeeName', value)} /></Field>
            </div>
          </section>
          <section className="cd-panel rounded-[2rem] border border-slate-200 bg-white p-4 shadow-sm sm:p-6 credit-dispatch-document-plain">
            <div className="cd-panel-heading mb-2 flex items-center gap-2">
              <div className="grid h-11 w-11 place-items-center rounded-2xl bg-blue-50 text-blue-600"><IndianRupee className="h-5 w-5" /></div>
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
          </section>
      </div>

      <section className="cd-panel cd-signatures mt-3"><div className="cd-panel-heading"><PenLine className="h-5 w-5" /><h2>Signatures &amp; Consent</h2></div><div className="grid gap-3 lg:grid-cols-2 [&_canvas]:!h-32">
            <SignaturePad title="Customer Signature" subtitle="Customer acceptance" agreement="I confirm receipt of goods/document on credit and agree to clear the pending amount within the selected closure period." value={form.customerSignatureDataUrl} onChange={(value) => update('customerSignatureDataUrl', value)} />
            <SignaturePad title="Issuer Signature" subtitle="Issuing official confirmation" agreement="I confirm that this credit dispatch entry is correct and submitted for Accounts approval first." value={form.issuerSignatureDataUrl} onChange={(value) => update('issuerSignatureDataUrl', value)} />
      </div></section>

      <div className="cd-footer mt-3 w-full rounded-xl border border-slate-200/60 bg-transparent px-2 py-2 dark:border-slate-700/60">
        <div className="mx-auto flex w-full items-center justify-between gap-3">
          <span className="cd-total"><Calculator className="h-6 w-6" /> Total: {formatMoney(creditAmountNumber)}</span>
          <div className="hidden items-center gap-2 text-xs font-bold text-slate-600 dark:text-slate-300 sm:flex"><Save className="h-4 w-4" />Draft auto-saved on this device</div>
          <div className="flex shrink-0 items-center gap-2">
            <Button type="button" variant="secondary" onClick={() => navigate('/credit-dispatch')} disabled={createMutation.isPending}>Cancel</Button>
          <Button type="button" onClick={submit} disabled={createMutation.isPending}><Send className="h-4 w-4" />{createMutation.isPending ? 'Submitting...' : 'Submit Dispatch'}</Button>
          </div>
        </div>
      </div>
      {reviewOpen ? (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/75 p-3 sm:p-6" onMouseDown={(event) => { if (event.target === event.currentTarget && !createMutation.isPending) setReviewOpen(false); }}>
          <section role="dialog" aria-modal="true" aria-labelledby="credit-review-title" className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-300 bg-white p-4 shadow-2xl dark:border-slate-700 dark:bg-slate-900 sm:p-6">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 id="credit-review-title" className="text-lg font-black text-slate-900 dark:text-white">Review Credit Dispatch</h2>
              <button type="button" aria-label="Close review" disabled={createMutation.isPending} onClick={() => setReviewOpen(false)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"><X className="h-5 w-5" /></button>
            </div>
            <p className="mb-4 text-xs font-semibold text-slate-600 dark:text-slate-300">Verify the details before sending to Accounts for approval.</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                ['Customer', form.customerName], ['Mobile', form.mobileNo], ['Customer Type', form.customerType],
                ['Branch', form.branch], ['Sales Employee', form.salesEmployeeName ?? ''],
                ['Document', `${form.documentType} • ${form.documentNo}`], ['Document Date', form.documentDate],
                ['Credit Amount', formatMoney(creditAmountNumber)], ['Closure', `Within ${form.tentativeClosureDays} Days`],
                ['Due Date', dueDate], ['Remarks', form.remarks || '—'],
                ['Customer Signature', form.customerSignatureDataUrl ? 'Signed' : 'Missing'],
                ['Issuer Signature', form.issuerSignatureDataUrl ? 'Signed' : 'Missing'],
              ].map(([label, value]) => <div key={label} className="min-w-0 rounded-lg bg-slate-50 p-2 dark:bg-slate-800"><p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</p><p className="mt-1 break-words text-sm font-bold text-slate-900 dark:text-white">{value}</p></div>)}
            </div>
            <p className="mt-4 text-xs text-slate-600 dark:text-slate-300">Accounts approval is required before Manager approval.</p>
            {createMutation.error ? <p role="alert" className="mt-3 text-sm font-semibold text-red-600">{(createMutation.error as Error).message || 'Could not submit credit dispatch.'}</p> : null}
            <div className="mt-4 flex justify-end gap-2 border-t border-slate-200 pt-3 dark:border-slate-700">
              <Button type="button" variant="secondary" disabled={createMutation.isPending} onClick={() => setReviewOpen(false)}>Edit Details</Button>
              <Button type="button" disabled={createMutation.isPending} onClick={confirmSubmit}><Send className="h-4 w-4" />{createMutation.isPending ? 'Submitting...' : 'Submit Details'}</Button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
