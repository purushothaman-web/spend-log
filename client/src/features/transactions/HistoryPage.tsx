import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import type { TransactionDTO } from '@spendlog/contracts';
import { formatMoneyDisplay } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';

interface RevisionEntry {
  id: string;
  entityType: string;
  entityId: string;
  action: string;
  revision: number;
  source: string;
  reason?: string;
  createdAt: string;
}

export function HistoryPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked } = useWorkspace();
  const [trash, setTrash] = useState<TransactionDTO[]>([]);
  const [revisions, setRevisions] = useState<RevisionEntry[]>([]);

  const loadData = async () => {
    if (!activeWorkspace) return;
    const [trashRes, revRes] = await Promise.all([
      apiRequest<{ rows: TransactionDTO[] }>(
        `/api/v1/transactions?workspaceId=${activeWorkspace.id}&includeDeleted=true`
      ),
      apiRequest<{ revisions: RevisionEntry[] }>(
        `/api/v1/transactions/history/revisions?workspaceId=${activeWorkspace.id}`
      ),
    ]);
    setTrash(trashRes.rows);
    setRevisions(revRes.revisions);
  };

  useEffect(() => {
    loadData();
  }, [activeWorkspace]);

  const handleRestore = async (id: string) => {
    await apiRequest(`/api/v1/transactions/${id}/restore`, { method: 'POST' });
    await loadData();
  };

  const currency = activeWorkspace?.currency ?? 'INR';

  return (
    <Shell title="History & Trash" subtitle="Revision audit trail and recoverable deleted entries" onAddClick={onOpenAdd}>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-3">
          <h2 className="text-[19px] font-bold">Trash ({trash.length})</h2>
          {trash.length === 0 ? (
            <p className="text-[14px] text-[#586D67]">Trash is empty.</p>
          ) : (
            <ul className="divide-y divide-[#DFE8E4]">
              {trash.map((tx) => (
                <li key={tx.id} className="py-3 flex items-center justify-between gap-3 text-[14px]">
                  <div>
                    <p className="font-semibold">{tx.merchant}</p>
                    <p className="text-[12px] text-[#586D67]">
                      {tx.occurredOn} · {masked ? '••••' : formatMoneyDisplay(BigInt(tx.amountMinor), currency, 2, true)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRestore(tx.id)}
                    className="min-h-[38px] px-3 rounded-[10px] bg-[#E5F7EF] text-[#00745B] text-[13px] font-semibold inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Restore
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-3">
          <h2 className="text-[19px] font-bold">Activity log</h2>
          <ul className="divide-y divide-[#DFE8E4] max-h-[420px] overflow-y-auto">
            {revisions.map((r) => (
              <li key={r.id} className="py-2.5 text-[13px]">
                <p className="font-semibold text-[#123D34]">
                  {r.entityType} · {r.action} (rev {r.revision})
                </p>
                <p className="text-[12px] text-[#586D67]">
                  {r.source} · {new Date(r.createdAt).toLocaleString()} {r.reason ? `· ${r.reason}` : ''}
                </p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Shell>
  );
}
