import React, { useState } from 'react';
import { Shield, Trash2, LogOut, User } from 'lucide-react';
import { Shell } from '../../app/Shell';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../lib/apiClient';

export function ProfilePage() {
  const { user, setUser, logout } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [totpSecret, setTotpSecret] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [confirmDeleteEmail, setConfirmDeleteEmail] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSaveIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const res = await apiRequest<{ user: NonNullable<typeof user> }>('/api/v1/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    });
    setUser(res.user);
    setStatusMsg('Profile identity updated.');
  };

  const handleStart2fa = async () => {
    setErrorMsg(null);
    const res = await apiRequest<{ secret: string; otpauthUri: string }>('/api/v1/auth/2fa/setup', {
      method: 'POST',
    });
    setTotpSecret(res.secret);
  };

  const handleVerify2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ totpEnabled: boolean; recoveryCodes: string[] }>(
        '/api/v1/auth/2fa/verify',
        { method: 'POST', body: JSON.stringify({ code: totpCode }) }
      );
      setRecoveryCodes(res.recoveryCodes);
      setTotpSecret(null);
      if (user) setUser({ ...user, totpEnabled: true });
      setStatusMsg('Two-factor verification activated. Store your recovery codes safely.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid code');
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      await apiRequest('/api/v1/auth/account', {
        method: 'DELETE',
        body: JSON.stringify({ confirmEmail: confirmDeleteEmail }),
      });
      await logout();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Deletion failed');
    }
  };

  return (
    <Shell title="Profile & account" subtitle="Identity, credentials, and account lifecycle">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {statusMsg && (
          <div role="status" className="lg:col-span-2 p-3.5 rounded-[12px] bg-[#E5F7EF] text-[#00745B] text-[14px]">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div role="alert" className="lg:col-span-2 p-3.5 rounded-[12px] bg-[#FEE2E2] text-[#B91C1C] text-[14px]">
            {errorMsg}
          </div>
        )}

        {/* Section 1: Identity */}
        <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <User className="w-5 h-5 text-[#00745B]" aria-hidden="true" />
            <h2 className="text-[19px] font-bold">Identity</h2>
          </div>
          <form onSubmit={handleSaveIdentity} className="space-y-4">
            <div>
              <label className="block text-[13px] font-semibold text-[#586D67] mb-1">Email</label>
              <p className="text-[14px] font-medium text-[#123D34]">{user?.email}</p>
            </div>
            <div>
              <label htmlFor="prof-name" className="block text-[13px] font-semibold text-[#123D34] mb-1.5">
                Display name
              </label>
              <input
                id="prof-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]"
              >
                Save identity
              </button>
              <button
                type="button"
                onClick={() => logout()}
                className="min-h-[44px] px-4 rounded-[12px] border border-[#DFE8E4] text-[#123D34] font-semibold text-[14px] inline-flex items-center gap-2"
              >
                <LogOut className="w-4 h-4" aria-hidden="true" /> Sign out
              </button>
            </div>
          </form>
        </section>

        {/* Section 2: Credentials & 2FA */}
        <section className="bg-white rounded-[18px] border border-[#DFE8E4] p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-[#00745B]" aria-hidden="true" />
            <h2 className="text-[19px] font-bold">Credentials & Two-Factor</h2>
          </div>
          <p className="text-[14px] text-[#586D67]">
            Authenticator 2FA: <strong className="text-[#123D34]">{user?.totpEnabled ? 'Enabled' : 'Not enabled'}</strong>
          </p>
          {!user?.totpEnabled && !totpSecret && (
            <button
              type="button"
              onClick={handleStart2fa}
              className="min-h-[44px] px-4 rounded-[12px] bg-[#E5F7EF] text-[#00745B] font-semibold text-[14px]"
            >
              Set up authenticator 2FA
            </button>
          )}
          {totpSecret && (
            <form onSubmit={handleVerify2fa} className="space-y-3 p-4 rounded-[12px] bg-[#F4F9F6] border border-[#DFE8E4]">
              <p className="text-[13px] text-[#123D34]">
                Secret key: <code className="font-mono font-semibold">{totpSecret}</code>
              </p>
              <input
                type="text"
                inputMode="numeric"
                required
                placeholder="Enter 6-digit code"
                aria-label="6-digit authenticator code"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]"
              >
                Verify and activate
              </button>
            </form>
          )}
          {recoveryCodes && (
            <div className="p-4 rounded-[12px] bg-[#FEF3C7] text-[#92400E] text-[13px] space-y-1">
              <p className="font-semibold">Single-use recovery codes (save now):</p>
              <p className="font-mono">{recoveryCodes.join(' · ')}</p>
            </div>
          )}
        </section>

        {/* Section 3: Account deletion */}
        <section className="lg:col-span-2 bg-white rounded-[18px] border border-[#FECACA] p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-[#B91C1C]">
            <Trash2 className="w-5 h-5" aria-hidden="true" />
            <h2 className="text-[19px] font-bold">Delete account</h2>
          </div>
          <p className="text-[14px] text-[#586D67]">
            Permanently deletes your account, workspaces, accounts, and ledger records. Type{' '}
            <strong className="text-[#123D34]">{user?.email}</strong> to confirm.
          </p>
          <form onSubmit={handleDeleteAccount} className="flex flex-col sm:flex-row gap-3">
            <input
              type="email"
              required
              placeholder="Confirm your email"
              aria-label="Confirm email for account deletion"
              value={confirmDeleteEmail}
              onChange={(e) => setConfirmDeleteEmail(e.target.value)}
              className="flex-1 min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
            />
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-[12px] bg-[#B91C1C] text-white font-semibold text-[14px]"
            >
              Delete my account
            </button>
          </form>
        </section>
      </div>
    </Shell>
  );
}
