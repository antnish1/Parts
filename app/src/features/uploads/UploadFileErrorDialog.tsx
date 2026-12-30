import { createPortal } from 'react-dom';
import { AlertCircle, X } from 'lucide-react';

export function isExcelUploadFile(file: File): boolean {
  return /\\.(xlsx|xls)$/i.test(file.name);
}

export function UploadFileErrorDialog({ message, onClose }: { message: string; onClose: () => void }) {
  if (!message) return null;
  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4" style={{ backgroundColor: 'rgba(15, 23, 42, 0.35)' }} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="upload-file-error-title" aria-describedby="upload-file-error-description" className="w-full max-w-[340px] rounded-xl border border-slate-200 bg-white p-4 shadow-2xl">
        <div className="flex items-start gap-3">
          <span className="rounded-lg bg-red-50 p-2 text-red-600"><AlertCircle className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1"><h2 id="upload-file-error-title" className="text-sm font-bold text-slate-900">Unsupported file</h2><p id="upload-file-error-description" className="mt-1 text-xs leading-5 text-slate-600">{message}</p><p className="mt-1 text-xs text-slate-500">Please choose an Excel file and try again.</p></div>
          <button type="button" aria-label="Close error" onClick={onClose} className="rounded p-1 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </div>
        <div className="mt-4 flex justify-end"><button type="button" onClick={onClose} className="rounded-lg bg-teal-700 px-5 py-2 text-xs font-semibold text-white hover:bg-teal-800">OK</button></div>
      </div>
    </div>,
    document.body,
  );
}
