import { Link, useLocation } from 'react-router-dom';

const TABS = [
  { to: '/planning/budgets', label: 'Budgets' },
  { to: '/planning/goals', label: 'Goals' },
  { to: '/planning/recurring', label: 'Recurring' },
  { to: '/planning/calendar', label: 'Calendar' },
  { to: '/planning/challenges', label: 'Challenges' },
  { to: '/planning/close', label: 'Cycle close' },
];

export function PlanningNav() {
  const { pathname } = useLocation();
  return (
    <nav aria-label="Planning sections" className="flex flex-wrap gap-2 border-b border-[#DFE8E4] pb-3">
      {TABS.map((t) => {
        const active = pathname === t.to;
        return (
          <Link
            key={t.to}
            to={t.to}
            className={`px-3.5 py-2 rounded-[10px] text-[13px] font-semibold ${
              active
                ? 'bg-[#00745B] text-white'
                : 'bg-white border border-[#DFE8E4] text-[#123D34]'
            }`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
