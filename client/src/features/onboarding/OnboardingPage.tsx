import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CYCLE_TYPES, PERSONA_TYPES, type CycleType, type PersonaType } from '@spendlog/contracts';
import { useAuth } from '../../context/AuthContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';
import { BrandMark } from '../../app/Shell';

export function OnboardingPage() {
  const navigate = useNavigate();
  const { setUser } = useAuth();
  const { activeWorkspace, reloadWorkspaces } = useWorkspace();

  const [persona, setPersona] = useState<PersonaType>(activeWorkspace?.persona ?? 'salaried');
  const [cycleType, setCycleType] = useState<CycleType>(activeWorkspace?.cycleType ?? 'calendar_month');
  const [cycleAnchorDay, setCycleAnchorDay] = useState(activeWorkspace?.cycleAnchorDay ?? 1);
  const [timezone, setTimezone] = useState(activeWorkspace?.timezone ?? 'Asia/Kolkata');
  const [busy, setBusy] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (activeWorkspace) {
        await apiRequest(`/api/v1/workspaces/${activeWorkspace.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            persona,
            cycleType,
            cycleAnchorDay,
            timezone,
            expectedRevision: activeWorkspace.revision,
          }),
        });
      }
      const res = await apiRequest<{ user: NonNullable<ReturnType<typeof useAuth>['user']> }>(
        '/api/v1/auth/profile',
        {
          method: 'PATCH',
          body: JSON.stringify({ onboardingCompleted: true }),
        }
      );
      setUser(res.user);
      await reloadWorkspaces();
      navigate('/');
    } finally {
      setBusy(false);
    }
  };

  const handleSkip = async () => {
    setBusy(true);
    try {
      const res = await apiRequest<{ user: NonNullable<ReturnType<typeof useAuth>['user']> }>(
        '/api/v1/auth/profile',
        {
          method: 'PATCH',
          body: JSON.stringify({ onboardingSkipped: true }),
        }
      );
      setUser(res.user);
      navigate('/');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F9F6] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-[540px] bg-white rounded-[20px] border border-[#DFE8E4] p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between">
          <BrandMark />
          <button
            type="button"
            onClick={handleSkip}
            disabled={busy}
            className="min-h-[44px] px-4 rounded-[12px] text-[14px] font-semibold text-[#586D67] hover:bg-[#F4F9F6]"
          >
            Skip for now
          </button>
        </div>

        <div>
          <h1 className="text-[26px] font-bold text-[#123D34]">Personalize your workspace</h1>
          <p className="mt-1 text-[14px] text-[#586D67]">
            Default currency is INR with Indian digit grouping. You can adjust any preference later in Settings.
          </p>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="onb-persona" className="block text-[13px] font-semibold text-[#123D34] mb-1.5">
              Income pattern
            </label>
            <select
              id="onb-persona"
              value={persona}
              onChange={(e) => setPersona(e.target.value as PersonaType)}
              className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
            >
              {PERSONA_TYPES.map((p) => (
                <option key={p} value={p}>
                  {p.charAt(0).toUpperCase() + p.slice(1)}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="onb-cycle" className="block text-[13px] font-semibold text-[#123D34] mb-1.5">
                Budget cycle
              </label>
              <select
                id="onb-cycle"
                value={cycleType}
                onChange={(e) => setCycleType(e.target.value as CycleType)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
              >
                {CYCLE_TYPES.map((c) => (
                  <option key={c} value={c}>
                    {c.replace('_', ' ')}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="onb-anchor" className="block text-[13px] font-semibold text-[#123D34] mb-1.5">
                Cycle start day
              </label>
              <input
                id="onb-anchor"
                type="number"
                min={1}
                max={31}
                value={cycleAnchorDay}
                onChange={(e) => setCycleAnchorDay(Number(e.target.value))}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="onb-tz" className="block text-[13px] font-semibold text-[#123D34] mb-1.5">
              Timezone
            </label>
            <input
              id="onb-tz"
              type="text"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] rounded-[12px] bg-[#00745B] hover:bg-[#005F4A] text-white font-semibold text-[14px]"
          >
            {busy ? 'Saving...' : 'Save and continue'}
          </button>
        </form>
      </div>
    </div>
  );
}
