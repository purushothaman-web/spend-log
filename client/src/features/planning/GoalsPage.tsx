import React, { useEffect, useState } from 'react';
import { formatMoneyDisplay, parseDecimalToMinor } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';
import { PlanningNav } from './PlanningNav';

interface GoalRow {
  id: string;
  name: string;
  priority: number;
  targetMinor: string;
  currentMinor: string;
  deadlineOn: string;
  isEmergencyFund: boolean;
  requiredPerCycleMinor: string;
  emergencyCoverageMonths: number | null;
}

export function GoalsPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked } = useWorkspace();
  const [goals, setGoals] = useState<GoalRow[]>([]);
  const [name, setName] = useState('');
  const [targetInput, setTargetInput] = useState('');
  const [deadlineOn, setDeadlineOn] = useState('2027-12-31');
  const [isEmergencyFund, setIsEmergencyFund] = useState(false);
  const [essentialInput, setEssentialInput] = useState('');

  const loadGoals = async () => {
    if (!activeWorkspace) return;
    const res = await apiRequest<{ goals: GoalRow[] }>(`/api/v1/goals?workspaceId=${activeWorkspace.id}`);
    setGoals(res.goals);
  };

  useEffect(() => {
    loadGoals();
  }, [activeWorkspace]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    await apiRequest('/api/v1/goals', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: activeWorkspace.id,
        name,
        targetMinor: parseDecimalToMinor(targetInput).toString(),
        deadlineOn,
        isEmergencyFund,
        essentialMonthlyMinor: essentialInput ? parseDecimalToMinor(essentialInput).toString() : '0',
      }),
    });
    setName('');
    setTargetInput('');
    await loadGoals();
  };

  const handleContribute = async (id: string) => {
    await apiRequest(`/api/v1/goals/${id}/contribute`, {
      method: 'POST',
      body: JSON.stringify({
        amountMinor: '100000',
        occurredOn: new Date().toISOString().slice(0, 10),
        note: 'Quick contribution',
      }),
    });
    await loadGoals();
  };

  const currency = activeWorkspace?.currency ?? 'INR';
  const fmt = (val: string) => (masked ? '••••' : formatMoneyDisplay(BigInt(val), currency, 2, true));

  return (
    <Shell title="Goals" subtitle="Prioritized savings goals and emergency-fund coverage" onAddClick={onOpenAdd}>
      <div className="space-y-5">
        <PlanningNav />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-4">
            {goals.length === 0 ? (
              <div className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 text-[14px] text-[#586D67]">
                No savings goals yet.
              </div>
            ) : (
              goals.map((g) => (
                <div key={g.id} className="bg-white rounded-[18px] border border-[#DFE8E4] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-[16px] font-bold text-[#123D34]">
                      {g.name} {g.isEmergencyFund && <span className="text-[12px] text-[#00745B]">· Emergency fund</span>}
                    </p>
                    <p className="text-[13px] text-[#586D67]">
                      {fmt(g.currentMinor)} of {fmt(g.targetMinor)} · Target {g.deadlineOn}
                    </p>
                    <p className="text-[12px] text-[#586D67]">
                      Suggested per cycle: {fmt(g.requiredPerCycleMinor)}
                      {g.emergencyCoverageMonths !== null ? ` · Covers ${g.emergencyCoverageMonths} months` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleContribute(g.id)}
                    className="min-h-[40px] px-4 rounded-[12px] bg-[#E5F7EF] text-[#00745B] text-[13px] font-semibold"
                  >
                    + ₹1,000 earmark
                  </button>
                </div>
              ))
            )}
          </div>

          <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-4 h-fit">
            <h2 className="text-[19px] font-bold">New goal</h2>
            <form onSubmit={handleCreate} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Goal name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <input
                type="text"
                inputMode="decimal"
                required
                placeholder={`Target (${currency})`}
                value={targetInput}
                onChange={(e) => setTargetInput(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <input
                type="date"
                required
                value={deadlineOn}
                onChange={(e) => setDeadlineOn(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <label className="flex items-center gap-2 text-[13px]">
                <input
                  type="checkbox"
                  checked={isEmergencyFund}
                  onChange={(e) => setIsEmergencyFund(e.target.checked)}
                  className="w-4 h-4 accent-[#00745B]"
                />
                <span>Emergency fund</span>
              </label>
              {isEmergencyFund && (
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="Essential monthly cost"
                  value={essentialInput}
                  onChange={(e) => setEssentialInput(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
                />
              )}
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]"
              >
                Create goal
              </button>
            </form>
          </section>
        </div>
      </div>
    </Shell>
  );
}
