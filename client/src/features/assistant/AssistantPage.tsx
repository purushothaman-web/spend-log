import React, { useState } from 'react';
import { Sparkles, Send } from 'lucide-react';
import { formatMoneyDisplay } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';

interface CitedTx {
  id: string;
  merchant: string;
  occurredOn: string;
  amountMinor: string;
  categoryId: string;
}

const SUGGESTED = [
  'What are my recent totals?',
  'Can I afford a ₹12,000 purchase?',
  'Show upcoming bills',
];

export function AssistantPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked } = useWorkspace();
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [cited, setCited] = useState<CitedTx[]>([]);
  const [busy, setBusy] = useState(false);

  const ask = async (q: string) => {
    if (!activeWorkspace || !q.trim()) return;
    setBusy(true);
    try {
      const res = await apiRequest<{ answer: string; citedTransactions: CitedTx[] }>(
        '/api/v1/assistant/query',
        {
          method: 'POST',
          body: JSON.stringify({ workspaceId: activeWorkspace.id, question: q }),
        }
      );
      setAnswer(res.answer);
      setCited(res.citedTransactions);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    ask(question);
  };

  const currency = activeWorkspace?.currency ?? 'INR';

  return (
    <Shell title="Assistant" subtitle="Deterministic ledger answers with cited records (no external AI required)" onAddClick={onOpenAdd}>
      <div className="space-y-5 max-w-[760px]">
        <div className="flex flex-wrap gap-2">
          {SUGGESTED.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => { setQuestion(s); ask(s); }}
              className="min-h-[38px] px-3.5 rounded-full bg-white border border-[#DFE8E4] text-[13px] font-semibold text-[#123D34] hover:bg-[#E5F7EF]"
            >
              {s}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about totals, categories, or affordability..."
            aria-label="Ask assistant"
            className="flex-1 min-h-[44px] px-4 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
          />
          <button
            type="submit"
            disabled={busy}
            className="min-h-[44px] px-5 rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px] inline-flex items-center gap-2"
          >
            <Send className="w-4 h-4" /> Ask
          </button>
        </form>

        {answer && (
          <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-4">
            <div className="flex items-start gap-2.5">
              <Sparkles className="w-5 h-5 text-[#00745B] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-[15px] text-[#123D34] font-medium">{answer}</p>
            </div>
            {cited.length > 0 && (
              <div className="border-t border-[#DFE8E4] pt-3">
                <p className="text-[12px] font-semibold text-[#586D67] mb-2">Cited records</p>
                <ul className="divide-y divide-[#DFE8E4] text-[13px]">
                  {cited.map((c) => (
                    <li key={c.id} className="py-2 flex justify-between">
                      <span>{c.merchant} ({c.occurredOn})</span>
                      <span className="font-bold tabular-nums">
                        {masked ? '••••' : formatMoneyDisplay(BigInt(c.amountMinor), currency, 2, true)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}
      </div>
    </Shell>
  );
}
