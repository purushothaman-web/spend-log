import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Home,
  ArrowLeftRight,
  Wallet,
  Calendar,
  TrendingUp,
  BarChart3,
  Sparkles,
  Inbox,
  SlidersHorizontal,
  User,
  FlaskConical,
} from 'lucide-react';

interface CommandItem {
  id: string;
  label: string;
  section: string;
  path: string;
  icon: React.ReactNode;
}

const COMMAND_ITEMS: CommandItem[] = [
  { id: 'nav-overview', label: 'Overview', section: 'Workspace', path: '/', icon: <Home className="w-4 h-4" /> },
  { id: 'nav-transactions', label: 'Transactions', section: 'Workspace', path: '/transactions', icon: <ArrowLeftRight className="w-4 h-4" /> },
  { id: 'nav-accounts', label: 'Accounts', section: 'Workspace', path: '/accounts', icon: <Wallet className="w-4 h-4" /> },
  { id: 'nav-planning', label: 'Planning & Budgets', section: 'Workspace', path: '/planning/budgets', icon: <Calendar className="w-4 h-4" /> },
  { id: 'nav-forecast', label: 'Forecast & Simulator', section: 'Workspace', path: '/forecast', icon: <TrendingUp className="w-4 h-4" /> },
  { id: 'nav-analytics', label: 'Analytics & Reports', section: 'Workspace', path: '/analytics', icon: <BarChart3 className="w-4 h-4" /> },
  { id: 'nav-assistant', label: 'Assistant', section: 'Workspace', path: '/assistant', icon: <Sparkles className="w-4 h-4" /> },
  { id: 'nav-inbox', label: 'Financial Inbox', section: 'Manage', path: '/inbox', icon: <Inbox className="w-4 h-4" /> },
  { id: 'nav-settings', label: 'Settings & Preferences', section: 'Manage', path: '/settings', icon: <SlidersHorizontal className="w-4 h-4" /> },
  { id: 'nav-demo', label: 'Demo Workspace', section: 'Manage', path: '/settings/demo', icon: <FlaskConical className="w-4 h-4" /> },
  { id: 'nav-profile', label: 'Profile & Account', section: 'Account', path: '/profile', icon: <User className="w-4 h-4" /> },
];

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (open) {
      previousFocusRef.current = document.activeElement as HTMLElement | null;
      setQuery('');
      setSelectedIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    } else if (previousFocusRef.current) {
      previousFocusRef.current.focus();
      previousFocusRef.current = null;
    }
  }, [open]);

  const filtered = COMMAND_ITEMS.filter(
    (item) =>
      item.label.toLowerCase().includes(query.toLowerCase()) ||
      item.section.toLowerCase().includes(query.toLowerCase())
  );

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter' && filtered[selectedIndex]) {
      e.preventDefault();
      navigate(filtered[selectedIndex].path);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#123D34]/25 pt-[12vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      onClick={onClose}
      onKeyDown={handleKeyDown}
    >
      <div
        className="w-full max-w-[495px] rounded-[18px] bg-white border border-[#DFE8E4] shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-[#DFE8E4]">
          <Search className="w-5 h-5 text-[#586D67]" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search destinations, settings, or actions..."
            aria-label="Search destinations, settings, or actions"
            className="w-full text-[14px] text-[#123D34] placeholder:text-[#586D67] focus:outline-none"
          />
          <kbd className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#F4F9F6] text-[#586D67] border border-[#DFE8E4]">
            Esc
          </kbd>
        </div>

        <ul className="max-h-[340px] overflow-y-auto py-2" role="listbox">
          {filtered.length === 0 ? (
            <li className="px-4 py-6 text-center text-[13px] text-[#586D67]">
              No matching destinations found.
            </li>
          ) : (
            filtered.map((item, idx) => {
              const active = idx === selectedIndex;
              return (
                <li key={item.id} role="option" aria-selected={active}>
                  <button
                    type="button"
                    onClick={() => {
                      navigate(item.path);
                      onClose();
                    }}
                    className={`w-full flex items-center justify-between px-4 py-2.5 min-h-[44px] text-left text-[14px] transition-colors ${
                      active ? 'bg-[#E5F7EF] text-[#00745B] font-semibold' : 'text-[#123D34] hover:bg-[#F4F9F6]'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <span aria-hidden="true">{item.icon}</span>
                      <span>{item.label}</span>
                    </span>
                    <span className="text-[12px] text-[#586D67]">{item.section}</span>
                  </button>
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
}
