import { useEffect, useState } from 'react';
import { formatMoneyDisplay } from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';
import { PlanningNav } from './PlanningNav';

interface CalendarEvent {
  day: string;
  source: 'posted' | 'planned';
  title: string;
  kind: string;
  amountMinor: string;
}

export function CalendarPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked } = useWorkspace();
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [events, setEvents] = useState<CalendarEvent[]>([]);

  useEffect(() => {
    if (!activeWorkspace) return;
    apiRequest<{ events: CalendarEvent[] }>(
      `/api/v1/calendar?workspaceId=${activeWorkspace.id}&month=${month}`
    ).then((res) => setEvents(res.events));
  }, [activeWorkspace, month]);

  const currency = activeWorkspace?.currency ?? 'INR';
  const fmt = (val: string) => (masked ? '••••' : formatMoneyDisplay(BigInt(val), currency, 2, true));

  return (
    <Shell title="Calendar & Agenda" subtitle="Posted transactions and planned obligations by day" onAddClick={onOpenAdd}>
      <div className="space-y-5">
        <PlanningNav />

        <div className="flex items-center gap-3">
          <label htmlFor="cal-month" className="text-[13px] font-semibold">Month</label>
          <input
            id="cal-month"
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
          />
        </div>

        <section className="bg-white rounded-[18px] border border-[#DFE8E4] divide-y divide-[#DFE8E4]">
          {events.length === 0 ? (
            <p className="p-6 text-[14px] text-[#586D67]">No posted or planned events for {month}.</p>
          ) : (
            events.map((ev, i) => (
              <div key={`${ev.day}-${i}`} className="px-5 py-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-[14px] font-semibold text-[#123D34]">{ev.title}</p>
                  <p className="text-[12px] text-[#586D67]">
                    {ev.day} · {ev.source === 'posted' ? 'Posted' : 'Planned'} · {ev.kind}
                  </p>
                </div>
                <span className="text-[14px] font-bold tabular-nums">{fmt(ev.amountMinor)}</span>
              </div>
            ))
          )}
        </section>
      </div>
    </Shell>
  );
}
