import { useEffect, useState } from 'react';
import { formatMoneyDisplay } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';

interface NetWorthData {
  assetsMinor: string;
  liabilitiesMinor: string;
  netWorthMinor: string;
  currency: string;
}

export function NetWorthPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked } = useWorkspace();
  const [data, setData] = useState<NetWorthData | null>(null);

  useEffect(() => {
    if (!activeWorkspace) return;
    apiRequest<NetWorthData>(`/api/v1/net-worth?workspaceId=${activeWorkspace.id}`).then(setData);
  }, [activeWorkspace]);

  const currency = data?.currency ?? activeWorkspace?.currency ?? 'INR';
  const fmt = (val?: string) =>
    !val ? '—' : masked ? '••••' : formatMoneyDisplay(BigInt(val), currency, 2, true);

  return (
    <Shell title="Net worth" subtitle="Assets, receivables, liabilities, and manual valuations" onAddClick={onOpenAdd}>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="bg-white rounded-[18px] border border-[#DFE8E4] p-6">
          <p className="text-[12px] text-[#586D67]">Total assets</p>
          <p className="text-[26px] font-bold tabular-nums text-[#00745B]">{fmt(data?.assetsMinor)}</p>
        </div>
        <div className="bg-white rounded-[18px] border border-[#DFE8E4] p-6">
          <p className="text-[12px] text-[#586D67]">Total liabilities</p>
          <p className="text-[26px] font-bold tabular-nums text-[#123D34]">{fmt(data?.liabilitiesMinor)}</p>
        </div>
        <div className="bg-white rounded-[18px] border border-[#DFE8E4] p-6">
          <p className="text-[12px] text-[#586D67]">Net worth</p>
          <p className="text-[26px] font-bold tabular-nums text-[#123D34]">{fmt(data?.netWorthMinor)}</p>
        </div>
      </div>
    </Shell>
  );
}
