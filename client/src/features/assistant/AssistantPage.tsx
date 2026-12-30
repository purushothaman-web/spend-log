import { useProviders } from '../../lib/useProviders';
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
  const { gemini } = useProviders();
  const [useGemini, setUseGemini] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const requestId = React.useRef(0);
  React.useEffect(() => {
    requestId.current++;
    setQuestion(''); setAnswer(null); setCited([]); setNote(''); setError(''); setBusy(false); setUseGemini(false);
  }, [activeWorkspace?.id, masked]);
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<string | null>(null);
  const [cited, setCited] = useState<CitedTx[]>([]);
  const [busy, setBusy] = useState(false);

  const ask = async (q: string) => {
    if (busy || masked || !activeWorkspace || !q.trim()) return;
    const id = ++requestId.current;
    setError(''); setNote(''); setAnswer(null); setCited([]);
    setBusy(true);
    try {
      const res = await apiRequest<{ answer: string; explanation?: string | null; citedTransactions: CitedTx[] }>(
        '/api/v1/assistant/query',
        {
          method: 'POST',
          body: JSON.stringify({ workspaceId: activeWorkspace.id, question: q, useGemini: gemini && useGemini }),
        }
      );
      if (id !== requestId.current) return;
      setUseGemini(false);
      if (useGemini) setNote(res.explanation ? 'Gemini · ' + res.explanation : 'Gemini unavailable. Your ledger summary is still available.');
      setAnswer(res.answer);
      setCited(res.citedTransactions);
    } catch {
      if (id === requestId.current) setError('Could not retrieve your summary. Try again.');
    } finally {
      if (id === requestId.current) setBusy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    ask(question);
  };

  const currency = activeWorkspace?.currency ?? 'INR';

  return (
    <Shell title="Assistant" subtitle="Review your latest 100 ledger entries with supporting records" onAddClick={onOpenAdd}>
      <div className="space-y-5 max-w-[760px]">
        {masked ? <p>Unmask your workspace to ask about your ledger.</p> : <>
        {gemini && <label className="flex items-start gap-3 bg-white border border-[#DFE8E4] p-4 rounded-[14px] text-sm">
          <input type="checkbox" className="accent-[#00745B] mt-1" checked={useGemini} disabled={busy} onChange={e => setUseGemini(e.target.checked)} />
          <span><strong>Add a Gemini explanation for this question</strong>
            <span className="block text-xs text-[#586D67] mt-1">Only a general topic goes to Google. Your question, amounts and records stay in SpendLog. AI can make mistakes.</span>
          </span>
        </label>}
        <div className="flex flex-wrap gap-2">
          {SUGGESTED.map((s) => (
            <button
              disabled={busy} key={s}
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
            disabled={busy} maxLength={300} value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about totals, categories, or affordability..."
            aria-label="Ask assistant"
            className="min-w-0 flex-1 min-h-[44px] px-4 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
          />
          <button
            type="submit"
            disabled={busy}
            className="min-h-[44px] px-5 rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px] inline-flex items-center gap-2"
          >
            <Send className="w-4 h-4" /> Ask
          </button>
        </form>

        <div role="status" className="text-sm text-[#586D67]">{busy ? 'Preparing your answer…' : error}</div>
        {answer && (
          <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-4">
            <div className="flex items-start gap-2.5">
              <Sparkles className="w-5 h-5 text-[#00745B] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-[15px] text-[#123D34] font-medium">{answer}</p>
            </div>
            {note && <p className="text-sm bg-[#F4F9F6] p-3 rounded-xl" role="status">{note}</p>}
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
        </>}
      </div>
    </Shell>
  );
}
