import { useEffect, useState } from 'react';
import { Copy, Trash2 } from 'lucide-react';
import { formatMoneyDisplay } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';

interface ScenarioRow {
  id: string;
  name: string;
  horizonDays: number;
  baselineCloseMinor: string;
  scenarioCloseMinor: string;
  lowestScenarioMinor: string;
}

export function ScenariosPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked } = useWorkspace();
  const [scenarios, setScenarios] = useState<ScenarioRow[]>([]);

  const loadData = async () => {
    if (!activeWorkspace) return;
    const res = await apiRequest<{ scenarios: ScenarioRow[] }>(
      `/api/v1/forecasts/scenarios?workspaceId=${activeWorkspace.id}`
    );
    setScenarios(res.scenarios);
  };

  useEffect(() => {
    loadData();
  }, [activeWorkspace]);

  const handleDuplicate = async (id: string) => {
    await apiRequest(`/api/v1/forecasts/scenarios/${id}/duplicate`, { method: 'POST' });
    await loadData();
  };

  const handleDelete = async (id: string) => {
    await apiRequest(`/api/v1/forecasts/scenarios/${id}`, { method: 'DELETE' });
    await loadData();
  };

  const currency = activeWorkspace?.currency ?? 'INR';
  const fmt = (val: string) => (masked ? '••••' : formatMoneyDisplay(BigInt(val), currency, 2, true));

  return (
    <Shell title="Saved Scenarios" subtitle="Compare saved simulations side by side" onAddClick={onOpenAdd}>
      <section className="bg-white rounded-[18px] border border-[#DFE8E4] divide-y divide-[#DFE8E4]">
        {scenarios.length === 0 ? (
          <p className="p-6 text-[14px] text-[#586D67]">No saved scenarios yet. Save one from the Forecast simulator.</p>
        ) : (
          scenarios.map((s) => (
            <div key={s.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <p className="text-[16px] font-bold">{s.name}</p>
                <p className="text-[12px] text-[#586D67]">
                  {s.horizonDays} days · Lowest {fmt(s.lowestScenarioMinor)} · Finish {fmt(s.scenarioCloseMinor)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDuplicate(s.id)}
                  className="min-h-[38px] px-3 rounded-[10px] border border-[#DFE8E4] text-[13px] font-semibold inline-flex items-center gap-1"
                >
                  <Copy className="w-3.5 h-3.5" /> Duplicate
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(s.id)}
                  aria-label={`Delete ${s.name}`}
                  className="min-w-[38px] min-h-[38px] inline-flex items-center justify-center rounded-[10px] text-[#B91C1C]"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </section>
    </Shell>
  );
}
