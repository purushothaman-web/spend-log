import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatMoneyDisplay } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';

interface ReportData {
  filteredCount: number;
  fullPeriodCount: number;
  incomeMinor: string;
  expenseMinor: string;
  netMinor: string;
  currency: string;
  categoryBreakdown: Array<{ categoryId: string; amountMinor: string }>;
}

export function AnalyticsPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked } = useWorkspace();
  const [report, setReport] = useState<ReportData | null>(null);

  useEffect(() => {
    if (!activeWorkspace) return;
    apiRequest<ReportData>(`/api/v1/reports?workspaceId=${activeWorkspace.id}`).then(setReport);
  }, [activeWorkspace]);

  const currency = report?.currency ?? activeWorkspace?.currency ?? 'INR';
  const fmt = (val?: string) =>
    !val ? '—' : masked ? '••••' : formatMoneyDisplay(BigInt(val), currency, 2, true);

  return (
    <Shell title="Analytics" subtitle="Category distribution, cash flows, and accessible data tables" onAddClick={onOpenAdd}>
      <div className="space-y-5">
        <nav aria-label="Analytics sections" className="flex flex-wrap gap-2 border-b border-[#DFE8E4] pb-3">
          <Link to="/analytics" className="px-3.5 py-2 rounded-[10px] bg-[#00745B] text-white text-[13px] font-semibold">
            Reports
          </Link>
          <Link to="/analytics/health" className="px-3.5 py-2 rounded-[10px] bg-white border border-[#DFE8E4] text-[#123D34] text-[13px] font-semibold">
            Health score
          </Link>
          <Link to="/analytics/replay" className="px-3.5 py-2 rounded-[10px] bg-white border border-[#DFE8E4] text-[#123D34] text-[13px] font-semibold">
            Replay
          </Link>
          <Link to="/analytics/export" className="px-3.5 py-2 rounded-[10px] bg-white border border-[#DFE8E4] text-[#123D34] text-[13px] font-semibold">
            Export
          </Link>
        </nav>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="bg-white rounded-[18px] border border-[#DFE8E4] p-6">
            <p className="text-[12px] text-[#586D67]">Income</p>
            <p className="text-[26px] font-bold tabular-nums text-[#00745B]">{fmt(report?.incomeMinor)}</p>
          </div>
          <div className="bg-white rounded-[18px] border border-[#DFE8E4] p-6">
            <p className="text-[12px] text-[#586D67]">Expenses</p>
            <p className="text-[26px] font-bold tabular-nums text-[#123D34]">{fmt(report?.expenseMinor)}</p>
          </div>
          <div className="bg-white rounded-[18px] border border-[#DFE8E4] p-6">
            <p className="text-[12px] text-[#586D67]">Net movement ({report?.filteredCount ?? 0} of {report?.fullPeriodCount ?? 0})</p>
            <p className="text-[26px] font-bold tabular-nums text-[#123D34]">{fmt(report?.netMinor)}</p>
          </div>
        </div>

        {/* Accessible table alternative */}
        <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 overflow-x-auto">
          <h2 className="text-[19px] font-bold mb-4">Category breakdown</h2>
          <table className="w-full text-left text-[14px]">
            <thead>
              <tr className="border-b border-[#DFE8E4] text-[#586D67]">
                <th className="py-2 pr-4">Category</th>
                <th className="py-2 text-right">Amount ({currency})</th>
              </tr>
            </thead>
            <tbody>
              {(report?.categoryBreakdown ?? []).map((c) => (
                <tr key={c.categoryId} className="border-b border-[#DFE8E4]/60">
                  <td className="py-2.5 pr-4 capitalize font-medium">{c.categoryId}</td>
                  <td className="py-2.5 text-right font-bold tabular-nums">{fmt(c.amountMinor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </Shell>
  );
}
