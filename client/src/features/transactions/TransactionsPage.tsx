import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Trash2, RotateCcw, Edit2 } from 'lucide-react';
import type { TransactionDTO } from '@spendlog/contracts';
import { formatMoneyDisplay } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';

export function TransactionsPage({
  onOpenAdd,
  onEdit,
  refreshToken,
}: {
  onOpenAdd: () => void;
  onEdit: (tx: TransactionDTO) => void;
  refreshToken: number;
}) {
  const { activeWorkspace, masked } = useWorkspace();
  const [rows, setRows] = useState<TransactionDTO[]>([]);
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [filteredCount, setFilteredCount] = useState(0);
  const [fullPeriodCount, setFullPeriodCount] = useState(0);
  const [undoTxId, setUndoTxId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadRows = async () => {
    if (!activeWorkspace) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ workspaceId: activeWorkspace.id, limit: '50' });
      if (query.trim()) params.set('query', query.trim());
      if (kindFilter) params.set('kind', kindFilter);
      const res = await apiRequest<{
        rows: TransactionDTO[];
        filteredCount: number;
        fullPeriodCount: number;
      }>(`/api/v1/transactions?${params.toString()}`);
      setRows(res.rows);
      setFilteredCount(res.filteredCount);
      setFullPeriodCount(res.fullPeriodCount);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRows();
  }, [activeWorkspace, query, kindFilter, refreshToken]);

  const handleDelete = async (tx: TransactionDTO) => {
    await apiRequest(`/api/v1/transactions/${tx.id}?expectedRevision=${tx.revision}`, {
      method: 'DELETE',
    });
    setUndoTxId(tx.id);
    await loadRows();
  };

  const handleUndo = async () => {
    if (!undoTxId) return;
    await apiRequest(`/api/v1/transactions/${undoTxId}/restore`, { method: 'POST' });
    setUndoTxId(null);
    await loadRows();
  };

  const currency = activeWorkspace?.currency ?? 'INR';

  return (
    <Shell
      title="Transactions"
      subtitle={`Showing ${filteredCount} of ${fullPeriodCount} entries`}
      onAddClick={onOpenAdd}
    >
      <div className="space-y-5">
        {/* Local subsection tabs */}
        <nav aria-label="Transactions sections" className="flex flex-wrap gap-2 border-b border-[#DFE8E4] pb-3">
          <Link to="/transactions" className="px-3.5 py-2 rounded-[10px] bg-[#00745B] text-white text-[13px] font-semibold">
            Ledger
          </Link>
          <Link to="/transactions/import" className="px-3.5 py-2 rounded-[10px] bg-white border border-[#DFE8E4] text-[#123D34] text-[13px] font-semibold">
            Import statement
          </Link>
          <Link to="/transactions/merchants" className="px-3.5 py-2 rounded-[10px] bg-white border border-[#DFE8E4] text-[#123D34] text-[13px] font-semibold">
            Merchants
          </Link>
          <Link to="/transactions/rules" className="px-3.5 py-2 rounded-[10px] bg-white border border-[#DFE8E4] text-[#123D34] text-[13px] font-semibold">
            Rules
          </Link>
          <Link to="/transactions/history" className="px-3.5 py-2 rounded-[10px] bg-white border border-[#DFE8E4] text-[#123D34] text-[13px] font-semibold">
            History
          </Link>
        </nav>

        {undoTxId && (
          <div role="status" className="p-3.5 rounded-[12px] bg-[#E5F7EF] border border-[#29C491]/40 flex items-center justify-between gap-3">
            <span className="text-[14px] text-[#123D34]">Transaction moved to trash.</span>
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-[10px] bg-[#00745B] text-white text-[13px] font-semibold"
            >
              <RotateCcw className="w-4 h-4" /> Undo
            </button>
          </div>
        )}

        {/* Filter bar */}
        <div className="bg-white rounded-[18px] border border-[#DFE8E4] p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#586D67] absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search merchant or description..."
              aria-label="Search transactions"
              className="w-full min-h-[44px] pl-10 pr-3 rounded-[12px] border border-[#DFE8E4] text-[14px]"
            />
          </div>
          <select
            aria-label="Filter by type"
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value)}
            className="min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
          >
            <option value="">All types</option>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
            <option value="transfer">Transfer</option>
            <option value="split">Split</option>
            <option value="refund">Refund</option>
          </select>
        </div>

        {/* Ledger list */}
        <section className="bg-white rounded-[18px] border border-[#DFE8E4] overflow-hidden">
          {loading ? (
            <p className="p-6 text-[14px] text-[#586D67]">Loading transactions...</p>
          ) : rows.length === 0 ? (
            <p className="p-6 text-[14px] text-[#586D67]">No matching transactions found.</p>
          ) : (
            <ul className="divide-y divide-[#DFE8E4]">
              {rows.map((tx) => {
                const formatted = masked
                  ? '••••'
                  : formatMoneyDisplay(BigInt(tx.amountMinor), currency, 2, true);
                const isPos = tx.kind === 'income' || tx.kind === 'refund' || tx.kind === 'reimbursement';
                return (
                  <li key={tx.id} className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#F4F9F6]/60">
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-semibold text-[#123D34] truncate">{tx.merchant}</p>
                      <p className="text-[12px] text-[#586D67]">
                        {tx.occurredOn} · {tx.kind} · {tx.categoryId} · {tx.method.toUpperCase()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className={`text-[14px] font-bold tabular-nums mr-2 ${isPos ? 'text-[#00745B]' : 'text-[#123D34]'}`}>
                        {isPos ? '+' : '−'}
                        {formatted}
                      </span>
                      <button
                        type="button"
                        onClick={() => onEdit(tx)}
                        aria-label={`Edit ${tx.merchant}`}
                        className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl border border-[#DFE8E4] text-[#123D34] hover:bg-white"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(tx)}
                        aria-label={`Delete ${tx.merchant} ${formatted}`}
                        className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl border border-[#FECACA] text-[#B91C1C] hover:bg-[#FEE2E2]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </Shell>
  );
}
