import { useEffect, useState } from 'react';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';

interface HealthData {
  overallScore: number | null;
  factors: Array<{ name: string; score: number | null; available: boolean }>;
  availableCount: number;
}

export function HealthPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace } = useWorkspace();
  const [health, setHealth] = useState<HealthData | null>(null);

  useEffect(() => {
    if (!activeWorkspace) return;
    apiRequest<HealthData>(`/api/v1/reports/health?workspaceId=${activeWorkspace.id}`).then(setHealth);
  }, [activeWorkspace]);

  return (
    <Shell title="Financial Health" subtitle="Transparent indicators with data sufficiency disclosure" onAddClick={onOpenAdd}>
      <div className="space-y-5">
        <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6">
          <p className="text-[12px] text-[#586D67]">Overall score (requires at least 3 supported factors)</p>
          <p className="text-[42px] font-bold tabular-nums text-[#00745B]">
            {health?.overallScore !== null && health?.overallScore !== undefined ? `${health.overallScore}/100` : 'Insufficient data'}
          </p>
          <p className="text-[13px] text-[#586D67] mt-1">
            Supported factors: {health?.availableCount ?? 0} of 4. This is an internal planning indicator, not a credit score.
          </p>
        </section>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {(health?.factors ?? []).map((f) => (
            <div key={f.name} className="bg-white rounded-[18px] border border-[#DFE8E4] p-5 flex items-center justify-between">
              <span className="font-semibold text-[15px]">{f.name}</span>
              <span className="font-bold tabular-nums text-[18px] text-[#123D34]">
                {f.available && f.score !== null ? `${f.score}/100` : 'Unavailable'}
              </span>
            </div>
          ))}
        </div>
      </div>
    </Shell>
  );
}
