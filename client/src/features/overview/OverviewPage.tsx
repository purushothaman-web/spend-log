import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Coffee, Train, ShoppingBag, Wallet } from 'lucide-react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Filler,
  Tooltip,
  type ChartOptions,
} from 'chart.js';
import { Line } from 'react-chartjs-2';
import type { AccountDTO, TransactionDTO } from '@spendlog/contracts';
import { computeAllowance, formatMoneyDisplay } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, Filler, Tooltip);

export function OverviewPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked, reducedMotion } = useWorkspace();
  const [accounts, setAccounts] = useState<AccountDTO[]>([]);
  const [transactions, setTransactions] = useState<TransactionDTO[]>([]);
  const [incomeMinor, setIncomeMinor] = useState('0');
  const [expenseMinor, setExpenseMinor] = useState('0');
  const [dueMinor, setDueMinor] = useState(0n);
  const [reserveMinor, setReserveMinor] = useState(0n);
  const [loading, setLoading] = useState(true);
  const [showBreakdown, setShowBreakdown] = useState(false);

  useEffect(() => {
    if (!activeWorkspace) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([
      apiRequest<{ accounts: AccountDTO[] }>(`/api/v1/accounts?workspaceId=${activeWorkspace.id}`),
      apiRequest<{
        rows: TransactionDTO[];
        incomeMinor: string;
        expenseMinor: string;
      }>(`/api/v1/transactions?workspaceId=${activeWorkspace.id}&limit=10`),
      apiRequest<{ schedules: Array<{ kind: string; status: string; amountMinor: string }> }>(
        `/api/v1/schedules?workspaceId=${activeWorkspace.id}`
      ),
      apiRequest<{ goals: Array<{ protectedReserve: boolean; currentMinor: string }> }>(
        `/api/v1/goals?workspaceId=${activeWorkspace.id}`
      ),
    ])
      .then(([accRes, txRes, schRes, goalRes]) => {
        if (cancelled) return;
        setAccounts(accRes.accounts);
        setTransactions(txRes.rows);
        setIncomeMinor(txRes.incomeMinor);
        setExpenseMinor(txRes.expenseMinor);
        const upcomingDue = schRes.schedules
          .filter((s) => s.status === 'active' && s.kind === 'expense')
          .reduce((acc, s) => acc + BigInt(s.amountMinor), 0n);
        const protectedGoals = goalRes.goals
          .filter((g) => g.protectedReserve)
          .reduce((acc, g) => acc + BigInt(g.currentMinor), 0n);
        setDueMinor(upcomingDue);
        setReserveMinor(protectedGoals);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeWorkspace]);

  const currency = activeWorkspace?.currency ?? 'INR';
  const liquidMinor = accounts
    .filter((a) => !a.archivedAt && ['bank', 'cash', 'wallet', 'savings'].includes(a.type))
    .reduce((acc, a) => acc + BigInt(a.currentBalanceMinor), 0n);

  const allowance = computeAllowance({
    liquidMinor,
    dueMinor,
    reserveMinor,
    days: 20,
  });

  const fmt = (minor: bigint) => (masked ? '••••' : formatMoneyDisplay(minor, currency, 2, true));

  const chartLabels = transactions.slice(0, 7).reverse().map((t) => t.occurredOn.slice(5));
  const chartValues = transactions
    .slice(0, 7)
    .reverse()
    .map((t) => (masked ? 0 : Number(BigInt(t.amountMinor) / 100n)));

  const chartOptions: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: reducedMotion ? false : { duration: 750 },
    plugins: {
      legend: { display: false },
      tooltip: {
        enabled: !masked,
      },
    },
    scales: {
      x: { grid: { display: false }, ticks: { color: '#586D67', font: { size: 11 } } },
      y: {
        grid: { color: '#DFE8E4' },
        ticks: {
          color: '#586D67',
          font: { size: 11 },
          callback: (val) => (masked ? '••' : `₹${Number(val).toLocaleString('en-IN')}`),
        },
      },
    },
  };

  return (
    <Shell
      title={`Overview`}
      subtitle={`${activeWorkspace?.name ?? 'Personal'} · ${new Date().toLocaleDateString('en-IN', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })}`}
      onAddClick={onOpenAdd}
    >
      <div className="space-y-5">
        {/* Top 1.93 : 1 split */}
        <div className="grid grid-cols-1 min-[821px]:grid-cols-[1.93fr_1fr] gap-5">
          <section className="bg-white rounded-[20px] border border-[#DFE8E4] p-6 flex flex-col justify-between gap-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-b border-[#DFE8E4] pb-4">
              <div>
                <p className="text-[12px] text-[#586D67] font-medium">Total liquid balance</p>
                <p className="text-[26px] font-bold tabular-nums text-[#123D34]" aria-label={masked ? 'Hidden amount' : undefined}>
                  {loading ? '—' : fmt(liquidMinor)}
                </p>
              </div>
              <div>
                <p className="text-[12px] text-[#586D67] font-medium">Period income</p>
                <p className="text-[26px] font-bold tabular-nums text-[#00745B]">
                  {loading ? '—' : fmt(BigInt(incomeMinor))}
                </p>
              </div>
              <div>
                <p className="text-[12px] text-[#586D67] font-medium">Period expenses</p>
                <p className="text-[26px] font-bold tabular-nums text-[#123D34]">
                  {loading ? '—' : fmt(BigInt(expenseMinor))}
                </p>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-[19px] font-bold text-[#123D34]">Cash flow</h2>
                <span className="text-[12px] text-[#00745B] font-semibold">— Actual</span>
              </div>
              <div className="h-[190px]">
                {transactions.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-[13px] text-[#586D67] bg-[#F4F9F6] rounded-[14px]">
                    Add your first transaction to see your cash-flow curve.
                  </div>
                ) : (
                  <Line
                    data={{
                      labels: chartLabels,
                      datasets: [
                        {
                          label: 'Activity',
                          data: chartValues,
                          borderColor: '#00745B',
                          backgroundColor: 'rgba(41, 196, 145, 0.14)',
                          fill: true,
                          tension: 0.25,
                          pointRadius: 3,
                        },
                      ],
                    }}
                    options={chartOptions}
                  />
                )}
              </div>
            </div>
          </section>

          {/* Right Spendable Today card with Sun & Layered Emerald Hills */}
          <section className="relative overflow-hidden rounded-[20px] border border-[#DFE8E4] bg-[#E5F7EF] p-6 flex flex-col justify-between min-h-[320px]">
            <div className="relative z-10 space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-[19px] font-bold text-[#123D34]">Spendable today</h2>
                <Link
                  to="/forecast"
                  aria-label="Open forecast simulator"
                  className="w-9 h-9 rounded-full bg-white/80 inline-flex items-center justify-center text-[#00745B]"
                >
                  <ArrowRight className="w-4 h-4 -rotate-45" />
                </Link>
              </div>
              <p className="text-[42px] leading-[1.1] font-bold tabular-nums text-[#123D34]">
                {loading ? '—' : fmt(allowance.allowanceMinor)}
              </p>
              <p className="text-[13px] text-[#586D67]">
                {masked ? 'Amount hidden' : `${fmt(allowance.remainingMinor)} available over 20 days`}
              </p>
              {allowance.shortageMinor > 0n && (
                <p className="text-[13px] font-semibold text-[#B91C1C]">
                  Shortfall: {fmt(allowance.shortageMinor)}
                </p>
              )}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setShowBreakdown((v) => !v)}
                  className="inline-flex items-center gap-2 px-4 min-h-[40px] rounded-full bg-white text-[#123D34] text-[13px] font-semibold border border-[#DFE8E4] hover:bg-[#F4F9F6]"
                >
                  <span>→ {showBreakdown ? 'Hide breakdown' : 'See breakdown'}</span>
                </button>
              </div>
              {showBreakdown && (
                <div className="mt-3 p-3 rounded-[12px] bg-white/90 border border-[#DFE8E4] text-[12px] space-y-1 text-[#123D34]">
                  <p>Liquid balance: {fmt(liquidMinor)}</p>
                  <p>Unsettled commitments: {fmt(dueMinor)}</p>
                  <p>Protected reserve: {fmt(reserveMinor)}</p>
                </div>
              )}
            </div>

            {/* Decorative sun & emerald hills motif */}
            <svg
              aria-hidden="true"
              viewBox="0 0 400 130"
              className="absolute bottom-0 left-0 right-0 w-full h-[120px] pointer-events-none"
              preserveAspectRatio="none"
            >
              <circle cx="315" cy="52" r="32" fill="#F59E0B" opacity="0.78" />
              <path d="M0,95 Q95,45 190,85 T400,65 L400,130 L0,130 Z" fill="#29C491" opacity="0.45" />
              <path d="M0,110 Q120,65 240,100 T400,82 L400,130 L0,130 Z" fill="#00745B" opacity="0.75" />
              <path d="M180,130 Q220,105 265,98 Q230,112 215,130 Z" fill="#FFFFFF" opacity="0.65" />
            </svg>
          </section>
        </div>

        {/* Bottom row: Recent transactions & Accounts summary */}
        <div className="grid grid-cols-1 min-[821px]:grid-cols-[1.93fr_1fr] gap-5">
          <section className="bg-white rounded-[20px] border border-[#DFE8E4] p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[19px] font-bold text-[#123D34]">Recent transactions</h2>
              <Link to="/transactions" className="text-[13px] font-semibold text-[#00745B] hover:underline">
                View all
              </Link>
            </div>
            {transactions.length === 0 ? (
              <p className="text-[14px] text-[#586D67] py-4">No transactions recorded yet.</p>
            ) : (
              <ul className="divide-y divide-[#DFE8E4]">
                {transactions.slice(0, 5).map((tx) => {
                  const Icon =
                    tx.categoryId === 'transport'
                      ? Train
                      : tx.categoryId === 'groceries'
                        ? ShoppingBag
                        : Coffee;
                  const isPositive = tx.kind === 'income' || tx.kind === 'refund' || tx.kind === 'reimbursement';
                  return (
                    <li key={tx.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-10 h-10 rounded-full bg-[#F4F9F6] border border-[#DFE8E4] inline-flex items-center justify-center text-[#00745B] shrink-0">
                          <Icon className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-[14px] font-semibold text-[#123D34] truncate">{tx.merchant}</p>
                          <p className="text-[12px] text-[#586D67]">
                            {tx.occurredOn} · {tx.categoryId} · {tx.method.toUpperCase()}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-[14px] font-bold tabular-nums shrink-0 ${
                          isPositive ? 'text-[#00745B]' : 'text-[#123D34]'
                        }`}
                      >
                        {masked ? '••••' : `${isPositive ? '+' : '−'}${formatMoneyDisplay(BigInt(tx.amountMinor), currency, 2, true)}`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="bg-white rounded-[20px] border border-[#DFE8E4] p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-[19px] font-bold text-[#123D34]">Accounts</h2>
              <Link to="/accounts" className="text-[13px] font-semibold text-[#00745B] hover:underline">
                Manage
              </Link>
            </div>
            <ul className="space-y-3">
              {accounts.slice(0, 4).map((acc) => (
                <li key={acc.id} className="flex items-center justify-between gap-2 text-[14px]">
                  <span className="flex items-center gap-2 text-[#123D34] font-medium truncate">
                    <Wallet className="w-4 h-4 text-[#00745B] shrink-0" aria-hidden="true" />
                    <span className="truncate">{acc.label}</span>
                  </span>
                  <span className="font-semibold tabular-nums">
                    {fmt(BigInt(acc.currentBalanceMinor))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </Shell>
  );
}
