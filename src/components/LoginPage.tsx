import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, Mail, ShieldCheck, User } from 'lucide-react';
import { apiRequest, ApiError, setInMemorySessionToken } from '../lib/api';
import { signInWithGooglePopup } from '../lib/firebase';
import type { AdminUser } from '../types/app';

interface LoginPageProps {
  onAuthenticated: (user: AdminUser) => void;
}

type AuthViewMode = 'login' | 'setup' | 'forgot' | 'reset';

export const LoginPage: React.FC<LoginPageProps> = ({ onAuthenticated }) => {
  const [mode, setMode] = useState<AuthViewMode>('login');
  const [hasAdminAccount, setHasAdminAccount] = useState<boolean>(true);
  const [hotelName, setHotelName] = useState<string>('HOTEL THAVASI');
  const [hotelLogo, setHotelLogo] = useState<string>(
    '/src/assets/images/hotel_thavasi_emblem_1797277740510.jpg',
  );
  const [checkingBootstrap, setCheckingBootstrap] = useState<boolean>(true);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/bootstrap-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setHasAdminAccount(Boolean(data.hasAdminAccount));
        if (data.hotelName) setHotelName(data.hotelName);
        if (data.hotelLogo) setHotelLogo(data.hotelLogo);
        if (!data.hasAdminAccount) {
          setMode('setup');
        }
      })
      .catch(() => {
        // Fallback silently to standard login mode
      })
      .finally(() => {
        if (active) setCheckingBootstrap(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email.trim() || !password) {
      setError('Please enter both your email address and password.');
      return;
    }
    setSubmitting(true);
    try {
      const data = await apiRequest<{ user: AdminUser; sessionToken: string }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({ email: email.trim(), password, rememberMe }),
        },
      );
      setInMemorySessionToken(data.sessionToken);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFirstAdminSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (name.trim().length < 2) {
      setError('Please enter the administrator full name.');
      return;
    }
    if (!email.trim()) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const data = await apiRequest<{ user: AdminUser; sessionToken: string }>(
        '/api/auth/register-admin',
        {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim(),
            password,
            rememberMe,
          }),
        },
      );
      setInMemorySessionToken(data.sessionToken);
      onAuthenticated(data.user);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to create administrator account.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    setGoogleSubmitting(true);
    try {
      const credential = await signInWithGooglePopup(rememberMe);
      const idToken = await credential.user.getIdToken();
      const data = await apiRequest<{ user: AdminUser }>('/api/auth/me', {
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
      setInMemorySessionToken(null);
      onAuthenticated(data.user);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error && err.message.includes('popup-closed')) {
        setError('Google sign-in popup was closed before completing.');
      } else {
        setError('Google sign-in failed. Verify your account is an authorized administrator.');
      }
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email.trim()) {
      setError('Please enter your administrator email address.');
      return;
    }
    setSubmitting(true);
    try {
      const data = await apiRequest<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      setNotice(data.message);
      setMode('reset');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to request reset code.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email.trim() || !resetCode.trim()) {
      setError('Please provide both your email address and the reset code.');
      return;
    }
    if (password.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const data = await apiRequest<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          email: email.trim(),
          resetCode: resetCode.trim(),
          newPassword: password,
        }),
      });
      setNotice(data.message);
      setPassword('');
      setConfirmPassword('');
      setResetCode('');
      setMode('login');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reset password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Architectural Brand Panel */}
      <div className="relative hidden lg:flex lg:col-span-5 xl:col-span-6 bg-[#0B192C] text-white overflow-hidden flex-col justify-between p-12">
        <img
          src="/src/assets/images/hotel_thavasi_lobby_1797277739657.jpg"
          alt="Hotel Thavasi atrium and hospitality dining hall"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#071222] via-[#0B192C]/80 to-[#0B192C]/60" />

        <div className="relative z-10 flex items-center gap-4">
          <img
            src={hotelLogo}
            alt={`${hotelName} emblem`}
            referrerPolicy="no-referrer"
            className="w-12 h-12 rounded-lg object-cover border border-white/15 bg-[#0B192C]"
          />
          <div>
            <p className="font-display text-lg font-bold tracking-tight text-white">
              {hotelName}
            </p>
            <p className="text-xs text-slate-300 tracking-wide">
              Staff Operations &amp; Incentive Ledger
            </p>
          </div>
        </div>

        <div className="relative z-10 max-w-lg space-y-6">
          <h1 className="font-display text-4xl font-bold leading-tight text-white text-balance">
            HOTEL THAVASI ATTENDANCE SYSTEM
          </h1>
          <p className="text-base text-slate-200 leading-relaxed">
            Centralized staff attendance tracking, automated ₹10 daily attendance
            incentives, and November–October yearly reporting across all seven
            hotel departments.
          </p>
          <div className="pt-4 border-t border-white/15 grid grid-cols-3 gap-6">
            <div>
              <p className="font-mono-num text-2xl font-semibold text-white">7</p>
              <p className="text-xs text-slate-300 mt-1">Departments Managed</p>
            </div>
            <div>
              <p className="font-mono-num text-2xl font-semibold text-white">₹10</p>
              <p className="text-xs text-slate-300 mt-1">Daily Present Incentive</p>
            </div>
            <div>
              <p className="font-mono-num text-2xl font-semibold text-white">Nov–Oct</p>
              <p className="text-xs text-slate-300 mt-1">Annual Statement Cycle</p>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-400">
          Authorized hotel administrators only. All attendance and incentive entries are
          recorded directly to PostgreSQL.
        </p>
      </div>

      {/* Right Authentication Form */}
      <div className="lg:col-span-7 xl:col-span-6 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex items-center gap-3 mb-6 lg:hidden">
            <img
              src={hotelLogo}
              alt={`${hotelName} emblem`}
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-lg object-cover border border-slate-200 bg-[#0B192C]"
            />
            <div>
              <p className="font-display text-base font-bold text-[#0B192C]">
                HOTEL THAVASI ATTENDANCE SYSTEM
              </p>
              <p className="text-xs text-slate-500">Administrator Portal</p>
            </div>
          </div>

          <div className="mb-6">
            <h2 className="font-display text-2xl font-bold text-[#0B192C]">
              {mode === 'setup' && 'Create Administrator Account'}
              {mode === 'login' && 'Administrator Sign In'}
              {mode === 'forgot' && 'Forgot Password'}
              {mode === 'reset' && 'Reset Administrator Password'}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              {mode === 'setup' &&
                'Set up the initial Hotel Thavasi administrator credentials to secure your dashboard.'}
              {mode === 'login' &&
                'Sign in with your administrator email or authorized Google account.'}
              {mode === 'forgot' &&
                'Request a time-limited reset code to recover your administrator password.'}
              {mode === 'reset' &&
                'Enter your email, reset code, and a new password to restore access.'}
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          {notice && (
            <div
              role="status"
              className="mb-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
            >
              {notice}
            </div>
          )}

          {checkingBootstrap ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Checking administrator access...
            </div>
          ) : (
            <>
              {mode === 'setup' && (
                <form onSubmit={handleFirstAdminSetup} className="space-y-4">
                  <div>
                    <label
                      htmlFor="setup-name"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Administrator Name
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="setup-name"
                        type="text"
                        required
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Thavasi Managing Director"
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="setup-email"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Administrator Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="setup-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="admin@hotelthavasi.com"
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="setup-password"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Password (min. 8 characters)
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="setup-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Create a strong password"
                        className="w-full pl-10 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="setup-confirm"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Confirm Password
                    </label>
                    <div className="relative">
                      <ShieldCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="setup-confirm"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter password"
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded border-slate-300 text-[#0B192C] focus:ring-[#0B192C]"
                    />
                    Remember login session
                  </label>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 bg-[#0B192C] text-white text-sm font-semibold rounded-lg hover:bg-[#13294B] transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Creating Administrator...' : 'Create Admin & Open Dashboard'}
                  </button>
                </form>
              )}

              {mode === 'login' && (
                <form onSubmit={handleEmailLogin} className="space-y-4">
                  <div>
                    <label
                      htmlFor="login-email"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="login-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="admin@hotelthavasi.com"
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label
                        htmlFor="login-password"
                        className="block text-sm font-medium text-slate-700"
                      >
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setNotice(null);
                          setMode('forgot');
                        }}
                        className="text-xs font-medium text-[#13294B] hover:underline cursor-pointer"
                      >
                        Forgot Password?
                      </button>
                    </div>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full pl-10 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded border-slate-300 text-[#0B192C] focus:ring-[#0B192C]"
                    />
                    Remember login session
                  </label>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 bg-[#0B192C] text-white text-sm font-semibold rounded-lg hover:bg-[#13294B] transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Signing In...' : 'Sign In'}
                  </button>
                </form>
              )}

              {mode === 'forgot' && (
                <form onSubmit={handleForgotPassword} className="space-y-4">
                  <div>
                    <label
                      htmlFor="forgot-email"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Registered Administrator Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="forgot-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="admin@hotelthavasi.com"
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 bg-[#0B192C] text-white text-sm font-semibold rounded-lg hover:bg-[#13294B] transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Generating Reset Code...' : 'Request Password Reset'}
                  </button>

                  <div className="flex items-center justify-between pt-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setMode('login');
                      }}
                      className="text-slate-600 hover:text-[#0B192C] font-medium cursor-pointer"
                    >
                      Back to Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setMode('reset');
                      }}
                      className="text-[#13294B] hover:underline font-medium cursor-pointer"
                    >
                      Already have a reset code?
                    </button>
                  </div>
                </form>
              )}

              {mode === 'reset' && (
                <form onSubmit={handleResetPassword} className="space-y-4">
                  <div>
                    <label
                      htmlFor="reset-email"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Email Address
                    </label>
                    <input
                      id="reset-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="reset-code"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Reset Code
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="reset-code"
                        type="text"
                        required
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value)}
                        placeholder="Enter 8-character reset code"
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      htmlFor="reset-new-password"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      New Password
                    </label>
                    <input
                      id="reset-new-password"
                      type="password"
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Minimum 8 characters"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="reset-confirm-password"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Confirm New Password
                    </label>
                    <input
                      id="reset-confirm-password"
                      type="password"
                      required
                      minLength={8}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 bg-[#0B192C] text-white text-sm font-semibold rounded-lg hover:bg-[#13294B] transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Updating Password...' : 'Reset Password'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setMode('login');
                    }}
                    className="w-full text-center text-xs font-medium text-slate-600 hover:text-[#0B192C] pt-1 cursor-pointer"
                  >
                    Return to Sign In
                  </button>
                </form>
              )}

              {(mode === 'login' || mode === 'setup') && (
                <>
                  <div className="relative my-6">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-slate-200" />
                    </div>
                    <div className="relative flex justify-center text-xs">
                      <span className="bg-white px-3 text-slate-500">or continue with</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={googleSubmitting}
                    className="w-full flex items-center justify-center gap-3 py-2.5 px-4 bg-white border border-slate-300 rounded-lg text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
                      />
                      <path
                        fill="#34A853"
                        d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                      />
                    </svg>
                    {googleSubmitting ? 'Connecting to Google...' : 'Sign in with Google'}
                  </button>

                  {!hasAdminAccount && mode === 'login' && (
                    <p className="mt-4 text-center text-xs text-slate-600">
                      First time setting up?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setMode('setup');
                        }}
                        className="font-semibold text-[#0B192C] hover:underline cursor-pointer"
                      >
                        Create initial admin account
                      </button>
                    </p>
                  )}

                  {!hasAdminAccount && mode === 'setup' && (
                    <p className="mt-4 text-center text-xs text-slate-600">
                      Already configured?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setError(null);
                          setMode('login');
                        }}
                        className="font-semibold text-[#0B192C] hover:underline cursor-pointer"
                      >
                        Sign in instead
                      </button>
                    </p>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
