import React, { useEffect, useState } from 'react';
import { formatMoneyDisplay, parseDecimalToMinor } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';
import { PlanningNav } from './PlanningNav';

interface BudgetRow {
  id: string;
  cycleKey: string;
  categoryId: string;
  limitMinor: string;
  effectiveLimitMinor: string;
  spentMinor: string;
  remainingMinor: string;
  overrunMinor: string;
  dailyPaceMinor: string;
  predictedOverrun: boolean;
  exhaustionDayOffset: number | null;
  percentUsed: number;
}

export function BudgetsPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked } = useWorkspace();
  const [budgets, setBudgets] = useState<BudgetRow[]>([]);
  const [cycleKey] = useState(() => new Date().toISOString().slice(0, 7));
  const [categoryId, setCategoryId] = useState('food');
  const [limitInput, setLimitInput] = useState('');
  const [rolloverEnabled, setRolloverEnabled] = useState(false);

  const loadBudgets = async () => {
    if (!activeWorkspace) return;
    const res = await apiRequest<{ budgets: BudgetRow[] }>(
      `/api/v1/budgets?workspaceId=${activeWorkspace.id}&cycleKey=${cycleKey}`
    );
    setBudgets(res.budgets);
  };

  useEffect(() => {
    loadBudgets();
  }, [activeWorkspace, cycleKey]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    const limitMinor = parseDecimalToMinor(limitInput).toString();
    await apiRequest('/api/v1/budgets', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: activeWorkspace.id,
        cycleKey,
        categoryId,
        limitMinor,
        rolloverEnabled,
      }),
    });
    setLimitInput('');
    await loadBudgets();
  };

  const currency = activeWorkspace?.currency ?? 'INR';
  const fmt = (val: string) => (masked ? '••••' : formatMoneyDisplay(BigInt(val), currency, 2, true));

  return (
    <Shell title="Budgets" subtitle={`Cycle ${cycleKey} · ${activeWorkspace?.name ?? 'Personal'}`} onAddClick={onOpenAdd}>
      <div className="space-y-5">
        <PlanningNav />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-4">
            {budgets.length === 0 ? (
              <div className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 text-[14px] text-[#586D67]">
                No budgets set for {cycleKey}. Add a category or overall budget on the right.
              </div>
            ) : (
              budgets.map((b) => {
                const isOver = BigInt(b.overrunMinor) > 0n;
                const barWidth = Math.min(100, Math.max(0, b.percentUsed));
                return (
                  <div key={b.id} className="bg-white rounded-[18px] border border-[#DFE8E4] p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-[16px] font-bold capitalize text-[#123D34]">
                          {b.categoryId === 'all' ? 'Overall monthly budget' : b.categoryId}
                        </p>
                        <p className="text-[12px] text-[#586D67]">
                          {currency} · Pace {fmt(b.dailyPaceMinor)}/day
                          {b.exhaustionDayOffset !== null ? ` · Exhausts in ~${b.exhaustionDayOffset} days` : ''}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className={`text-[14px] font-bold tabular-nums ${isOver ? 'text-[#B91C1C]' : 'text-[#00745B]'}`}>
                          {isOver ? `Overrun by ${fmt(b.overrunMinor)}` : `${fmt(b.remainingMinor)} remaining`}
                        </p>
                        <p className="text-[12px] text-[#586D67] tabular-nums">
                          {fmt(b.spentMinor)} of {fmt(b.effectiveLimitMinor)}
                        </p>
                      </div>
                    </div>

                    <div className="h-2.5 w-full rounded-full bg-[#F4F9F6] overflow-hidden border border-[#DFE8E4]">
                      <div
                        className={`h-full transition-all duration-500 ${isOver ? 'bg-[#B91C1C]' : 'bg-[#00745B]'}`}
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-4 h-fit">
            <h2 className="text-[19px] font-bold">Set budget</h2>
            <form onSubmit={handleSave} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Category (or 'all')"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <input
                type="text"
                inputMode="decimal"
                required
                placeholder={`Limit (${currency})`}
                value={limitInput}
                onChange={(e) => setLimitInput(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <label className="flex items-center gap-2 text-[13px] text-[#123D34]">
                <input
                  type="checkbox"
                  checked={rolloverEnabled}
                  onChange={(e) => setRolloverEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#00745B]"
                />
                <span>Enable unused balance rollover</span>
              </label>
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]"
              >
                Save budget
              </button>
            </form>
          </section>
        </div>
      </div>
    </Shell>
  );
}
