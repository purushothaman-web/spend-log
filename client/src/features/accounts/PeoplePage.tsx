import React, { useEffect, useState } from 'react';
import type { AccountDTO } from '@spendlog/contracts';
import { formatMoneyDisplay, parseDecimalToMinor } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';

interface ContactItem {
  id: string;
  name: string;
  note: string;
  netBalanceMinor: string;
  revision: number;
}

export function PeoplePage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked } = useWorkspace();
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [accounts, setAccounts] = useState<AccountDTO[]>([]);
  const [name, setName] = useState('');
  const [settleTarget, setSettleTarget] = useState<ContactItem | null>(null);
  const [settleAmount, setSettleAmount] = useState('');
  const [accountId, setAccountId] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    if (!activeWorkspace) return;
    const [cRes, aRes] = await Promise.all([
      apiRequest<{ contacts: ContactItem[] }>(`/api/v1/contacts?workspaceId=${activeWorkspace.id}`),
      apiRequest<{ accounts: AccountDTO[] }>(`/api/v1/accounts?workspaceId=${activeWorkspace.id}`),
    ]);
    setContacts(cRes.contacts);
    const active = aRes.accounts.filter((a) => !a.archivedAt);
    setAccounts(active);
    if (!accountId && active[0]) setAccountId(active[0].id);
  };

  useEffect(() => {
    loadData();
  }, [activeWorkspace]);

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    await apiRequest('/api/v1/contacts', {
      method: 'POST',
      body: JSON.stringify({ workspaceId: activeWorkspace.id, name }),
    });
    setName('');
    await loadData();
  };

  const handleSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settleTarget) return;
    setError(null);
    try {
      const amountMinor = parseDecimalToMinor(settleAmount).toString();
      await apiRequest(`/api/v1/contacts/${settleTarget.id}/settle`, {
        method: 'POST',
        body: JSON.stringify({
          accountId,
          amountMinor,
          occurredOn: new Date().toISOString().slice(0, 10),
          expectedRevision: settleTarget.revision,
        }),
      });
      setSettleTarget(null);
      setSettleAmount('');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Settlement failed');
    }
  };

  const currency = activeWorkspace?.currency ?? 'INR';

  return (
    <Shell title="People & Splits" subtitle="Track friend receivables, payables, and partial settlements" onAddClick={onOpenAdd}>
      <div className="space-y-5">
        {error && <div role="alert" className="p-3.5 rounded-[12px] bg-[#FEE2E2] text-[#B91C1C] text-[14px]">{error}</div>}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-white rounded-[18px] border border-[#DFE8E4] divide-y divide-[#DFE8E4]">
            {contacts.length === 0 ? (
              <p className="p-6 text-[14px] text-[#586D67]">No contacts added yet.</p>
            ) : (
              contacts.map((c) => {
                const nb = BigInt(c.netBalanceMinor);
                return (
                  <div key={c.id} className="p-5 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[15px] font-bold">{c.name}</p>
                      <p className="text-[12px] text-[#586D67]">
                        {nb > 0n ? 'Owes you' : nb < 0n ? 'You owe' : 'Settled'}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[16px] font-bold tabular-nums">
                        {masked ? '••••' : formatMoneyDisplay(nb < 0n ? -nb : nb, currency, 2, true)}
                      </span>
                      {nb !== 0n && (
                        <button
                          type="button"
                          onClick={() => setSettleTarget(c)}
                          className="min-h-[38px] px-3 rounded-[10px] bg-[#E5F7EF] text-[#00745B] text-[13px] font-semibold"
                        >
                          Settle
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-4 h-fit">
            <h2 className="text-[19px] font-bold">Add contact</h2>
            <form onSubmit={handleAddContact} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Friend or contact name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <button type="submit" className="w-full min-h-[44px] rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]">
                Add contact
              </button>
            </form>
          </section>
        </div>

        {settleTarget && (
          <section className="bg-white rounded-[18px] border border-[#00745B] p-6 max-w-[480px] space-y-3">
            <h3 className="text-[16px] font-bold">Settle with {settleTarget.name}</h3>
            <form onSubmit={handleSettle} className="space-y-3">
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.label}</option>
                ))}
              </select>
              <input
                type="text"
                inputMode="decimal"
                required
                placeholder="Settlement amount"
                value={settleAmount}
                onChange={(e) => setSettleAmount(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <div className="flex gap-3">
                <button type="submit" className="min-h-[44px] px-4 rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]">
                  Record settlement
                </button>
                <button type="button" onClick={() => setSettleTarget(null)} className="min-h-[44px] px-4 rounded-[12px] border border-[#DFE8E4] text-[14px]">
                  Cancel
                </button>
              </div>
            </form>
          </section>
        )}
      </div>
    </Shell>
  );
}
