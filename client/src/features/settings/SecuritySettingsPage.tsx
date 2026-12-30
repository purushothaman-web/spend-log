import { useAuth, type AuthUser } from '../../context/AuthContext';
import { GoogleButton } from '../auth/GoogleButton';
import { useEffect, useState } from 'react';
import { Monitor, Trash2 } from 'lucide-react';
import { Shell } from '../../app/Shell';
import { apiRequest } from '../../lib/apiClient';
import { SettingsNav } from './SettingsNav';

interface SessionRow {
  id: string;
  deviceLabel: string;
  ipMasked: string;
  lastActiveAt: string;
}

export function SecuritySettingsPage() {
  const { user, setUser } = useAuth();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function updateGoogle(idToken?: string) {
    if (busy || (!idToken && !window.confirm('Remove Google sign-in and keep using your password?'))) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await apiRequest<{ user: AuthUser }>('/api/v1/auth/google/' + (idToken ? 'link' : 'unlink'), {
        method: 'POST', body: JSON.stringify({ idToken }),
      });
      setUser(result.user);
      setMessage(idToken ? 'Google sign-in linked.' : 'Google sign-in removed.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not update Google sign-in.');
    } finally { setBusy(false); }
  }
  const [sessions, setSessions] = useState<SessionRow[]>([]);

  const loadSessions = async () => {
    const res = await apiRequest<{ sessions: SessionRow[] }>('/api/v1/auth/sessions');
    setSessions(res.sessions);
  };

  useEffect(() => {
    loadSessions();
  }, []);

  const handleRevoke = async (id: string) => {
    await apiRequest(`/api/v1/auth/sessions/${id}`, { method: 'DELETE' });
    await loadSessions();
  };

  return (
    <Shell title="Security" subtitle="Active devices, session revocation, and protection">
      <SettingsNav />
      <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-3 max-w-[760px] mb-5 text-sm">
        <h2 className="text-[19px] font-bold">Google sign-in</h2>
        {busy ? 'Updating…' : user?.hasGoogleLinked ? (
          <div>Connected · {user.email}
            {user.hasPassword ? <button className="ml-3 font-semibold text-[#B91C1C]" onClick={() => updateGoogle()}>Unlink Google</button>
              : <p>Set a password before removing Google sign-in.</p>}
          </div>
        ) : <GoogleButton link onToken={updateGoogle} />}
        {message && <p role="status">{message}</p>}
      </section>
      <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-4 max-w-[760px]">
        <h2 className="text-[19px] font-bold">Active sessions ({sessions.length})</h2>
        <ul className="divide-y divide-[#DFE8E4]">
          {sessions.map((s) => (
            <li key={s.id} className="py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Monitor className="w-5 h-5 text-[#00745B]" aria-hidden="true" />
                <div>
                  <p className="text-[14px] font-semibold">{s.deviceLabel}</p>
                  <p className="text-[12px] text-[#586D67]">
                    {s.ipMasked} · Last active {new Date(s.lastActiveAt).toLocaleString()}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleRevoke(s.id)}
                className="min-h-[38px] px-3 rounded-[10px] border border-[#FECACA] text-[#B91C1C] text-[13px] font-semibold inline-flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" /> Revoke
              </button>
            </li>
          ))}
        </ul>
      </section>
    </Shell>
  );
}
