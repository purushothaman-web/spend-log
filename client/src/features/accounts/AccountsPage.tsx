import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Wallet, Archive, CheckCircle2 } from 'lucide-react';
import { ACCOUNT_TYPES, type AccountDTO, type AccountType } from '@spendlog/contracts';
import { formatMoneyDisplay, parseDecimalToMinor } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';

export function AccountsPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked } = useWorkspace();
  const [accounts, setAccounts] = useState<AccountDTO[]>([]);
  const [label, setLabel] = useState('');
  const [type, setType] = useState<AccountType>('bank');
  const [openingInput, setOpeningInput] = useState('0');
  const [reconcileAcc, setReconcileAcc] = useState<AccountDTO | null>(null);
  const [stmtInput, setStmtInput] = useState('');
  const [reason, setReason] = useState('Statement reconciliation');

  const loadAccounts = async () => {
    if (!activeWorkspace) return;
    const res = await apiRequest<{ accounts: AccountDTO[] }>(
      `/api/v1/accounts?workspaceId=${activeWorkspace.id}`
    );
    setAccounts(res.accounts);
  };

  useEffect(() => {
    loadAccounts();
  }, [activeWorkspace]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    const openingBalanceMinor = parseDecimalToMinor(openingInput || '0', {
      allowZero: true,
      allowNegative: true,
    }).toString();
    await apiRequest('/api/v1/accounts', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: activeWorkspace.id,
        label,
        type,
        openingBalanceMinor,
        openingDate: new Date().toISOString().slice(0, 10),
      }),
    });
    setLabel('');
    setOpeningInput('0');
    await loadAccounts();
  };

  const handleToggleArchive = async (acc: AccountDTO) => {
    await apiRequest(`/api/v1/accounts/${acc.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ archived: !acc.archivedAt, expectedRevision: acc.revision }),
    });
    await loadAccounts();
  };

  const handleReconcile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reconcileAcc) return;
    const statementBalanceMinor = parseDecimalToMinor(stmtInput, {
      allowZero: true,
      allowNegative: true,
    }).toString();
    await apiRequest(`/api/v1/accounts/${reconcileAcc.id}/reconcile`, {
      method: 'POST',
      body: JSON.stringify({
        statementBalanceMinor,
        occurredOn: new Date().toISOString().slice(0, 10),
        reason,
        confirm: true,
      }),
    });
    setReconcileAcc(null);
    setStmtInput('');
    await loadAccounts();
  };

  const currency = activeWorkspace?.currency ?? 'INR';

  return (
    <Shell title="Accounts" subtitle="Bank, cash, wallets, cards, loans, and reconciliation" onAddClick={onOpenAdd}>
      <div className="space-y-5">
        <nav aria-label="Accounts sections" className="flex flex-wrap gap-2 border-b border-[#DFE8E4] pb-3">
          <Link to="/accounts" className="px-3.5 py-2 rounded-[10px] bg-[#00745B] text-white text-[13px] font-semibold">
            All accounts
          </Link>
          <Link to="/accounts/people" className="px-3.5 py-2 rounded-[10px] bg-white border border-[#DFE8E4] text-[#123D34] text-[13px] font-semibold">
            People & Splits
          </Link>
          <Link to="/accounts/net-worth" className="px-3.5 py-2 rounded-[10px] bg-white border border-[#DFE8E4] text-[#123D34] text-[13px] font-semibold">
            Net Worth
          </Link>
        </nav>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 space-y-3">
            {accounts.map((acc) => (
              <div key={acc.id} className="bg-white rounded-[18px] border border-[#DFE8E4] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 rounded-full bg-[#E5F7EF] text-[#00745B] inline-flex items-center justify-center">
                    <Wallet className="w-5 h-5" />
                  </span>
                  <div>
                    <p className="text-[16px] font-bold text-[#123D34]">
                      {acc.label} {acc.archivedAt && <span className="text-[12px] text-[#586D67]">(Archived)</span>}
                    </p>
                    <p className="text-[12px] text-[#586D67] uppercase">{acc.type.replace('_', ' ')}</p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[19px] font-bold tabular-nums">
                    {masked ? '••••' : formatMoneyDisplay(BigInt(acc.currentBalanceMinor), currency, 2, true)}
                  </span>
                  {!acc.archivedAt && (
                    <button
                      type="button"
                      onClick={() => setReconcileAcc(acc)}
                      className="min-h-[38px] px-3 rounded-[10px] border border-[#DFE8E4] text-[13px] font-semibold inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#00745B]" /> Reconcile
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleToggleArchive(acc)}
                    className="min-h-[38px] px-3 rounded-[10px] border border-[#DFE8E4] text-[13px] font-semibold inline-flex items-center gap-1"
                  >
                    <Archive className="w-3.5 h-3.5" /> {acc.archivedAt ? 'Restore' : 'Archive'}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-4 h-fit">
            <h2 className="text-[19px] font-bold">Add account</h2>
            <form onSubmit={handleCreate} className="space-y-3">
              <input
                type="text"
                required
                placeholder="Account label (e.g. HDFC Savings)"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <select
                value={type}
                onChange={(e) => setType(e.target.value as AccountType)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
              >
                {ACCOUNT_TYPES.map((t) => (
                  <option key={t} value={t}>{t.replace('_', ' ')}</option>
                ))}
              </select>
              <input
                type="text"
                inputMode="decimal"
                placeholder="Opening balance"
                value={openingInput}
                onChange={(e) => setOpeningInput(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]"
              >
                Create account
              </button>
            </form>
          </section>
        </div>

        {reconcileAcc && (
          <section className="bg-white rounded-[18px] border border-[#00745B] p-6 max-w-[520px] space-y-3">
            <h3 className="text-[16px] font-bold">Reconcile {reconcileAcc.label}</h3>
            <form onSubmit={handleReconcile} className="space-y-3">
              <input
                type="text"
                inputMode="decimal"
                required
                placeholder="Actual statement balance"
                value={stmtInput}
                onChange={(e) => setStmtInput(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <input
                type="text"
                required
                placeholder="Reason for adjustment"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <div className="flex gap-3">
                <button type="submit" className="min-h-[44px] px-4 rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]">
                  Confirm adjustment
                </button>
                <button type="button" onClick={() => setReconcileAcc(null)} className="min-h-[44px] px-4 rounded-[12px] border border-[#DFE8E4] text-[14px]">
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
