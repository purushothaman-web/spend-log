import { useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { formatMoneyDisplay } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';

interface InboxItem {
  evidenceKey: string;
  evidenceSignature: string;
  kind: string;
  title: string;
  reason: string;
  occurredOn: string;
  amountMinor: string;
}

export function InboxPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked } = useWorkspace();
  const [items, setItems] = useState<InboxItem[]>([]);

  const loadItems = async () => {
    if (!activeWorkspace) return;
    const res = await apiRequest<{ items: InboxItem[] }>(
      `/api/v1/inbox?workspaceId=${activeWorkspace.id}`
    );
    setItems(res.items);
  };

  useEffect(() => {
    loadItems();
  }, [activeWorkspace]);

  const handleResolve = async (item: InboxItem, status: 'confirmed' | 'dismissed') => {
    if (!activeWorkspace) return;
    await apiRequest('/api/v1/inbox/resolve', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: activeWorkspace.id,
        evidenceKey: item.evidenceKey,
        evidenceSignature: item.evidenceSignature,
        status,
      }),
    });
    await loadItems();
  };

  const currency = activeWorkspace?.currency ?? 'INR';

  return (
    <Shell title="Financial Inbox" subtitle="Anomalies, uncategorized entries, and review items" onAddClick={onOpenAdd}>
      <section className="bg-white rounded-[18px] border border-[#DFE8E4] divide-y divide-[#DFE8E4]">
        {items.length === 0 ? (
          <p className="p-6 text-[14px] text-[#586D67]">Inbox is clear. No pending items require attention.</p>
        ) : (
          items.map((item) => (
            <div key={item.evidenceKey} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-[15px] font-bold text-[#123D34]">{item.title}</p>
                <p className="text-[13px] text-[#586D67]">
                  {item.occurredOn} · {item.reason} ·{' '}
                  {masked ? '••••' : formatMoneyDisplay(BigInt(item.amountMinor), currency, 2, true)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleResolve(item, 'confirmed')}
                  className="min-h-[38px] px-3 rounded-[10px] bg-[#00745B] text-white text-[13px] font-semibold inline-flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" /> Confirm
                </button>
                <button
                  type="button"
                  onClick={() => handleResolve(item, 'dismissed')}
                  className="min-h-[38px] px-3 rounded-[10px] border border-[#DFE8E4] text-[13px] font-semibold inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" /> Dismiss
                </button>
              </div>
            </div>
          ))
        )}
      </section>
    </Shell>
  );
}
