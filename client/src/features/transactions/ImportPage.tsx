import React, { useEffect, useState } from 'react';
import { Upload, RotateCcw } from 'lucide-react';
import type { AccountDTO } from '@spendlog/contracts';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';
import { normalizeDateCell, parseAmountCell, type ParsedStatementResult } from '../../workers/statementParser.worker';

interface EvaluatedRow {
  rowId: string;
  occurredOn: string;
  merchant: string;
  amountMinor: string;
  kind: 'expense' | 'income';
  status: 'ready' | 'possible_match' | 'confirmed_replay' | 'invalid';
  warning?: string;
}

export function ImportPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace } = useWorkspace();
  const [accounts, setAccounts] = useState<AccountDTO[]>([]);
  const [accountId, setAccountId] = useState('');
  const [batches, setBatches] = useState<Array<{ id: string; fileName: string; status: string; committedCount: number }>>([]);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [evaluated, setEvaluated] = useState<EvaluatedRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadMeta = async () => {
    if (!activeWorkspace) return;
    const [accRes, impRes] = await Promise.all([
      apiRequest<{ accounts: AccountDTO[] }>(`/api/v1/accounts?workspaceId=${activeWorkspace.id}`),
      apiRequest<{ batches: Array<{ id: string; fileName: string; status: string; committedCount: number }> }>(
        `/api/v1/imports?workspaceId=${activeWorkspace.id}`
      ),
    ]);
    setAccounts(accRes.accounts.filter((a) => !a.archivedAt));
    if (!accountId && accRes.accounts[0]) setAccountId(accRes.accounts[0].id);
    setBatches(impRes.batches);
  };

  useEffect(() => {
    loadMeta();
  }, [activeWorkspace]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeWorkspace || !accountId) return;
    setError(null);
    setNotice(null);

    const buffer = await file.arrayBuffer();
    const worker = new Worker(new URL('../../workers/statementParser.worker.ts', import.meta.url), {
      type: 'module',
    });

    worker.onmessage = async (msg: MessageEvent<ParsedStatementResult & { error?: string }>) => {
      worker.terminate();
      if (msg.data.error) {
        setError(msg.data.error);
        return;
      }
      const candidates = msg.data.rawRows.map((cols, idx) => {
        const occurredOn = normalizeDateCell(cols[0] ?? '') ?? 'invalid';
        const merchant = (cols[1] ?? '').trim() || 'Statement row';
        const parsedAmt = parseAmountCell(cols[2] ?? '') ?? '0';
        const signed = BigInt(parsedAmt);
        return {
          rowId: `row-${idx + 1}`,
          occurredOn,
          merchant,
          amountMinor: (signed < 0n ? -signed : signed).toString(),
          kind: (signed < 0n ? 'expense' : 'income') as 'expense' | 'income',
        };
      });

      const prev = await apiRequest<{
        batchId: string;
        isRepeatedFile: boolean;
        evaluatedRows: EvaluatedRow[];
      }>('/api/v1/imports/preview', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: activeWorkspace.id,
          accountId,
          fileFingerprint: `${file.name}:${file.size}`,
          fileName: file.name,
          rows: candidates,
        }),
      });
      setBatchId(prev.batchId);
      setEvaluated(prev.evaluatedRows);
      setSelectedIds(new Set(prev.evaluatedRows.filter((r) => r.status === 'ready').map((r) => r.rowId)));
      if (prev.isRepeatedFile) {
        setNotice('Warning: This file fingerprint was already committed previously.');
      }
    };

    worker.postMessage({ fileName: file.name, buffer }, [buffer]);
  };

  const handleCommit = async () => {
    if (!batchId) return;
    const acceptedRows = evaluated
      .filter((r) => selectedIds.has(r.rowId) && r.status !== 'invalid')
      .map((r) => ({
        rowId: r.rowId,
        occurredOn: r.occurredOn,
        merchant: r.merchant,
        amountMinor: r.amountMinor,
        kind: r.kind,
        categoryId: 'general',
      }));
    const res = await apiRequest<{ committedCount: number }>('/api/v1/imports/commit', {
      method: 'POST',
      body: JSON.stringify({ batchId, acceptedRows, enforceReconciliation: false }),
    });
    setNotice(`Committed ${res.committedCount} entries.`);
    setBatchId(null);
    setEvaluated([]);
    await loadMeta();
  };

  const handleRollback = async (id: string) => {
    const res = await apiRequest<{ rolledBackCount: number; skippedEditedCount: number }>(
      `/api/v1/imports/${id}/rollback`,
      { method: 'POST' }
    );
    setNotice(`Rolled back ${res.rolledBackCount} untouched entries (${res.skippedEditedCount} edited entries preserved).`);
    await loadMeta();
  };

  return (
    <Shell title="Import statement" subtitle="Local CSV, XLSX, and PDF parsing with duplicate review" onAddClick={onOpenAdd}>
      <div className="space-y-5">
        {error && <div role="alert" className="p-3.5 rounded-[12px] bg-[#FEE2E2] text-[#B91C1C] text-[14px]">{error}</div>}
        {notice && <div role="status" className="p-3.5 rounded-[12px] bg-[#E5F7EF] text-[#00745B] text-[14px]">{notice}</div>}

        <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="imp-acc" className="block text-[13px] font-semibold mb-1.5">Destination account</label>
              <select
                id="imp-acc"
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>{a.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="imp-file" className="block text-[13px] font-semibold mb-1.5">Statement file (CSV, XLSX, PDF)</label>
              <label className="min-h-[44px] px-4 rounded-[12px] border border-dashed border-[#00745B] bg-[#F4F9F6] flex items-center gap-2 text-[14px] font-semibold text-[#00745B] cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>Choose file locally</span>
                <input id="imp-file" type="file" accept=".csv,.xlsx,.xls,.pdf" onChange={handleFile} className="hidden" />
              </label>
            </div>
          </div>

          {evaluated.length > 0 && (
            <div className="space-y-3 pt-3 border-t border-[#DFE8E4]">
              <h2 className="text-[16px] font-bold">Preview ({evaluated.length} rows)</h2>
              <ul className="divide-y divide-[#DFE8E4] max-h-[320px] overflow-y-auto">
                {evaluated.map((r) => (
                  <li key={r.rowId} className="py-2.5 flex items-center justify-between gap-3 text-[13px]">
                    <label className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        disabled={r.status === 'invalid'}
                        checked={selectedIds.has(r.rowId)}
                        onChange={(e) => {
                          const next = new Set(selectedIds);
                          if (e.target.checked) next.add(r.rowId);
                          else next.delete(r.rowId);
                          setSelectedIds(next);
                        }}
                      />
                      <span className="font-semibold truncate">{r.merchant}</span>
                      <span className="text-[#586D67]">{r.occurredOn}</span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] bg-[#F4F9F6] border border-[#DFE8E4]">
                        {r.status}
                      </span>
                    </label>
                    <span className="font-bold tabular-nums">₹{(Number(r.amountMinor) / 100).toFixed(2)}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={handleCommit}
                className="min-h-[44px] px-5 rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]"
              >
                Commit {selectedIds.size} selected rows
              </button>
            </div>
          )}
        </section>

        <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-3">
          <h2 className="text-[19px] font-bold">Import history</h2>
          {batches.length === 0 ? (
            <p className="text-[14px] text-[#586D67]">No statement imports yet.</p>
          ) : (
            <ul className="divide-y divide-[#DFE8E4]">
              {batches.map((b) => (
                <li key={b.id} className="py-3 flex items-center justify-between gap-3 text-[14px]">
                  <div>
                    <p className="font-semibold">{b.fileName}</p>
                    <p className="text-[12px] text-[#586D67]">{b.status} · {b.committedCount} rows</p>
                  </div>
                  {b.status === 'committed' && (
                    <button
                      type="button"
                      onClick={() => handleRollback(b.id)}
                      className="min-h-[38px] px-3 rounded-[10px] border border-[#DFE8E4] text-[13px] font-semibold inline-flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Undo batch
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Shell>
  );
}
