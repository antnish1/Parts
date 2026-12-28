import { useFullscreenPageSize } from '../../layouts/useFullscreenPageSize';
import { Boxes, Search, X } from 'lucide-react';
import inventoryHeaderTexture from '../../../WhatsApp Image 2026-12-18 at 15.33.24.jpeg';
import { TablePagination } from '../../components/tables/TablePagination';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageCard } from '../../components/ui/PageCard';
import { getTestInventory } from '../../services/testInventory.service';

export function InventoryUploadPage() {
  const fullscreenPageSize = useFullscreenPageSize(15);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const { data: rows = [], isLoading } = useQuery({ queryKey: ['test-inventory'], queryFn: getTestInventory });
  const branchCount = new Set(rows.map((row) => row.branch_code)).size;
  const totalQty = rows.reduce((sum, row) => sum + Number(row.qty ?? 0), 0);
  const totalValue = rows.reduce((sum, row) => sum + Number(row.inv_value ?? 0), 0);

  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return rows;
    return rows.filter((row) => `${row.branch_code} ${row.item_code} ${row.item_name ?? ''} ${row.item_group ?? ''}`.toLowerCase().includes(term));
  }, [rows, search]);

  const currentPage = Math.min(page, Math.max(1, Math.ceil(filteredRows.length / fullscreenPageSize)));
  const pageRows = filteredRows.slice((currentPage - 1) * fullscreenPageSize, currentPage * fullscreenPageSize);
  useEffect(() => { setPage(1); }, [search]);
  return (
    <PageCard hideHeading eyebrow="Inventory" title="Inventory Lookup" description="Branch and item stock review workspace.">
      <div className="-mx-3 -mt-3 mb-3 flex flex-wrap items-center justify-start gap-3 rounded-t-xl border-b border-slate-200 bg-white bg-cover bg-center px-3 py-2.5 text-slate-800" style={{ backgroundImage: `url("${inventoryHeaderTexture}")` }}>
        <span className="flex shrink-0 items-center gap-2 text-sm font-bold text-slate-800"><Boxes className="h-4 w-4" /> Inventory Lookup</span>
      <div className="relative min-w-0 w-full sm:w-[390px] sm:max-w-md sm:flex-none">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 !text-slate-500" />
        <input aria-label="Search inventory" className="w-full rounded-lg border border-amber-400 !bg-white py-1.5 pl-9 pr-9 text-xs !text-slate-700 outline-none transition hover:!bg-white focus:!bg-white focus:border-amber-500 focus:ring-2 focus:ring-amber-100" placeholder="Search branch, part number, description or group..." value={search} onChange={(event) => setSearch(event.target.value)} />
        {search && <button type="button" aria-label="Clear search" onClick={() => setSearch('')} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="h-3.5 w-3.5" /></button>}
      </div>
      </div>
      <div className="mb-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {[
          { label: 'Inventory rows', value: rows.length.toLocaleString('en-IN') },
          { label: 'Branches', value: branchCount.toLocaleString('en-IN') },
          { label: 'Total quantity', value: totalQty.toLocaleString('en-IN') },
          { label: 'Inventory value', value: '₹' + totalValue.toLocaleString('en-IN', { maximumFractionDigits: 0 }) },
        ].map(({ label, value }) => <div key={label} className="flex min-w-0 flex-wrap items-center justify-center gap-x-2 gap-y-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-center shadow-sm">
          <p className="text-xs font-medium text-slate-600">{label}</p>
          <p className="text-lg font-extrabold tabular-nums text-[#123153]" title={value}>{value}</p>
        </div>)}
      </div>
      {isLoading ? <p className="text-xs text-slate-500">Loading inventory...</p> : null}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="w-full min-w-[860px] border-collapse text-left text-[11px]">
          <thead className="bg-[#eaf2fa] text-[10px] uppercase tracking-[0.08em] text-[#173c70]"><tr><th className="px-2.5 py-1.5">Branch</th><th className="px-2.5 py-1.5">Item Code</th><th className="px-2.5 py-1.5">Item Name</th><th className="px-2.5 py-1.5">Group</th><th className="px-2.5 py-1.5">UOM</th><th className="px-2.5 py-1.5 text-right">Qty</th><th className="px-2.5 py-1.5 text-right">DNP</th><th className="px-2.5 py-1.5 text-right">Value</th></tr></thead>
          <tbody className="divide-y divide-slate-100 bg-white">{pageRows.map((row) => (<tr key={row.id} className="transition-colors hover:bg-blue-50/50"><td className="px-2.5 py-1.5 font-semibold text-[#173c70]">{row.branch_code}</td><td className="px-2.5 py-1.5 text-slate-600">{row.item_code}</td><td className="px-2.5 py-1.5 text-slate-600">{row.item_name ?? '-'}</td><td className="px-2.5 py-1.5 text-slate-600">{row.item_group ?? '-'}</td><td className="px-2.5 py-1.5 text-slate-600">{row.uom ?? '-'}</td><td className="px-2.5 py-1.5 text-right text-slate-600">{row.qty}</td><td className="px-2.5 py-1.5 text-right text-slate-600">{row.dnp ?? '-'}</td><td className="px-2.5 py-1.5 text-right text-slate-600">₹{Number(row.inv_value ?? 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</td></tr>))}</tbody>
        </table>
        <TablePagination page={currentPage} onPageChange={setPage} total={filteredRows.length} />
        {filteredRows.length === 0 ? <p className="p-6 text-center text-xs text-slate-500">No inventory found.</p> : null}
      </div>
    </PageCard>
  );
}
