import React, { useState } from 'react';
import { Lock, Trash2 } from 'lucide-react';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';
import { SettingsNav } from './SettingsNav';

export function DataSettingsPage() {
  const { activeWorkspace } = useWorkspace();
  const [passphrase, setPassphrase] = useState('');
  const [status, setStatus] = useState<string | null>(null);

  const handleExportBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    const res = await apiRequest<{ backup: unknown; counts: { transactions: number } }>(
      '/api/v1/backups/export',
      {
        method: 'POST',
        body: JSON.stringify({ workspaceId: activeWorkspace.id, passphrase }),
      }
    );
    const blob = new Blob([JSON.stringify(res.backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'spendlog-encrypted-backup.json';
    a.click();
    URL.revokeObjectURL(url);
    setStatus(`Encrypted backup created (${res.counts.transactions} transactions).`);
  };

  const handleSelectiveClear = async () => {
    if (!activeWorkspace) return;
    const res = await apiRequest<{ deletedTransactions: number }>('/api/v1/backups/selective-delete', {
      method: 'POST',
      body: JSON.stringify({ workspaceId: activeWorkspace.id }),
    });
    setStatus(`Cleared ${res.deletedTransactions} transactions from ${activeWorkspace.name}.`);
  };

  return (
    <Shell title="Data & Backups" subtitle="Encrypted AES-256-GCM backup, restore, and retention">
      <SettingsNav />
      <div className="space-y-5 max-w-[640px]">
        {status && <div role="status" className="p-3.5 rounded-[12px] bg-[#E5F7EF] text-[#00745B] text-[14px]">{status}</div>}

        <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Lock className="w-5 h-5 text-[#00745B]" aria-hidden="true" />
            <h2 className="text-[19px] font-bold">Encrypted backup</h2>
          </div>
          <form onSubmit={handleExportBackup} className="space-y-3">
            <input
              type="password"
              required
              minLength={6}
              placeholder="Backup encryption passphrase (6+ chars)"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
            />
            <button type="submit" className="min-h-[44px] px-5 rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]">
              Download encrypted backup
            </button>
          </form>
        </section>

        <section className="bg-white rounded-[18px] border border-[#FECACA] p-6 space-y-3">
          <div className="flex items-center gap-2 text-[#B91C1C]">
            <Trash2 className="w-5 h-5" aria-hidden="true" />
            <h2 className="text-[19px] font-bold">Selective workspace cleanup</h2>
          </div>
          <p className="text-[13px] text-[#586D67]">
            Removes all ledger entries in <strong>{activeWorkspace?.name}</strong> while keeping your account intact.
          </p>
          <button type="button" onClick={handleSelectiveClear} className="min-h-[44px] px-4 rounded-[12px] bg-[#B91C1C] text-white font-semibold text-[14px]">
            Clear workspace transactions
          </button>
        </section>
      </div>
    </Shell>
  );
}
