import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { RotateCcw, Check, Plus } from 'lucide-react';
import { Line } from 'react-chartjs-2';
import type { ChartOptions } from 'chart.js';
import {
  formatMoneyDisplay,
  projectCashFlowSeries,
  type ForecastHorizon,
  type ScenarioEvent,
} from '@spendlog/finance';
import { Shell } from '../../app/Shell';
import { useWorkspace } from '../../context/WorkspaceContext';
import { apiRequest } from '../../lib/apiClient';

const HORIZONS: ForecastHorizon[] = [7, 30, 60, 90, 180, 365];

export function ForecastPage({ onOpenAdd }: { onOpenAdd: () => void }) {
  const { activeWorkspace, masked, reducedMotion } = useWorkspace();
  const [horizon, setHorizon] = useState<ForecastHorizon>(30);
  const [openingMinor, setOpeningMinor] = useState<bigint>(0n);
  const [purchaseRupees, setPurchaseRupees] = useState(12000);
  const [purchaseDate, setPurchaseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [extraEvents, setExtraEvents] = useState<ScenarioEvent[]>([]);
  const [scrubIndex, setScrubIndex] = useState(0);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const startDay = useMemo(() => new Date().toISOString().slice(0, 10), []);

  useEffect(() => {
    if (!activeWorkspace) return;
    apiRequest<{ openingMinor: string }>('/api/v1/forecasts/simulate', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: activeWorkspace.id,
        startDay,
        horizonDays: horizon,
        events: [],
      }),
    }).then((res) => {
      setOpeningMinor(BigInt(res.openingMinor));
    });
  }, [activeWorkspace, horizon, startDay]);

  const activeEvents = useMemo<ScenarioEvent[]>(() => {
    const list = [...extraEvents];
    if (purchaseRupees > 0) {
      list.unshift({
        id: 'primary-purchase',
        kind: 'purchase',
        label: 'One-time purchase',
        occurredOn: purchaseDate,
        deltaMinor: -BigInt(purchaseRupees) * 100n,
      });
    }
    return list;
  }, [purchaseRupees, purchaseDate, extraEvents]);

  // Recomputes locally on slider scrub without per-frame server calls
  const projection = useMemo(
    () =>
      projectCashFlowSeries({
        startDay,
        openingMinor,
        horizonDays: horizon,
        dailyVariableSpendMinor: 35000n,
        scheduledFlowsByDay: new Map(),
        events: activeEvents,
      }),
    [startDay, openingMinor, horizon, activeEvents]
  );

  const handleSaveScenario = async () => {
    if (!activeWorkspace) return;
    await apiRequest('/api/v1/forecasts/scenarios', {
      method: 'POST',
      body: JSON.stringify({
        workspaceId: activeWorkspace.id,
        name: `Purchase ₹${purchaseRupees.toLocaleString('en-IN')}`,
        horizonDays: horizon,
        baselineCloseMinor: projection.baselineCloseMinor.toString(),
        scenarioCloseMinor: projection.scenarioCloseMinor.toString(),
        lowestScenarioMinor: projection.lowestScenarioMinor.toString(),
        events: activeEvents.map((e) => ({ ...e, deltaMinor: e.deltaMinor.toString() })),
      }),
    });
    setSavedNotice('Scenario saved.');
  };

  const currency = activeWorkspace?.currency ?? 'INR';
  const fmt = (val: bigint) => (masked ? '••••' : formatMoneyDisplay(val, currency, 2, true));
  const scrubbedDay = projection.days[Math.min(scrubIndex, Math.max(0, projection.days.length - 1))];

  const chartOptions: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: reducedMotion ? false : { duration: 300 },
    plugins: { legend: { display: true }, tooltip: { enabled: !masked } },
    scales: {
      x: { grid: { display: false }, ticks: { maxTicksLimit: 6, color: '#586D67' } },
      y: {
        grid: { color: '#DFE8E4' },
        ticks: {
          color: '#586D67',
          callback: (v) => (masked ? '••' : `₹${Number(v).toLocaleString('en-IN')}`),
        },
      },
    },
  };

  return (
    <Shell title="Forecast" subtitle="SpendLog / Simulator" onAddClick={onOpenAdd}>
      <div className="space-y-5">
        <nav aria-label="Forecast sections" className="flex flex-wrap gap-2 border-b border-[#DFE8E4] pb-3">
          <Link to="/forecast" className="px-3.5 py-2 rounded-[10px] bg-[#00745B] text-white text-[13px] font-semibold">
            Simulator
          </Link>
          <Link to="/forecast/scenarios" className="px-3.5 py-2 rounded-[10px] bg-white border border-[#DFE8E4] text-[#123D34] text-[13px] font-semibold">
            Scenarios
          </Link>
          <Link to="/forecast/accuracy" className="px-3.5 py-2 rounded-[10px] bg-white border border-[#DFE8E4] text-[#123D34] text-[13px] font-semibold">
            Accuracy
          </Link>
        </nav>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[19px] font-bold text-[#123D34]">Can I afford it?</h2>
          <div className="flex items-center gap-2">
            <select
              aria-label="Forecast horizon"
              value={horizon}
              onChange={(e) => {
                setHorizon(Number(e.target.value) as ForecastHorizon);
                setScrubIndex(0);
              }}
              className="min-h-[40px] px-3 rounded-[10px] border border-[#DFE8E4] bg-white text-[13px] font-semibold"
            >
              {HORIZONS.map((h) => (
                <option key={h} value={h}>{h} days</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                setPurchaseRupees(0);
                setExtraEvents([]);
                setSavedNotice(null);
              }}
              className="min-h-[40px] px-3 rounded-[10px] border border-[#DFE8E4] bg-white text-[13px] font-semibold inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </button>
          </div>
        </div>

        {savedNotice && (
          <div role="status" className="p-3 rounded-[12px] bg-[#E5F7EF] text-[#00745B] text-[13px]">
            {savedNotice}
          </div>
        )}

        <div className="grid grid-cols-1 min-[821px]:grid-cols-[1.93fr_1fr] gap-5">
          <section className="bg-white rounded-[20px] border border-[#DFE8E4] p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-b border-[#DFE8E4] pb-4">
              <div>
                <p className="text-[12px] text-[#586D67]">Today</p>
                <p className="text-[26px] font-bold tabular-nums">{fmt(openingMinor)}</p>
              </div>
              <div>
                <p className="text-[12px] text-[#586D67]">Lowest · {projection.lowestScenarioDay}</p>
                <p className={`text-[26px] font-bold tabular-nums ${projection.lowestScenarioMinor < 0n ? 'text-[#B91C1C]' : 'text-[#123D34]'}`}>
                  {fmt(projection.lowestScenarioMinor)}
                </p>
              </div>
              <div>
                <p className="text-[12px] text-[#586D67]">In {horizon} days</p>
                <p className="text-[26px] font-bold tabular-nums">{fmt(projection.scenarioCloseMinor)}</p>
              </div>
            </div>

            <div className="h-[220px]">
              <Line
                data={{
                  labels: projection.days.map((d) => d.day.slice(5)),
                  datasets: [
                    {
                      label: 'Scenario',
                      data: projection.days.map((d) => (masked ? 0 : Number(d.scenarioMinor / 100n))),
                      borderColor: '#00745B',
                      backgroundColor: 'rgba(41, 196, 145, 0.12)',
                      fill: true,
                      pointRadius: 0,
                    },
                    {
                      label: 'Current plan',
                      data: projection.days.map((d) => (masked ? 0 : Number(d.baselineMinor / 100n))),
                      borderColor: '#D97706',
                      borderDash: [5, 5],
                      fill: false,
                      pointRadius: 0,
                    },
                  ],
                }}
                options={chartOptions}
              />
            </div>

            <div className="grid grid-cols-2 text-[13px] pt-2 border-t border-[#DFE8E4]">
              <span className="text-[#586D67]">Baseline at finish: <strong className="text-[#123D34] tabular-nums">{fmt(projection.baselineCloseMinor)}</strong></span>
              <span className="text-right text-[#586D67]">Difference: <strong className="text-[#123D34] tabular-nums">{fmt(projection.differenceMinor)}</strong></span>
            </div>
          </section>

          <section className="rounded-[20px] border border-[#DFE8E4] bg-[#E5F7EF] p-6 space-y-4">
            <h3 className="text-[19px] font-bold text-[#123D34]">One-time purchase</h3>
            <div>
              <p className="text-[12px] text-[#586D67]">Amount · {currency}</p>
              <p className="text-[32px] font-bold tabular-nums text-[#123D34]">
                {masked ? '••••' : `₹${purchaseRupees.toLocaleString('en-IN')}`}
              </p>
              <input
                type="range"
                min={0}
                max={200000}
                step={500}
                aria-label="Purchase amount slider"
                value={purchaseRupees}
                onChange={(e) => setPurchaseRupees(Number(e.target.value))}
                className="w-full accent-[#00745B] mt-2"
              />
              <input
                type="number"
                min={0}
                aria-label="Exact purchase amount"
                value={purchaseRupees}
                onChange={(e) => setPurchaseRupees(Math.max(0, Number(e.target.value)))}
                className="w-full mt-2 min-h-[40px] px-3 rounded-[10px] border border-[#DFE8E4] bg-white text-[14px] tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="sim-date" className="block text-[12px] font-semibold text-[#586D67] mb-1">
                Purchase date
              </label>
              <input
                id="sim-date"
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
              />
            </div>

            <div className="p-3.5 rounded-[12px] bg-white border border-[#DFE8E4] text-[13px]">
              <p className="font-semibold text-[#00745B]">
                Lowest point on {projection.lowestScenarioDay}: {fmt(projection.lowestScenarioMinor)}
              </p>
              {projection.firstShortfallDay && (
                <p className="text-[#B91C1C] font-semibold mt-1">
                  Shortfall starts {projection.firstShortfallDay}
                </p>
              )}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  setExtraEvents((ev) => [
                    ...ev,
                    {
                      id: `ev-${ev.length + 1}`,
                      kind: 'salary_delay',
                      label: 'Salary delay buffer',
                      occurredOn: purchaseDate,
                      deltaMinor: -500000n,
                    },
                  ])
                }
                className="min-h-[44px] px-4 rounded-[12px] bg-white border border-[#DFE8E4] text-[13px] font-semibold inline-flex items-center gap-1"
              >
                <Plus className="w-4 h-4" /> Event
              </button>
              <button
                type="button"
                onClick={handleSaveScenario}
                className="flex-1 min-h-[44px] px-4 rounded-[12px] bg-[#00745B] text-white text-[14px] font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" /> Save
              </button>
            </div>
          </section>
        </div>

        {/* Inspect a day scrubber */}
        {scrubbedDay && (
          <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[16px] font-bold">Inspect a day · {scrubbedDay.day}</h3>
              <span className="text-[14px] font-bold tabular-nums">{fmt(scrubbedDay.scenarioMinor)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={Math.max(0, projection.days.length - 1)}
              value={scrubIndex}
              onChange={(e) => setScrubIndex(Number(e.target.value))}
              aria-label="Inspect forecast day"
              className="w-full accent-[#00745B]"
            />
          </section>
        )}
      </div>
    </Shell>
  );
}
