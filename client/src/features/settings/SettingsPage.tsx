import React, { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { CYCLE_TYPES, PERSONA_TYPES, type CycleType, type PersonaType } from '@spendlog/contracts';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';
import { SettingsNav } from './SettingsNav';

export function SettingsPage() {
  const {
    workspaces,
    activeWorkspace,
    selectWorkspace,
    reloadWorkspaces,
    reducedMotion,
    setReducedMotion,
  } = useWorkspace();

  const [name, setName] = useState(activeWorkspace?.name ?? 'Personal');
  const [timezone, setTimezone] = useState(activeWorkspace?.timezone ?? 'Asia/Kolkata');
  const [cycleType, setCycleType] = useState<CycleType>(activeWorkspace?.cycleType ?? 'calendar_month');
  const [cycleAnchorDay, setCycleAnchorDay] = useState(activeWorkspace?.cycleAnchorDay ?? 1);
  const [persona, setPersona] = useState<PersonaType>(activeWorkspace?.persona ?? 'salaried');
  const [newCurrency, setNewCurrency] = useState('USD');
  const [newWsName, setNewWsName] = useState('');
  const [status, setStatus] = useState<string | null>(null);

  React.useEffect(() => {
    if (activeWorkspace) {
      setName(activeWorkspace.name);
      setTimezone(activeWorkspace.timezone);
      setCycleType(activeWorkspace.cycleType);
      setCycleAnchorDay(activeWorkspace.cycleAnchorDay);
      setPersona(activeWorkspace.persona);
    }
  }, [activeWorkspace]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeWorkspace) return;
    await apiRequest(`/api/v1/workspaces/${activeWorkspace.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        name,
        timezone,
        cycleType,
        cycleAnchorDay,
        persona,
        expectedRevision: activeWorkspace.revision,
      }),
    });
    await reloadWorkspaces();
    setStatus('Workspace preferences saved.');
  };

  const handleCreateCurrencyWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/api/v1/workspaces', {
      method: 'POST',
      body: JSON.stringify({
        name: newWsName || `${newCurrency} Workspace`,
        currency: newCurrency,
        timezone,
      }),
    });
    setNewWsName('');
    await reloadWorkspaces();
    setStatus('New currency workspace created. Existing workspaces remain untouched.');
  };

  return (
    <Shell title="Settings" subtitle="Workspace currency, cycle boundaries, and accessibility">
      <SettingsNav />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {status && (
          <div role="status" className="lg:col-span-2 p-3.5 rounded-[12px] bg-[#E5F7EF] text-[#00745B] text-[14px]">
            {status}
          </div>
        )}

        <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="w-5 h-5 text-[#00745B]" aria-hidden="true" />
            <h2 className="text-[19px] font-bold">Active workspace</h2>
          </div>

          <div className="flex flex-wrap gap-2">
            {workspaces.map((ws) => (
              <button
                key={ws.id}
                type="button"
                onClick={() => selectWorkspace(ws.id)}
                className={`min-h-[40px] px-3.5 rounded-[10px] text-[13px] font-semibold border ${
                  ws.id === activeWorkspace?.id
                    ? 'bg-[#E5F7EF] border-[#00745B] text-[#00745B]'
                    : 'bg-[#F4F9F6] border-[#DFE8E4] text-[#123D34]'
                }`}
              >
                {ws.name} ({ws.currency})
              </button>
            ))}
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label htmlFor="ws-name" className="block text-[13px] font-semibold mb-1.5">
                Workspace name
              </label>
              <input
                id="ws-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="ws-persona" className="block text-[13px] font-semibold mb-1.5">
                  Persona
                </label>
                <select
                  id="ws-persona"
                  value={persona}
                  onChange={(e) => setPersona(e.target.value as PersonaType)}
                  className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
                >
                  {PERSONA_TYPES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="ws-cycle" className="block text-[13px] font-semibold mb-1.5">
                  Cycle
                </label>
                <select
                  id="ws-cycle"
                  value={cycleType}
                  onChange={(e) => setCycleType(e.target.value as CycleType)}
                  className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
                >
                  {CYCLE_TYPES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="ws-anchor" className="block text-[13px] font-semibold mb-1.5">
                  Cycle start day
                </label>
                <input
                  id="ws-anchor"
                  type="number"
                  min={1}
                  max={31}
                  value={cycleAnchorDay}
                  onChange={(e) => setCycleAnchorDay(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
                />
              </div>
              <div>
                <label htmlFor="ws-tz" className="block text-[13px] font-semibold mb-1.5">
                  Timezone
                </label>
                <input
                  id="ws-tz"
                  type="text"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
                />
              </div>
            </div>

            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]"
            >
              Save preferences
            </button>
          </form>
        </section>

        <section className="space-y-5">
          <div className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-4">
            <h2 className="text-[19px] font-bold">Create workspace for another currency</h2>
            <p className="text-[13px] text-[#586D67]">
              Changing base currency never reinterprets existing amounts. Create a separate workspace for another currency.
            </p>
            <form onSubmit={handleCreateCurrencyWorkspace} className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                placeholder="Workspace name"
                value={newWsName}
                onChange={(e) => setNewWsName(e.target.value)}
                className="flex-1 min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
              <select
                aria-label="Base currency"
                value={newCurrency}
                onChange={(e) => setNewCurrency(e.target.value)}
                className="min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
              >
                <option value="INR">INR</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
                <option value="SGD">SGD</option>
              </select>
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]"
              >
                Create
              </button>
            </form>
          </div>

          <div className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-3">
            <h2 className="text-[19px] font-bold">Accessibility & Motion</h2>
            <label className="flex items-center justify-between gap-4 min-h-[44px] cursor-pointer">
              <span className="text-[14px] text-[#123D34]">Reduce motion and chart animations</span>
              <input
                type="checkbox"
                checked={reducedMotion}
                onChange={(e) => setReducedMotion(e.target.checked)}
                className="w-5 h-5 accent-[#00745B]"
              />
            </label>
          </div>
        </section>
      </div>
    </Shell>
  );
}
