import { useEffect, useState } from 'react';
import { formatMoneyDisplay } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';

interface MerchantSummary {
  merchant: string;
  visits: number;
  totalMinor: string;
  averageMinor: string;
  lastDate: string;
  categories: string[];
}

export function MerchantsPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked } = useWorkspace();
  const [merchants, setMerchants] = useState<MerchantSummary[]>([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!activeWorkspace) return;
    apiRequest<{ merchants: MerchantSummary[] }>(`/api/v1/merchants?workspaceId=${activeWorkspace.id}`).then(
      (res) => setMerchants(res.merchants)
    );
  }, [activeWorkspace]);

  const currency = activeWorkspace?.currency ?? 'INR';
  const filtered = merchants.filter((m) =>
    m.merchant.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <Shell title="Merchants" subtitle="Normalized merchant totals, frequency, and average ticket" onAddClick={onOpenAdd}>
      <div className="space-y-4">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter merchants..."
          aria-label="Filter merchants"
          className="w-full max-w-[380px] min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
        />
        <section className="bg-white rounded-[18px] border border-[#DFE8E4] overflow-hidden">
          {filtered.length === 0 ? (
            <p className="p-6 text-[14px] text-[#586D67]">No merchant activity recorded yet.</p>
          ) : (
            <ul className="divide-y divide-[#DFE8E4]">
              {filtered.map((m) => (
                <li key={m.merchant} className="px-5 py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-[14px] font-semibold text-[#123D34]">{m.merchant}</p>
                    <p className="text-[12px] text-[#586D67]">
                      {m.visits} visits · Last {m.lastDate} · {m.categories.join(', ')}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[14px] font-bold tabular-nums">
                      {masked ? '••••' : formatMoneyDisplay(BigInt(m.totalMinor), currency, 2, true)}
                    </p>
                    <p className="text-[12px] text-[#586D67] tabular-nums">
                      Avg {masked ? '••••' : formatMoneyDisplay(BigInt(m.averageMinor), currency, 2, true)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Shell>
  );
}
