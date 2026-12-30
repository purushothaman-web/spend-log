import { GoogleButton } from './GoogleButton';
import React, { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ShieldCheck, MailCheck, AlertCircle, ArrowLeft } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiRequest, ApiClientError } from '../../lib/apiClient';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset' | 'verify';

export function AuthPage({ modeOverride }: { modeOverride?: AuthMode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { token } = useParams<{ token: string }>();
  const { login, register, loginWithGoogle } = useAuth();

  const derivedMode: AuthMode =
    modeOverride ??
    (location.pathname.startsWith('/register')
      ? 'register'
      : location.pathname.startsWith('/forgot-password')
        ? 'forgot'
        : location.pathname.startsWith('/reset-password')
          ? 'reset'
          : location.pathname.startsWith('/verify-email')
            ? 'verify'
            : 'login');

  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [googleToken, setGoogleToken] = useState('');
  const [needs2fa, setNeeds2fa] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [verifyState, setVerifyState] = useState<'pending' | 'verified' | 'expired'>('pending');

  React.useEffect(() => {
    setError(null);
    setGoogleToken('');
    setNeeds2fa(false);
    setTotpCode('');
    setRecoveryCode('');
    setNotice(null);
    if (derivedMode === 'verify' && token) {
      setVerifyState('pending');
      apiRequest<{ message: string }>(`/api/v1/auth/verify-email/${encodeURIComponent(token)}`)
        .then((res) => {
          setVerifyState('verified');
          setNotice(res.message);
        })
        .catch((err) => {
          setVerifyState('expired');
          setError(err instanceof Error ? err.message : 'Verification link expired');
        });
    }
  }, [derivedMode, token]);

  const handleGoogle = async (token: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const complete = await loginWithGoogle(token, googleToken ? {
        totpCode: totpCode.trim() || undefined, recoveryCode: recoveryCode.trim() || undefined,
      } : undefined);
      if (complete) navigate('/', { replace: true });
      else {
        setGoogleToken(token);
        setNeeds2fa(true);
        setNotice('Enter your authenticator code or a recovery code.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed');
    } finally { setBusy(false); }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (googleToken) return handleGoogle(googleToken);
    setBusy(true);
    setError(null);
    try {
      const res = await login(
        email,
        password,
        needs2fa ? { totpCode: totpCode || undefined, recoveryCode: recoveryCode || undefined } : undefined
      );
      if (res.requiresTwoFactor) {
        setNeeds2fa(true);
        setNotice('Enter your 6-digit authenticator code or a recovery code.');
      } else {
        navigate('/');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const msg = await register(email, password, name);
      setNotice(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/v1/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/v1/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token, password }),
      });
      setPassword('');
      setNotice(res.message);
    } catch (err) {
      setPassword('');
      setError(err instanceof ApiClientError ? err.message : 'Reset link expired or invalid');
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    if (!email) {
      setError('Enter your email address to resend verification.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/v1/auth/resend-verification', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      setNotice(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend verification');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F9F6] flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-[440px] bg-white rounded-[20px] border border-[#DFE8E4] p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-[8px] mb-6">
          <img
            src="/assets/SpendLog-04-Ribbon-Emerald.svg"
            alt=""
            aria-hidden="true"
            className="w-[38px] h-[38px]"
          />
          <span className="text-[26px] font-bold tracking-[-0.02em] text-[#123D34]">
            SpendLog
          </span>
        </div>

        {(derivedMode === 'login' || derivedMode === 'register') && (
          <div className="grid grid-cols-2 gap-2 p-1 rounded-[12px] bg-[#F4F9F6] border border-[#DFE8E4] mb-6" role="tablist">
            <Link
              to="/login"
              role="tab"
              aria-selected={derivedMode === 'login'}
              className={`min-h-[44px] flex items-center justify-center rounded-[10px] text-[14px] font-semibold transition-colors ${
                derivedMode === 'login' ? 'bg-white text-[#00745B] shadow-sm' : 'text-[#586D67]'
              }`}
            >
              Sign in
            </Link>
            <Link
              to="/register"
              role="tab"
              aria-selected={derivedMode === 'register'}
              className={`min-h-[44px] flex items-center justify-center rounded-[10px] text-[14px] font-semibold transition-colors ${
                derivedMode === 'register' ? 'bg-white text-[#00745B] shadow-sm' : 'text-[#586D67]'
              }`}
            >
              Create account
            </Link>
          </div>
        )}

        {error && (
          <div role="alert" className="mb-4 flex items-start gap-2.5 p-3 rounded-[12px] bg-[#FEE2E2] text-[#B91C1C] text-[13px]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {notice && (
          <div role="status" className="mb-4 flex items-start gap-2.5 p-3 rounded-[12px] bg-[#E5F7EF] text-[#00745B] text-[13px]">
            <MailCheck className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}

        {(derivedMode === 'login' || derivedMode === 'register') && !needs2fa && !busy && (
          <GoogleButton onToken={handleGoogle} />
        )}
        {(derivedMode === 'login' || googleToken) && (
          <form onSubmit={handleLogin} className="space-y-4">
            {!googleToken && <>
            <div>
              <label htmlFor="login-email" className="block text-[13px] font-semibold text-[#123D34] mb-1.5">
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px] focus:outline-none focus:border-[#00745B]"
              />
            </div>
            <div>
              <label htmlFor="login-password" className="block text-[13px] font-semibold text-[#123D34] mb-1.5">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px] focus:outline-none focus:border-[#00745B]"
              />
            </div>

            </>}
            {needs2fa && (
              <div className="p-3.5 rounded-[12px] bg-[#F4F9F6] border border-[#DFE8E4] space-y-3">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-[#123D34]">
                  <ShieldCheck className="w-4 h-4 text-[#00745B]" aria-hidden="true" />
                  <span>Two-factor verification</span>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="6-digit authenticator code"
                  aria-label="6-digit authenticator code"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
                />
                <input
                  type="text"
                  placeholder="Or single-use recovery code"
                  aria-label="Recovery code"
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] bg-white text-[14px]"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] rounded-[12px] bg-[#00745B] hover:bg-[#005F4A] disabled:opacity-60 text-white font-semibold text-[14px] transition-colors"
            >
              {busy ? 'Signing in...' : 'Sign in'}
            </button>

            {googleToken ? (
              <button type="button" disabled={busy} className="text-sm text-[#00745B]" onClick={() => {
                setGoogleToken(''); setNeeds2fa(false); setError(null); setNotice(null);
                setTotpCode(''); setRecoveryCode('');
              }}>Cancel Google sign-in</button>
            ) : <div className="flex items-center justify-between text-[13px] pt-1">
              <Link to="/forgot-password" className="text-[#00745B] font-semibold hover:underline">
                Forgot password?
              </Link>
            </div>}
          </form>
        )}

        {!googleToken && derivedMode === 'register' && (
          <form onSubmit={handleRegister} className="space-y-4">
            <div>
              <label htmlFor="reg-name" className="block text-[13px] font-semibold text-[#123D34] mb-1.5">
                Display name
              </label>
              <input
                id="reg-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
            </div>
            <div>
              <label htmlFor="reg-email" className="block text-[13px] font-semibold text-[#123D34] mb-1.5">
                Email address
              </label>
              <input
                id="reg-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
            </div>
            <div>
              <label htmlFor="reg-password" className="block text-[13px] font-semibold text-[#123D34] mb-1.5">
                Password (8+ characters)
              </label>
              <input
                id="reg-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] rounded-[12px] bg-[#00745B] hover:bg-[#005F4A] disabled:opacity-60 text-white font-semibold text-[14px]"
            >
              {busy ? 'Creating account...' : 'Create account'}
            </button>
          </form>
        )}

        {derivedMode === 'forgot' && (
          <form onSubmit={handleForgot} className="space-y-4">
            <h1 className="text-[19px] font-bold text-[#123D34]">Reset password</h1>
            <p className="text-[13px] text-[#586D67]">
              Enter your email address. If an account exists, we will send reset instructions.
            </p>
            <input
              type="email"
              required
              aria-label="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]"
            >
              {busy ? 'Sending...' : 'Send reset link'}
            </button>
            <Link to="/login" className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#00745B]">
              <ArrowLeft className="w-4 h-4" /> Back to sign in
            </Link>
          </form>
        )}

        {derivedMode === 'reset' && (
          <form onSubmit={handleReset} className="space-y-4">
            <h1 className="text-[19px] font-bold text-[#123D34]">Set new password</h1>
            <input
              type="password"
              required
              minLength={8}
              placeholder="New password (8+ characters)"
              aria-label="New password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]"
            >
              {busy ? 'Updating...' : 'Update password'}
            </button>
            <div className="flex justify-between text-[13px]">
              <Link to="/forgot-password" className="text-[#00745B] font-semibold">
                Request a new link
              </Link>
              <Link to="/login" className="text-[#586D67]">
                Sign in
              </Link>
            </div>
          </form>
        )}

        {derivedMode === 'verify' && (
          <div className="space-y-4">
            <h1 className="text-[19px] font-bold text-[#123D34]">Email verification</h1>
            <p className="text-[14px] text-[#586D67]">
              {verifyState === 'pending' && 'Verifying your email address...'}
              {verifyState === 'verified' && 'Your email is verified. You can now sign in.'}
              {verifyState === 'expired' && 'This verification link is invalid or expired.'}
            </p>
            {verifyState === 'expired' && (
              <div className="space-y-2">
                <input
                  type="email"
                  placeholder="Enter your email to resend"
                  aria-label="Email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-[12px] border border-[#DFE8E4] text-[14px]"
                />
                <button
                  type="button"
                  onClick={handleResendVerification}
                  className="w-full min-h-[44px] rounded-[12px] bg-[#00745B] text-white font-semibold text-[14px]"
                >
                  Resend verification link
                </button>
              </div>
            )}
            <Link
              to="/login"
              className="w-full min-h-[44px] inline-flex items-center justify-center rounded-[12px] border border-[#DFE8E4] font-semibold text-[14px] text-[#123D34]"
            >
              Continue to sign in
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
