import { Link, useLocation } from 'react-router-dom';

const TABS = [
  { to: '/settings', label: 'Preferences' },
  { to: '/settings/security', label: 'Security' },
  { to: '/settings/notifications', label: 'Notifications' },
  { to: '/settings/data', label: 'Data & Backups' },
  { to: '/settings/android', label: 'Android' },
  { to: '/settings/demo', label: 'Demo' },
];

export function SettingsNav() {
  const { pathname } = useLocation();
  return (
    <nav aria-label="Settings sections" className="flex flex-wrap gap-2 border-b border-[#DFE8E4] pb-3 mb-5">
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
