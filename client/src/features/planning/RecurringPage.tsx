import React, { useEffect, useState } from 'react';
import type { AccountDTO } from '@spendlog/contracts';
import { formatMoneyDisplay, parseDecimalToMinor } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';
import { PlanningNav } from './PlanningNav';

interface ScheduleRow {
  id: string;
  title: string;
  kind: 'expense' | 'income';
  amountMinor: string;
  cadence: string;
  status: string;
  isSubscription: boolean;
  nextDates: string[];
}

export function RecurringPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked } = useWorkspace();
  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  const [subTotalMinor, setSubTotalMinor] = useState('0');
  const [accounts, setAccounts] = useState<AccountDTO[]>([]);
  const [accountId, setAccountId] = useState('');
  const [title, setTitle] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [anchorDate, setAnchorDate] = useState('2027-01-31');
  const [isSubscription, setIsSubscription] = useState(false);

  const loadData = async () => {
    if (!activeWorkspace) return;
    const [sRes, aRes] = await Promise.all([
      apiRequest<{ schedules: ScheduleRow[]; monthlySubscriptionTotalMinor: string }>(
        `/api/v1/schedules?workspaceId=${activeWorkspace.id}`
      ),
      apiRequest<{ accounts: AccountDTO[] }>(`/api/v1/accounts?workspaceId=${activeWorkspace.id}`),
    ]);
    setSchedules(sRes.schedules);
    setSubTotalMinor(sRes.monthlySubscriptionTotalMinor);
    const active = aRes.accounts.filter((a) => !a.archivedAt);
    setAccounts(active);
    if (!accountId && active[0]) setAccountId(active[0].id);
  };

  useEffect(() => {
    loadData();
  }, [activeWorkspace]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace || !accountId) return;
    await apiRequest('/api/v1/schedules', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: activeWorkspace.id,
        accountId,
        title,
        amountMinor: parseDecimalToMinor(amountInput).toString(),
        anchorDate,
        cadence: 'monthly',
        isSubscription,
      }),
    });
    setTitle('');
    setAmountInput('');
    await loadData();
  };

  const handleAction = async (id: string, day: string, action: 'confirm' | 'skip') => {
    await apiRequest(`/api/v1/schedules/${id}/occurrences`, {
      method: 'POST',
      body: JSON.stringify({ occurrenceDay: day, action }),
    });
    await loadData();
  };

  const currency = activeWorkspace?.currency ?? 'INR';
  const fmt = (val: string) => (masked ? '••••' : formatMoneyDisplay(BigInt(val), currency, 2, true));

  return (
    <Shell
      title="Recurring & Subscriptions"
      subtitle={`Active monthly subscriptions: ${fmt(subTotalMinor)}`}
      onAddClick={onOpenAdd}
    >
      <div className="space-y-5">
        <PlanningNav />

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-3">
            {schedules.length === 0 ? (
              <div className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 text-[14px] text-[#586D67]">
                No recurring bills or subscriptions yet.
              </div>
            ) : (
              schedules.map((s) => (
                <div key={s.id} className="bg-white rounded-[18px] border border-[#DFE8E4] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-[16px] font-bold text-[#123D34]">
                      {s.title} {s.isSubscription && <span className="text-[12px] text-[#00745B]">· Subscription</span>}
                    </p>
                    <p className="text-[12px] text-[#586D67]">
                      {s.cadence} · Next: {s.nextDates.join(', ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[16px] font-bold tabular-nums mr-2">{fmt(s.amountMinor)}</span>
                    {s.nextDates[0] && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleAction(s.id, s.nextDates[0], 'confirm')}
                          className="min-h-[38px] px-3 rounded-[10px] bg-[#00745B] text-white text-[13px] font-semibold"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAction(s.id, s.nextDates[0], 'skip')}
                          className="min-h-[38px] px-3 rounded-[10px] border border-[#DFE8E4] text-[13px] font-semibold"
                        >
                          Skip
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-4 h-fit">
            <h2 className="text-[19px] font-bold">New schedule</h2>
            <form onSubmit={handleCreate} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Title (e.g. Home Rent, Internet)"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <input
                type="text"
                inputMode="decimal"
                required
                placeholder={`Amount (${currency})`}
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <input
                type="date"
                required
                value={anchorDate}
                onChange={(e) => setAnchorDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.label}</option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-[13px]">
                <input
                  type="checkbox"
                  checked={isSubscription}
                  onChange={(e) => setIsSubscription(e.target.checked)}
                  className="w-4 h-4 accent-[#00745B]"
                />
                <span>Track as subscription</span>
              </label>
              <button type="submit" className="w-full min-h-[44px] rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]">
                Add schedule
              </button>
            </form>
          </section>
        </div>
      </div>
    </Shell>
  );
}
