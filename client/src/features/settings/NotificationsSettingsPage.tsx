import React, { useEffect, useState } from 'react';
import { Shell } from '../../app/Shell';
import { apiRequest } from '../../lib/apiClient';
import { SettingsNav } from './SettingsNav';

export function NotificationsSettingsPage() {
  const [inAppEnabled, setInAppEnabled] = useState(true);
  const [browserEnabled, setBrowserEnabled] = useState(false);
  const [emailDigest, setEmailDigest] = useState<'off' | 'daily' | 'weekly' | 'monthly'>('weekly');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    apiRequest<{
      inAppEnabled: boolean;
      browserEnabled: boolean;
      emailDigest: 'off' | 'daily' | 'weekly' | 'monthly';
    }>('/api/v1/notifications/preferences').then((res) => {
      setInAppEnabled(res.inAppEnabled);
      setBrowserEnabled(res.browserEnabled);
      setEmailDigest(res.emailDigest);
    });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/api/v1/notifications/preferences', {
      method: 'PATCH',
      body: JSON.stringify({ inAppEnabled, browserEnabled, emailDigest }),
    });
    setSaved(true);
  };

  return (
    <Shell title="Notifications" subtitle="Opt-in channels, digest cadence, and quiet hours">
      <SettingsNav />
      <form onSubmit={handleSave} className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-4 max-w-[560px]">
        {saved && <div role="status" className="p-3 rounded-[12px] bg-[#E5F7EF] text-[#00745B] text-[13px]">Preferences saved.</div>}
        <label className="flex items-center justify-between min-h-[44px]">
          <span className="text-[14px] font-medium">In-app Financial Inbox alerts</span>
          <input type="checkbox" checked={inAppEnabled} onChange={(e) => setInAppEnabled(e.target.checked)} className="w-5 h-5 accent-[#00745B]" />
        </label>
        <label className="flex items-center justify-between min-h-[44px]">
          <span className="text-[14px] font-medium">Browser notifications</span>
          <input type="checkbox" checked={browserEnabled} onChange={(e) => setBrowserEnabled(e.target.checked)} className="w-5 h-5 accent-[#00745B]" />
        </label>
        <div>
          <label htmlFor="notif-digest" className="block text-[13px] font-semibold mb-1.5">Email summary digest</label>
          <select
            id="notif-digest"
            value={emailDigest}
            onChange={(e) => setEmailDigest(e.target.value as typeof emailDigest)}
            className="w-full min-h-[44px] px-3 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
          >
            <option value="off">Off</option>
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
            <option value="monthly">Monthly</option>
          </select>
        </div>
        <button type="submit" className="min-h-[44px] px-5 rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]">
          Save preferences
        </button>
      </form>
    </Shell>
  );
}
