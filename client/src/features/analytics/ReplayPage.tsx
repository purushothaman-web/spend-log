import { useEffect, useState } from 'react';
import { Play, Pause, SkipBack, SkipForward, RotateCcw } from 'lucide-react';
import { formatMoneyDisplay } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';

interface ReplayData {
  incomeMinor: string;
  expenseMinor: string;
  netMinor: string;
  currency: string;
  replay: {
    topCategory: { categoryId: string; amountMinor: string } | null;
    topMerchant: { merchant: string; amountMinor: string } | null;
    transactionCount: number;
  };
}

export function ReplayPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked } = useWorkspace();
  const [data, setData] = useState<ReplayData | null>(null);
  const [slide, setSlide] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [redactShare, setRedactShare] = useState(true);

  useEffect(() => {
    if (!activeWorkspace) return;
    apiRequest<ReplayData>(`/api/v1/reports?workspaceId=${activeWorkspace.id}`).then(setData);
  }, [activeWorkspace]);

  const currency = data?.currency ?? activeWorkspace?.currency ?? 'INR';
  const hideAmounts = masked || redactShare;
  const fmt = (val?: string) =>
    !val ? '—' : hideAmounts ? '•••• (Redacted)' : formatMoneyDisplay(BigInt(val), currency, 2, true);

  const slides = [
    {
      title: 'Activity summary',
      body: `You recorded ${data?.replay.transactionCount ?? 0} transactions in ${activeWorkspace?.name ?? 'Personal'}.`,
    },
    {
      title: 'Top spending category',
      body: data?.replay.topCategory
        ? `${data.replay.topCategory.categoryId} · ${fmt(data.replay.topCategory.amountMinor)}`
        : 'No category spending recorded yet.',
    },
    {
      title: 'Most visited merchant',
      body: data?.replay.topMerchant
        ? `${data.replay.topMerchant.merchant} · ${fmt(data.replay.topMerchant.amountMinor)}`
        : 'No merchant activity yet.',
    },
    {
      title: 'Net movement',
      body: `Income ${fmt(data?.incomeMinor)} vs Expenses ${fmt(data?.expenseMinor)}`,
    },
  ];

  // User-initiated 2.8s/slide playback; stops at final frame and on unmount
  useEffect(() => {
    if (!playing) return;
    if (slide >= slides.length - 1) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setSlide((s) => s + 1), 2800);
    return () => window.clearTimeout(timer);
  }, [playing, slide, slides.length]);

  return (
    <Shell title="Financial Replay" subtitle="User-controlled story with opt-in redacted sharing" onAddClick={onOpenAdd}>
      <div className="space-y-5 max-w-[680px]">
        <div className="rounded-[20px] border border-[#DFE8E4] bg-[#E5F7EF] p-8 min-h-[240px] flex flex-col justify-between">
          <div className="space-y-2">
            <p className="text-[12px] font-semibold uppercase tracking-wider text-[#00745B]">
              Story {slide + 1} of {slides.length}
            </p>
            <h2 className="text-[26px] font-bold text-[#123D34]">{slides[slide].title}</h2>
            <p className="text-[16px] text-[#123D34]">{slides[slide].body}</p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-6">
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Previous story"
                onClick={() => { setPlaying(false); setSlide((s) => Math.max(0, s - 1)); }}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-white border border-[#DFE8E4] inline-flex items-center justify-center"
              >
                <SkipBack className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label={playing ? 'Pause replay' : 'Play replay'}
                onClick={() => setPlaying((p) => !p)}
                className="min-h-[44px] px-4 rounded-xl bg-[#00745B] text-white font-semibold text-[14px] inline-flex items-center gap-2"
              >
                {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{playing ? 'Pause' : 'Play'}</span>
              </button>
              <button
                type="button"
                aria-label="Next story"
                onClick={() => { setPlaying(false); setSlide((s) => Math.min(slides.length - 1, s + 1)); }}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-white border border-[#DFE8E4] inline-flex items-center justify-center"
              >
                <SkipForward className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Restart replay"
                onClick={() => { setPlaying(false); setSlide(0); }}
                className="min-w-[44px] min-h-[44px] rounded-xl bg-white border border-[#DFE8E4] inline-flex items-center justify-center"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>

            <label className="flex items-center gap-2 text-[13px] font-semibold text-[#123D34] cursor-pointer">
              <input
                type="checkbox"
                checked={redactShare}
                onChange={(e) => setRedactShare(e.target.checked)}
                className="w-4 h-4 accent-[#00745B]"
              />
              <span>Redact amounts for sharing</span>
            </label>
          </div>
        </div>
      </div>
    </Shell>
  );
}
