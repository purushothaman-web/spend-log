import { useEffect, useState } from 'react';
import { Lock, Unlock } from 'lucide-react';
import { formatMoneyDisplay } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';
import { PlanningNav } from './PlanningNav';

interface CloseRow {
  id: string;
  cycleKey: string;
  from: string;
  toExclusive: string;
  version: number;
  status: 'closed' | 'reopened';
  incomeMinor: string;
  expenseMinor: string;
  closingBalanceMinor: string;
  deltaFromPriorMinor: string;
}

export function CycleClosePage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked } = useWorkspace();
  const [closes, setCloses] = useState<CloseRow[]>([]);
  const [cycleKey, setCycleKey] = useState(() => new Date().toISOString().slice(0, 7));
  const [error, setError] = useState<string | null>(null);

  const loadCloses = async () => {
    if (!activeWorkspace) return;
    const res = await apiRequest<{ closes: CloseRow[] }>(
      `/api/v1/cycle-closes?workspaceId=${activeWorkspace.id}`
    );
    setCloses(res.closes);
  };

  useEffect(() => {
    loadCloses();
  }, [activeWorkspace]);

  const handleClose = async () => {
    if (!activeWorkspace) return;
    setError(null);
    try {
      const [y, m] = cycleKey.split('-').map(Number);
      const nextM = m === 12 ? 1 : m + 1;
      const nextY = m === 12 ? y + 1 : y;
      const from = `${cycleKey}-01`;
      const toExclusive = `${String(nextY).padStart(4, '0')}-${String(nextM).padStart(2, '0')}-01`;
      await apiRequest('/api/v1/cycle-closes', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          cycleKey,
          from,
          toExclusive,
          expectedWatermark: activeWorkspace.revision,
        }),
      });
      await loadCloses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not close cycle');
    }
  };

  const handleReopen = async (id: string) => {
    const reason = window.prompt('Reason for reopening this closed cycle:', 'Correction') ?? '';
    if (!reason.trim()) return;
    await apiRequest(`/api/v1/cycle-closes/${id}/reopen`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
    await loadCloses();
  };

  const currency = activeWorkspace?.currency ?? 'INR';
  const fmt = (val: string) => (masked ? '••••' : formatMoneyDisplay(BigInt(val), currency, 2, true));

  return (
    <Shell title="Cycle close" subtitle="Versioned monthly reconciliation and statement locking" onAddClick={onOpenAdd}>
      <div className="space-y-5">
        <PlanningNav />
        {error && <div role="alert" className="p-3.5 rounded-[12px] bg-[#FEE2E2] text-[#B91C1C] text-[14px]">{error}</div>}

        <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <label htmlFor="close-cycle" className="text-[14px] font-semibold">Cycle</label>
            <input
              id="close-cycle"
              type="month"
              value={cycleKey}
              onChange={(e) => setCycleKey(e.target.value)}
              className="min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
            />
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="min-h-[44px] px-5 rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px] inline-flex items-center gap-2"
          >
            <Lock className="w-4 h-4" /> Finalize cycle close
          </button>
        </section>

        <section className="bg-white rounded-[18px] border border-[#DFE8E4] divide-y divide-[#DFE8E4]">
          {closes.length === 0 ? (
            <p className="p-6 text-[14px] text-[#586D67]">No finalized cycle statements yet.</p>
          ) : (
            closes.map((c) => (
              <div key={c.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-[16px] font-bold">
                    {c.cycleKey} · v{c.version} ({c.status})
                  </p>
                  <p className="text-[12px] text-[#586D67]">
                    Income {fmt(c.incomeMinor)} · Expense {fmt(c.expenseMinor)} · Net {fmt(c.closingBalanceMinor)}
                  </p>
                </div>
                {c.status === 'closed' && (
                  <button
                    type="button"
                    onClick={() => handleReopen(c.id)}
                    className="min-h-[38px] px-3.5 rounded-[10px] border border-[#DFE8E4] text-[13px] font-semibold inline-flex items-center gap-1.5"
                  >
                    <Unlock className="w-3.5 h-3.5" /> Reopen
                  </button>
                )}
              </div>
            ))
          )}
        </section>
      </div>
    </Shell>
  );
}
