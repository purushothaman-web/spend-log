import { useEffect, useState } from 'react';
import { formatMoneyDisplay } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';

interface SnapshotRow {
  id: string;
  name: string;
  startDay: string;
  targetEndDay: string;
  predictedCloseMinor: string;
  matured: boolean;
  actualMinor: string | null;
  signedErrorMinor: string | null;
  percentageError: number | null;
  engineVersion: string;
}

export function AccuracyPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked } = useWorkspace();
  const [snapshots, setSnapshots] = useState<SnapshotRow[]>([]);

  const loadData = async () => {
    if (!activeWorkspace) return;
    const res = await apiRequest<{ snapshots: SnapshotRow[] }>(
      `/api/v1/forecasts/snapshots?workspaceId=${activeWorkspace.id}`
    );
    setSnapshots(res.snapshots);
  };

  useEffect(() => {
    loadData();
  }, [activeWorkspace]);

  const handleFreezeToday = async () => {
    if (!activeWorkspace) return;
    const today = new Date().toISOString().slice(0, 10);
    await apiRequest('/api/v1/forecasts/snapshots', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: activeWorkspace.id,
        name: `30d baseline (${today})`,
        startDay: today,
        targetEndDay: today,
        horizonDays: 30,
        predictedCloseMinor: '0',
      }),
    });
    await loadData();
  };

  const currency = activeWorkspace?.currency ?? 'INR';
  const fmt = (val: string) => (masked ? '••••' : formatMoneyDisplay(BigInt(val), currency, 2, true));

  return (
    <Shell title="Forecast Accuracy" subtitle="Frozen forecast snapshots compared against actual outcomes" onAddClick={onOpenAdd}>
      <div className="space-y-4">
        <button
          type="button"
          onClick={handleFreezeToday}
          className="min-h-[44px] px-4 rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]"
        >
          Freeze current forecast snapshot
        </button>

        <section className="bg-white rounded-[18px] border border-[#DFE8E4] divide-y divide-[#DFE8E4]">
          {snapshots.length === 0 ? (
            <p className="p-6 text-[14px] text-[#586D67]">No frozen forecast snapshots yet.</p>
          ) : (
            snapshots.map((s) => (
              <div key={s.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-[16px] font-bold">{s.name}</p>
                  <p className="text-[12px] text-[#586D67]">
                    {s.startDay} → {s.targetEndDay} · Engine {s.engineVersion}
                  </p>
                </div>
                <div className="text-right text-[13px]">
                  <p>Predicted: <strong className="tabular-nums">{fmt(s.predictedCloseMinor)}</strong></p>
                  {s.matured && s.actualMinor !== null ? (
                    <p className="text-[#586D67]">
                      Actual: <strong className="tabular-nums">{fmt(s.actualMinor)}</strong>
                      {s.percentageError !== null ? ` (${s.percentageError}% err)` : ''}
                    </p>
                  ) : (
                    <p className="text-[#586D67]">Pending maturity</p>
                  )}
                </div>
              </div>
            ))
          )}
        </section>
      </div>
    </Shell>
  );
}
