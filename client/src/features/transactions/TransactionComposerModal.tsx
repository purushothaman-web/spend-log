import React, { useState, useEffect } from 'react';
import { X, Sparkles, Receipt } from 'lucide-react';
import {
  PAYMENT_METHODS,
  TRANSACTION_KINDS,
  type AccountDTO,
  type PaymentMethod,
  type TransactionDTO,
  type TransactionKind,
} from '@spendlog/contracts';
import { parseDecimalToMinor, parseSmartEntries, type SmartEntryProposal } from '@spendlog/finance';
import { apiRequest } from '../../lib/apiClient';
import { useWorkspace } from '../../context/WorkspaceContext';

export function TransactionComposerModal({
  open,
  onClose,
  onSaved,
  editing,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  editing?: TransactionDTO | null;
}) {
  const { activeWorkspace } = useWorkspace();
  const [tab, setTab] = useState<'manual' | 'smart' | 'receipt'>('manual');
  const [accounts, setAccounts] = useState<AccountDTO[]>([]);
  const [kind, setKind] = useState<TransactionKind>('expense');
  const [amountInput, setAmountInput] = useState('');
  const [merchant, setMerchant] = useState('');
  const [categoryId, setCategoryId] = useState('food');
  const [accountId, setAccountId] = useState('');
  const [targetAccountId, setTargetAccountId] = useState('');
  const [occurredOn, setOccurredOn] = useState(() => new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState<PaymentMethod>('upi');
  const [notes, setNotes] = useState('');
  const [smartText, setSmartText] = useState('');
  const [proposals, setProposals] = useState<SmartEntryProposal[]>([]);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !activeWorkspace) return;
    apiRequest<{ accounts: AccountDTO[] }>(`/api/v1/accounts?workspaceId=${activeWorkspace.id}`).then(
      (res) => {
        const active = res.accounts.filter((a) => !a.archivedAt);
        setAccounts(active);
        if (!accountId && active[0]) setAccountId(active[0].id);
        if (!targetAccountId && active[1]) setTargetAccountId(active[1].id);
      }
    );
  }, [open, activeWorkspace]);

  useEffect(() => {
    if (editing) {
      setTab('manual');
      setKind(editing.kind);
      setAmountInput((Number(editing.amountMinor) / 100).toFixed(2));
      setMerchant(editing.merchant);
      setCategoryId(editing.categoryId);
      setAccountId(editing.accountId);
      setTargetAccountId(editing.targetAccountId ?? '');
      setOccurredOn(editing.occurredOn);
      setMethod(editing.method);
      setNotes(editing.notes);
    } else {
      setKind('expense');
      setAmountInput('');
      setMerchant('');
      setCategoryId('food');
      setOccurredOn(new Date().toISOString().slice(0, 10));
      setMethod('upi');
      setNotes('');
    }
    setError(null);
  }, [editing, open]);

  if (!open || !activeWorkspace) return null;

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const amountMinor = parseDecimalToMinor(amountInput).toString();
      if (editing) {
        await apiRequest(`/api/v1/transactions/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            merchant,
            categoryId,
            amountMinor,
            occurredOn,
            method,
            notes,
            expectedRevision: editing.revision,
          }),
        });
      } else {
        await apiRequest('/api/v1/transactions', {
          method: 'POST',
          headers: { 'Idempotency-Key': `web-${crypto.randomUUID()}` },
          body: JSON.stringify({
            workspaceId: activeWorkspace.id,
            accountId,
            ...(kind === 'transfer' || kind === 'repayment' ? { targetAccountId } : {}),
            kind,
            amountMinor,
            currency: activeWorkspace.currency,
            occurredOn,
            merchant,
            categoryId,
            method,
            notes,
          }),
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save transaction');
    } finally {
      setBusy(false);
    }
  };

  const handleParseSmart = () => {
    const todayIso = new Date().toISOString().slice(0, 10);
    setProposals(
      parseSmartEntries(
        smartText,
        todayIso,
        accounts.map((a) => ({ id: a.id, label: a.label }))
      )
    );
  };

  const handleCommitSmart = async () => {
    setBusy(true);
    setError(null);
    try {
      for (const p of proposals.filter((x) => x.selected && BigInt(x.amountMinor) > 0n)) {
        await apiRequest('/api/v1/transactions', {
          method: 'POST',
          headers: { 'Idempotency-Key': `smart-${crypto.randomUUID()}` },
          body: JSON.stringify({
            workspaceId: activeWorkspace.id,
            accountId,
            kind: p.kind,
            amountMinor: p.amountMinor,
            currency: activeWorkspace.currency,
            occurredOn: p.occurredOn,
            merchant: p.merchant,
            categoryId: p.categoryId,
            method: p.method,
          }),
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save smart entries');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#123D34]/30 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={editing ? 'Edit transaction' : 'Add transaction'}
    >
      <div className="w-full max-w-[495px] max-h-[90svh] overflow-y-auto bg-white rounded-t-[20px] sm:rounded-[20px] border border-[#DFE8E4] p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[19px] font-bold text-[#123D34]">
            {editing ? 'Edit transaction' : 'Add transaction'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close composer"
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl hover:bg-[#F4F9F6]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!editing && (
          <div className="grid grid-cols-3 gap-1 p-1 rounded-[12px] bg-[#F4F9F6] border border-[#DFE8E4]">
            <button
              type="button"
              onClick={() => setTab('manual')}
              className={`min-h-[38px] rounded-[9px] text-[13px] font-semibold ${
                tab === 'manual' ? 'bg-white text-[#00745B] shadow-sm' : 'text-[#586D67]'
              }`}
            >
              Manual
            </button>
            <button
              type="button"
              onClick={() => setTab('smart')}
              className={`min-h-[38px] rounded-[9px] text-[13px] font-semibold inline-flex items-center justify-center gap-1 ${
                tab === 'smart' ? 'bg-white text-[#00745B] shadow-sm' : 'text-[#586D67]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" /> Smart
            </button>
            <button
              type="button"
              onClick={() => setTab('receipt')}
              className={`min-h-[38px] rounded-[9px] text-[13px] font-semibold inline-flex items-center justify-center gap-1 ${
                tab === 'receipt' ? 'bg-white text-[#00745B] shadow-sm' : 'text-[#586D67]'
              }`}
            >
              <Receipt className="w-3.5 h-3.5" /> Receipt
            </button>
          </div>
        )}

        {error && (
          <div role="alert" className="p-3 rounded-[12px] bg-[#FEE2E2] text-[#B91C1C] text-[13px]">
            {error}
          </div>
        )}

        {tab === 'manual' && (
          <form onSubmit={handleManualSubmit} className="space-y-3.5">
            {!editing && (
              <div>
                <label htmlFor="tx-kind" className="block text-[12px] font-semibold text-[#586D67] mb-1">
                  Type
                </label>
                <select
                  id="tx-kind"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as TransactionKind)}
                  className="w-full min-h-[44px] px-3 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
                >
                  {TRANSACTION_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="tx-amt" className="block text-[12px] font-semibold text-[#586D67] mb-1">
                  Amount ({activeWorkspace.currency})
                </label>
                <input
                  id="tx-amt"
                  type="text"
                  inputMode="decimal"
                  required
                  placeholder="180.00"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[12px] border border-[#DFE8E4] text-[14px] tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="tx-date" className="block text-[12px] font-semibold text-[#586D67] mb-1">
                  Date
                </label>
                <input
                  id="tx-date"
                  type="date"
                  required
                  value={occurredOn}
                  onChange={(e) => setOccurredOn(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[12px] border border-[#DFE8E4] text-[14px]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="tx-merchant" className="block text-[12px] font-semibold text-[#586D67] mb-1">
                Merchant or description
              </label>
              <input
                id="tx-merchant"
                type="text"
                required
                placeholder="A2B Coffee"
                value={merchant}
                onChange={(e) => setMerchant(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="tx-cat" className="block text-[12px] font-semibold text-[#586D67] mb-1">
                  Category
                </label>
                <input
                  id="tx-cat"
                  type="text"
                  required
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[12px] border border-[#DFE8E4] text-[14px]"
                />
              </div>
              <div>
                <label htmlFor="tx-method" className="block text-[12px] font-semibold text-[#586D67] mb-1">
                  Method
                </label>
                <select
                  id="tx-method"
                  value={method}
                  onChange={(e) => setMethod(e.target.value as PaymentMethod)}
                  className="w-full min-h-[44px] px-3 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!editing && (
              <div>
                <label htmlFor="tx-acc" className="block text-[12px] font-semibold text-[#586D67] mb-1">
                  Account
                </label>
                <select
                  id="tx-acc"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {!editing && (kind === 'transfer' || kind === 'repayment') && (
              <div>
                <label htmlFor="tx-target" className="block text-[12px] font-semibold text-[#586D67] mb-1">
                  Target account
                </label>
                <select
                  id="tx-target"
                  value={targetAccountId}
                  onChange={(e) => setTargetAccountId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
                >
                  {accounts
                    .filter((a) => a.id !== accountId)
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] rounded-[12px] bg-[#00745B] hover:bg-[#005F4A] text-white font-semibold text-[14px]"
            >
              {busy ? 'Saving...' : editing ? 'Save changes' : 'Save transaction'}
            </button>
          </form>
        )}

        {tab === 'smart' && (
          <div className="space-y-4">
            <p className="text-[13px] text-[#586D67]">
              Enter English, Tamil, or Tanglish entries (e.g. &ldquo;Nethu petrol 500, lunch 180, coffee 60 SBI UPI&rdquo;).
            </p>
            <textarea
              rows={3}
              value={smartText}
              onChange={(e) => setSmartText(e.target.value)}
              placeholder="Nethu petrol 500, A2B Coffee 180..."
              className="w-full p-3 rounded-[12px] border border-[#DFE8E4] text-[14px]"
            />
            <button
              type="button"
              onClick={handleParseSmart}
              className="min-h-[44px] px-4 rounded-[12px] bg-[#E5F7EF] text-[#00745B] font-semibold text-[14px]"
            >
              Preview entries
            </button>

            {proposals.length > 0 && (
              <div className="space-y-2 border-t border-[#DFE8E4] pt-3">
                {proposals.map((p, idx) => (
                  <div key={p.id} className="p-3 rounded-[12px] bg-[#F4F9F6] border border-[#DFE8E4] flex items-center justify-between gap-2 text-[13px]">
                    <label className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={p.selected}
                        onChange={(e) =>
                          setProposals((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, selected: e.target.checked } : x))
                          )
                        }
                        className="w-4 h-4 accent-[#00745B]"
                      />
                      <span className="truncate font-semibold">{p.merchant}</span>
                      <span className="text-[#586D67]">({p.occurredOn} · {p.categoryId})</span>
                    </label>
                    <span className="font-bold tabular-nums">₹{(Number(p.amountMinor) / 100).toFixed(2)}</span>
                  </div>
                ))}
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCommitSmart}
                  className="w-full min-h-[44px] rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]"
                >
                  Confirm and save selected
                </button>
              </div>
            )}
          </div>
        )}

        {tab === 'receipt' && (
          <div className="space-y-4">
            <p className="text-[13px] text-[#586D67]">
              Select a receipt image to preview locally, then enter or verify details in Manual entry.
            </p>
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                const reader = new FileReader();
                reader.onload = () => setReceiptPreview(String(reader.result));
                reader.readAsDataURL(file);
              }}
              className="text-[13px]"
            />
            {receiptPreview && (
              <img src={receiptPreview} alt="Receipt preview" className="max-h-[200px] rounded-[12px] border border-[#DFE8E4]" />
            )}
            <button
              type="button"
              onClick={() => setTab('manual')}
              className="w-full min-h-[44px] rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]"
            >
              Review in Manual entry
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
