import { useState } from 'react';
import { FlaskConical, RotateCcw, LogOut } from 'lucide-react';
import type { PersonaType } from '@spendlog/contracts';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';

const PERSONA_CARDS: Array<{ id: PersonaType; title: string; summary: string }> = [
  {
    id: 'salaried',
    title: 'Salaried',
    summary: 'Monthly salary cycle, recurring rent/EMI bills, and daily allowance tracking.',
  },
  {
    id: 'student',
    title: 'Student',
    summary: 'Monthly allowance, campus expenses, and tight category limits.',
  },
  {
    id: 'freelance',
    title: 'Freelance',
    summary: 'Irregular project payouts, work tools, and buffer-first forecasting.',
  },
];

export function DemoSettingsPage() {
  const { activeWorkspace, enterDemo, exitDemo } = useWorkspace();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSelect = async (persona: PersonaType) => {
    setBusy(true);
    try {
      await enterDemo(persona);
      setNotice(`Isolated ${persona} demo workspace loaded. Your personal records remain untouched.`);
    } finally {
      setBusy(false);
    }
  };

  const handleExit = async () => {
    setBusy(true);
    try {
      await exitDemo();
      setNotice('Demo workspace cleared. Returned to your personal workspace.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell title="Demo workspace" subtitle="Resettable isolated synthetic personas">
      <div className="space-y-6">
        {notice && (
          <div role="status" className="p-3.5 rounded-[12px] bg-[#E5F7EF] text-[#00745B] text-[14px]">
            {notice}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {PERSONA_CARDS.map((p) => (
            <div key={p.id} className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 text-[#00745B] font-semibold text-[13px]">
                  <FlaskConical className="w-4 h-4" aria-hidden="true" />
                  <span>Synthetic persona</span>
                </div>
                <h2 className="text-[19px] font-bold">{p.title}</h2>
                <p className="text-[14px] text-[#586D67]">{p.summary}</p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSelect(p.id)}
                className="min-h-[44px] px-4 rounded-[12px] bg-[#00745B] hover:bg-[#005F4A] text-white font-semibold text-[14px] inline-flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>{activeWorkspace?.isDemo && activeWorkspace.persona === p.id ? 'Reset demo' : `Try ${p.title}`}</span>
              </button>
            </div>
          ))}
        </div>

        {activeWorkspace?.isDemo && (
          <div className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-[16px] font-bold">Currently viewing: {activeWorkspace.name}</h3>
              <p className="text-[13px] text-[#586D67]">
                Demo records are isolated and never affect your personal ledger.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleExit}
              className="min-h-[44px] px-4 rounded-[12px] border border-[#DFE8E4] font-semibold text-[14px] inline-flex items-center gap-2"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              <span>Exit to personal data</span>
            </button>
          </div>
        )}
      </div>
    </Shell>
  );
}
