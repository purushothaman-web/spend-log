import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatMoneyDisplay, parseDecimalToMinor } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';

interface ScheduleItem {
  month: number;
  paymentMinor: string;
  principalMinor: string;
  interestMinor: string;
  endingBalanceMinor: string;
}

export function CreditLoansPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked } = useWorkspace();
  const [cards, setCards] = useState<Array<{ id: string; label: string; outstandingMinor: string }>>([]);
  const [loans, setLoans] = useState<Array<{ id: string; label: string; principalMinor: string }>>([]);
  const [principalInput, setPrincipalInput] = useState('1200.00');
  const [months, setMonths] = useState(12);
  const [rate, setRate] = useState(0);
  const [extraInput, setExtraInput] = useState('0');
  const [schedule, setSchedule] = useState<ScheduleItem[]>([]);

  useEffect(() => {
    if (!activeWorkspace) return;
    apiRequest<{
      cards: Array<{ id: string; label: string; outstandingMinor: string }>;
      loans: Array<{ id: string; label: string; principalMinor: string }>;
    }>(`/api/v1/credit-loans?workspaceId=${activeWorkspace.id}`).then((res) => {
      setCards(res.cards);
      setLoans(res.loans);
    });
  }, [activeWorkspace]);

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiRequest<{ schedule: ScheduleItem[] }>('/api/v1/credit-loans/amortization', {
      method: 'POST',
      body: JSON.stringify({
        principalMinor: parseDecimalToMinor(principalInput).toString(),
        months,
        annualRatePercent: rate,
        extraMonthlyMinor: parseDecimalToMinor(extraInput || '0', { allowZero: true }).toString(),
      }),
    });
    setSchedule(res.schedule);
  };

  const currency = activeWorkspace?.currency ?? 'INR';
  const fmt = (val: string) => (masked ? '••••' : formatMoneyDisplay(BigInt(val), currency, 2, true));

  return (
    <Shell title="Credit & Loans" subtitle="Card utilization, statement cycles, and loan amortization" onAddClick={onOpenAdd}>
      <div className="space-y-5">
        <nav aria-label="Accounts sections" className="flex flex-wrap gap-2 border-b border-[#DFE8E4] pb-3">
          <Link to="/accounts" className="px-3.5 py-2 rounded-[10px] bg-white border border-[#DFE8E4] text-[#123D34] text-[13px] font-semibold">
            All accounts
          </Link>
          <Link to="/accounts/credit" className="px-3.5 py-2 rounded-[10px] bg-[#00745B] text-white text-[13px] font-semibold">
            Credit & Loans
          </Link>
          <Link to="/accounts/people" className="px-3.5 py-2 rounded-[10px] bg-white border border-[#DFE8E4] text-[#123D34] text-[13px] font-semibold">
            People & Splits
          </Link>
          <Link to="/accounts/net-worth" className="px-3.5 py-2 rounded-[10px] bg-white border border-[#DFE8E4] text-[#123D34] text-[13px] font-semibold">
            Net Worth
          </Link>
        </nav>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-3">
            <h2 className="text-[19px] font-bold">Credit cards & loans</h2>
            {cards.length === 0 && loans.length === 0 ? (
              <p className="text-[14px] text-[#586D67]">No credit card or loan accounts added yet.</p>
            ) : (
              <ul className="divide-y divide-[#DFE8E4]">
                {cards.map((c) => (
                  <li key={c.id} className="py-3 flex justify-between text-[14px]">
                    <span className="font-semibold">{c.label} (Card)</span>
                    <span className="font-bold tabular-nums">{fmt(c.outstandingMinor)}</span>
                  </li>
                ))}
                {loans.map((l) => (
                  <li key={l.id} className="py-3 flex justify-between text-[14px]">
                    <span className="font-semibold">{l.label} (Loan)</span>
                    <span className="font-bold tabular-nums">{fmt(l.principalMinor)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-4">
            <h2 className="text-[19px] font-bold">Amortization & prepayment simulator</h2>
            <form onSubmit={handleSimulate} className="grid grid-cols-2 gap-3">
              <input
                type="text"
                inputMode="decimal"
                placeholder="Principal"
                value={principalInput}
                onChange={(e) => setPrincipalInput(e.target.value)}
                className="min-h-[44px] px-3 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <input
                type="number"
                min={1}
                placeholder="Months"
                value={months}
                onChange={(e) => setMonths(Number(e.target.value))}
                className="min-h-[44px] px-3 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <input
                type="number"
                step="0.1"
                min={0}
                placeholder="Annual rate %"
                value={rate}
                onChange={(e) => setRate(Number(e.target.value))}
                className="min-h-[44px] px-3 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <input
                type="text"
                inputMode="decimal"
                placeholder="Extra monthly"
                value={extraInput}
                onChange={(e) => setExtraInput(e.target.value)}
                className="min-h-[44px] px-3 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <button type="submit" className="col-span-2 min-h-[44px] rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]">
                Preview schedule
              </button>
            </form>

            {schedule.length > 0 && (
              <div className="max-h-[220px] overflow-y-auto border-t border-[#DFE8E4] pt-3 text-[12px]">
                {schedule.slice(0, 6).map((r) => (
                  <div key={r.month} className="flex justify-between py-1">
                    <span>Month {r.month}</span>
                    <span className="tabular-nums">
                      Pay {fmt(r.paymentMinor)} · Bal {fmt(r.endingBalanceMinor)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </Shell>
  );
}
