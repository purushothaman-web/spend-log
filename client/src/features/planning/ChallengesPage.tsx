import React, { useEffect, useState } from 'react';
import { formatMoneyDisplay, parseDecimalToMinor } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';
import { PlanningNav } from './PlanningNav';

interface ChallengeRow {
  _id: string;
  title: string;
  targetCategoryId: string;
  maxSpendMinor: string;
  startOn: string;
  endOn: string;
  status: string;
}

export function ChallengesPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked } = useWorkspace();
  const [challenges, setChallenges] = useState<ChallengeRow[]>([]);
  const [title, setTitle] = useState('');
  const [categoryId, setCategoryId] = useState('food');
  const [maxInput, setMaxInput] = useState('');

  const loadData = async () => {
    if (!activeWorkspace) return;
    const res = await apiRequest<{ challenges: ChallengeRow[] }>(
      `/api/v1/budgets/challenges?workspaceId=${activeWorkspace.id}`
    );
    setChallenges(res.challenges);
  };

  useEffect(() => {
    loadData();
  }, [activeWorkspace]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    const today = new Date().toISOString().slice(0, 10);
    await apiRequest('/api/v1/budgets/challenges', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: activeWorkspace.id,
        title,
        targetCategoryId: categoryId,
        maxSpendMinor: parseDecimalToMinor(maxInput || '0', { allowZero: true }).toString(),
        startOn: today,
        endOn: today,
      }),
    });
    setTitle('');
    setMaxInput('');
    await loadData();
  };

  const currency = activeWorkspace?.currency ?? 'INR';

  return (
    <Shell title="Challenges" subtitle="Optional personal spending and savings sprints" onAddClick={onOpenAdd}>
      <div className="space-y-5">
        <PlanningNav />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-3">
            {challenges.length === 0 ? (
              <div className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 text-[14px] text-[#586D67]">
                No active challenges. Create an optional challenge anytime.
              </div>
            ) : (
              challenges.map((c) => (
                <div key={c._id} className="bg-white rounded-[18px] border border-[#DFE8E4] p-5 flex items-center justify-between">
                  <div>
                    <p className="text-[16px] font-bold">{c.title}</p>
                    <p className="text-[12px] text-[#586D67]">
                      {c.targetCategoryId} · {c.startOn} to {c.endOn}
                    </p>
                  </div>
                  <span className="text-[14px] font-bold tabular-nums">
                    Cap {masked ? '••••' : formatMoneyDisplay(BigInt(c.maxSpendMinor), currency, 2, true)}
                  </span>
                </div>
              ))
            )}
          </div>

          <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-3 h-fit">
            <h2 className="text-[19px] font-bold">New challenge</h2>
            <form onSubmit={handleCreate} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Challenge title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <input
                type="text"
                required
                placeholder="Category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <input
                type="text"
                inputMode="decimal"
                placeholder="Max spend cap"
                value={maxInput}
                onChange={(e) => setMaxInput(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <button type="submit" className="w-full min-h-[44px] rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]">
                Start challenge
              </button>
            </form>
          </section>
        </div>
      </div>
    </Shell>
  );
}
