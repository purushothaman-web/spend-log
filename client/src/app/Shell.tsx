import React, { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Home,
  ArrowLeftRight,
  Wallet,
  Calendar,
  TrendingUp,
  BarChart3,
  Sparkles,
  Inbox,
  SlidersHorizontal,
  Search,
  Eye,
  EyeOff,
  HelpCircle,
  Menu,
  X,
  Plus,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useWorkspace } from '../context/WorkspaceContext';
import { CommandPalette } from './CommandPalette';

const WORKSPACE_NAV = [
  { to: '/', label: 'Overview', icon: Home, end: true },
  { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
  { to: '/accounts', label: 'Accounts', icon: Wallet },
  { to: '/planning/budgets', label: 'Planning', icon: Calendar },
  { to: '/forecast', label: 'Forecast', icon: TrendingUp },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/assistant', label: 'Assistant', icon: Sparkles },
];

const MANAGE_NAV = [
  { to: '/inbox', label: 'Inbox', icon: Inbox },
  { to: '/settings', label: 'Settings', icon: SlidersHorizontal },
];

export function BrandMark() {
  return (
    <Link to="/" className="inline-flex items-center gap-[8px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#00745B] rounded-lg">
      <img
        src="/assets/SpendLog-04-Ribbon-Emerald.svg"
        alt=""
        aria-hidden="true"
        className="w-[38px] h-[38px] shrink-0"
      />
      <span className="text-[26px] leading-none font-bold tracking-[-0.02em] text-[#123D34]">
        SpendLog
      </span>
    </Link>
  );
}

export function Shell({
  title,
  subtitle,
  onAddClick,
  children,
}: {
  title: string;
  subtitle?: string;
  onAddClick?: () => void;
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  const { activeWorkspace, masked, toggleMasked, exitDemo } = useWorkspace();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const initials = (user?.name || user?.email || 'U').slice(0, 1).toUpperCase();

  const renderRailContent = () => (
    <div className="flex flex-col h-full justify-between py-6 px-4 bg-white border-r border-[#DFE8E4]">
      <div className="space-y-6">
        <div className="px-1">
          <BrandMark />
        </div>

        <nav aria-label="Workspace navigation" className="space-y-6">
          <div>
            <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#586D67]">
              Workspace
            </p>
            <ul className="space-y-1">
              {WORKSPACE_NAV.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.end}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3 min-h-[44px] rounded-[12px] text-[14px] transition-colors ${
                          isActive
                            ? 'bg-[#E5F7EF] text-[#00745B] font-semibold'
                            : 'text-[#123D34] font-medium hover:bg-[#F4F9F6]'
                        }`
                      }
                    >
                      <Icon className="w-[19px] h-[19px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                      <span>{item.label}</span>
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>

          <div>
            <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#586D67]">
              Manage
            </p>
            <ul className="space-y-1">
              {MANAGE_NAV.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      className={({ isActive }) =>
                        `flex items-center gap-3 px-3 min-h-[44px] rounded-[12px] text-[14px] transition-colors ${
                          isActive
                            ? 'bg-[#E5F7EF] text-[#00745B] font-semibold'
                            : 'text-[#123D34] font-medium hover:bg-[#F4F9F6]'
                        }`
                      }
                    >
                      <Icon className="w-[19px] h-[19px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
                      <span>{item.label}</span>
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        </nav>
      </div>

      <div className="pt-4 border-t border-[#DFE8E4]">
        <NavLink
          to="/settings/demo"
          className={({ isActive }) =>
            `flex items-center gap-3 px-3 min-h-[44px] rounded-[12px] text-[14px] transition-colors ${
              isActive || activeWorkspace?.isDemo
                ? 'bg-[#E5F7EF] text-[#00745B] font-semibold'
                : 'bg-[#F4F9F6] text-[#123D34] font-medium hover:bg-[#E5F7EF]'
            }`
          }
        >
          <Users className="w-[18px] h-[18px] shrink-0" strokeWidth={1.8} aria-hidden="true" />
          <span>Demo workspace</span>
        </NavLink>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F9F6] text-[#123D34] flex">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Desktop sticky rail (>1150px) */}
      <aside className="hidden min-[1151px]:block w-[215px] shrink-0 sticky top-0 h-screen">
        {renderRailContent()}
      </aside>

      {/* Mobile/Tablet drawer (<=1150px) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 min-[1151px]:hidden flex">
          <div
            className="fixed inset-0 bg-[#123D34]/25"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[260px] max-w-[85vw] h-full bg-white shadow-xl">
            <div className="flex justify-end p-2 border-b border-[#DFE8E4]">
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close navigation menu"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-[#123D34] hover:bg-[#F4F9F6]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="h-[calc(100%-61px)] overflow-y-auto">{renderRailContent()}</div>
          </aside>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Global 84px Header */}
        <header className="h-[84px] bg-white/80 backdrop-blur border-b border-[#DFE8E4] px-4 sm:px-[3.3%] flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              className="min-[1151px]:hidden min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl border border-[#DFE8E4] bg-white text-[#123D34]"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="flex items-center justify-between gap-3 w-full max-w-[380px] min-h-[44px] px-3.5 rounded-[12px] bg-[#F4F9F6] border border-[#DFE8E4] text-[#586D67] text-[14px] hover:border-[#00745B]/40 transition-colors"
              aria-label="Search or jump to (Ctrl+K)"
            >
              <span className="flex items-center gap-2.5 truncate">
                <Search className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                <span className="truncate">Search or jump to...</span>
              </span>
              <kbd className="hidden sm:inline-block text-[11px] font-semibold px-2 py-0.5 rounded bg-white border border-[#DFE8E4] text-[#586D67]">
                Ctrl K
              </kbd>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {activeWorkspace?.isDemo && (
              <button
                type="button"
                onClick={() => exitDemo()}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-full bg-[#FEF3C7] text-[#B45309] text-[12px] font-semibold border border-[#F59E0B]/30 hover:bg-[#FDE68A]"
              >
                Demo mode · Exit
              </button>
            )}

            <button
              type="button"
              onClick={toggleMasked}
              aria-label={masked ? 'Show financial amounts' : 'Mask financial amounts'}
              aria-pressed={masked}
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl hover:bg-[#F4F9F6] text-[#123D34]"
            >
              {masked ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>

            <Link
              to="/settings"
              aria-label="Help and preferences"
              className="hidden sm:inline-flex min-w-[44px] min-h-[44px] items-center justify-center rounded-xl hover:bg-[#F4F9F6] text-[#123D34]"
            >
              <HelpCircle className="w-5 h-5" />
            </Link>

            <Link
              to="/inbox"
              aria-label="Financial Inbox"
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl hover:bg-[#F4F9F6] text-[#123D34]"
            >
              <Inbox className="w-5 h-5" />
            </Link>

            <Link
              to="/profile"
              aria-label="Profile and account"
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full bg-[#FEF3C7] text-[#92400E] font-bold text-[14px] border border-[#DFE8E4]"
            >
              {initials}
            </Link>
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main id="main-content" className="flex-1 w-full max-w-[1660px] mx-auto px-4 sm:px-[3.3%] py-6">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 mb-6">
            <div>
              <h1 className="text-[28px] sm:text-[34px] leading-[1.15] font-bold tracking-[-0.02em] text-[#123D34]">
                {title}
              </h1>
              {subtitle && (
                <p className="mt-1 text-[14px] text-[#586D67]">{subtitle}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => (onAddClick ? onAddClick() : navigate('/transactions'))}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-[12px] bg-[#00745B] hover:bg-[#005F4A] text-white text-[14px] font-semibold transition-colors"
              >
                <Plus className="w-[18px] h-[18px]" aria-hidden="true" />
                <span>Add transaction</span>
              </button>
            </div>
          </div>

          {children}
        </main>
      </div>

      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
