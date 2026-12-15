import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react';
import {
  firebaseLogOut,
  loginWithEmailPassword,
  mapFirebaseAuthError,
  registerWithEmailPassword,
  requestPasswordReset,
  resendVerificationEmail,
  signInWithGooglePopup,
} from '../lib/firebase';
import { validateRegistrationInput } from '../utils/attendanceLogic';

interface LoginPageProps {
  initialMode?: 'login' | 'register' | 'forgot';
  pendingVerificationEmail?: string | null;
  onRefreshVerification?: () => Promise<void>;
  onModeChange?: (mode: 'login' | 'register' | 'forgot') => void;
}

type AuthViewMode = 'login' | 'register' | 'forgot';

const DEFAULT_HOTEL_NAME = 'HOTEL THAVASI';
const DEFAULT_HOTEL_LOGO =
  '/assets/aistudio/Gemini_Generated_Image_91st0d91st0d91st_9fff1c20.png';

export const LoginPage: React.FC<LoginPageProps> = ({
  initialMode = 'login',
  pendingVerificationEmail = null,
  onRefreshVerification,
  onModeChange,
}) => {
  const [mode, setMode] = useState<AuthViewMode>(initialMode);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [resendingVerification, setResendingVerification] = useState(false);
  const [checkingVerification, setCheckingVerification] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const switchMode = (next: AuthViewMode) => {
    setError(null);
    setNotice(null);
    setMode(next);
    onModeChange?.(next);
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }
    setSubmitting(true);
    try {
      await loginWithEmailPassword(trimmedEmail, password, rememberMe);
      // onAuthStateChanged in App.tsx handles workspace load and dashboard redirect
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const validation = validateRegistrationInput({
      fullName,
      email,
      password,
      confirmPassword,
    });
    if (!validation.valid) {
      setError(validation.error || 'Please check your registration details.');
      return;
    }

    setSubmitting(true);
    try {
      await registerWithEmailPassword({
        fullName: fullName.trim(),
        email: email.trim(),
        password,
      });
      // Sign out immediately after creating account so user verifies email and signs in cleanly
      await firebaseLogOut();
      setPassword('');
      setConfirmPassword('');
      setMode('login');
      onModeChange?.('login');
      setNotice(
        `Account created for ${email.trim()}. A verification email has been sent — verify your email address, then sign in below.`,
      );
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setNotice(null);
    setGoogleSubmitting(true);
    try {
      await signInWithGooglePopup(rememberMe);
      // onAuthStateChanged in App.tsx loads profile + photoURL + redirects to dashboard
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid registered email address.');
      return;
    }
    setSubmitting(true);
    try {
      await requestPasswordReset(trimmedEmail);
      setNotice(
        `Password reset email sent to ${trimmedEmail}. Please check your inbox and spam folder for the reset link.`,
      );
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    setError(null);
    setNotice(null);
    setResendingVerification(true);
    try {
      await resendVerificationEmail();
      setNotice('Verification email sent again. Please check your inbox.');
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setResendingVerification(false);
    }
  };

  const handleCheckVerification = async () => {
    if (!onRefreshVerification) return;
    setError(null);
    setNotice(null);
    setCheckingVerification(true);
    try {
      await onRefreshVerification();
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setCheckingVerification(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] grid grid-cols-1 lg:grid-cols-12">
      {/* Left Architectural Brand Panel */}
      <div className="relative hidden lg:flex lg:col-span-5 xl:col-span-6 bg-[#0B192C] text-white overflow-hidden flex-col justify-between p-12">
        <img
          src="/images/hotel-thavasi-lobby.jpg"
          alt="Hotel Thavasi atrium and hospitality dining hall"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#071222] via-[#0B192C]/80 to-[#0B192C]/60" />

        <div className="relative z-10 flex items-center gap-4">
          <img
            src={DEFAULT_HOTEL_LOGO}
            alt={`${DEFAULT_HOTEL_NAME} logo`}
            referrerPolicy="no-referrer"
            className="w-14 h-14 rounded-xl object-contain bg-[#FAF8F3] p-0.5 border border-white/20 shadow-sm"
          />
          <div>
            <p className="font-display text-lg font-bold tracking-tight text-white">
              {DEFAULT_HOTEL_NAME}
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
              <p className="font-mono-num text-2xl font-semibold text-white">
                Nov–Oct
              </p>
              <p className="text-xs text-slate-300 mt-1">Annual Statement Cycle</p>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-400">
          Secured with Firebase Authentication and Cloud Firestore. Authorized hotel
          staff and managers only.
        </p>
      </div>

      {/* Right Authentication Form */}
      <div className="lg:col-span-7 xl:col-span-6 flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8 shadow-sm">
          {/* Mobile Brand Header */}
          <div className="flex items-center gap-3 mb-6 lg:hidden">
            <img
              src={DEFAULT_HOTEL_LOGO}
              alt={`${DEFAULT_HOTEL_NAME} logo`}
              referrerPolicy="no-referrer"
              className="w-12 h-12 rounded-lg object-contain bg-[#FAF8F3] p-0.5 border border-slate-200 shrink-0"
            />
            <div>
              <p className="font-display text-base font-bold text-[#0B192C]">
                HOTEL THAVASI ATTENDANCE SYSTEM
              </p>
              <p className="text-xs text-slate-500">Staff &amp; Incentive Portal</p>
            </div>
          </div>

          {/* Pending Email Verification Gate */}
          {pendingVerificationEmail ? (
            <div className="space-y-5">
              <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center">
                <Mail className="w-6 h-6" />
              </div>
              <div>
                <h2 className="font-display text-2xl font-bold text-[#0B192C]">
                  Verify Your Email Address
                </h2>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                  To protect Hotel Thavasi attendance and staff records, please click
                  the verification link sent to{' '}
                  <strong className="text-[#0B192C]">
                    {pendingVerificationEmail}
                  </strong>
                  .
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
                >
                  {error}
                </div>
              )}

              {notice && (
                <div
                  role="status"
                  className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
                >
                  {notice}
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleCheckVerification}
                  disabled={checkingVerification}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-[#0B192C] text-white text-sm font-semibold rounded-lg hover:bg-[#13294B] disabled:opacity-60 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {checkingVerification
                      ? 'Checking Verification...'
                      : "I've Verified — Continue to Dashboard"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={resendingVerification}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-white border border-slate-300 text-sm font-medium text-[#0B192C] rounded-lg hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>
                    {resendingVerification
                      ? 'Sending Email...'
                      : 'Resend Verification Email'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => firebaseLogOut()}
                  className="w-full py-2 text-xs font-medium text-slate-600 hover:text-[#0B192C] cursor-pointer"
                >
                  Sign out and use another account
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="mb-6">
                <h2 className="font-display text-2xl font-bold text-[#0B192C]">
                  {mode === 'login' && 'Welcome Back'}
                  {mode === 'register' && 'Create New Account'}
                  {mode === 'forgot' && 'Forgot Password'}
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  {mode === 'login' &&
                    'Sign in to the Hotel Thavasi Attendance & Incentive Management System.'}
                  {mode === 'register' &&
                    'Register your Hotel Thavasi manager account with Firebase Authentication.'}
                  {mode === 'forgot' &&
                    'Enter your registered email address and we will send you a Firebase password reset link.'}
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

              {/* LOGIN FORM */}
              {mode === 'login' && (
                <form onSubmit={handleEmailLogin} className="space-y-4" noValidate>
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
                        placeholder="manager@hotelthavasi.com"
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
                        onClick={() => switchMode('forgot')}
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
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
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
                    <span>Remember Me</span>
                  </label>

                  <button
                    type="submit"
                    disabled={submitting || googleSubmitting}
                    className="w-full py-2.5 px-4 bg-[#0B192C] text-white text-sm font-semibold rounded-lg hover:bg-[#13294B] transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Signing In...' : 'Login'}
                  </button>
                </form>
              )}

              {/* REGISTRATION FORM */}
              {mode === 'register' && (
                <form onSubmit={handleRegister} className="space-y-4" noValidate>
                  <div>
                    <label
                      htmlFor="register-name"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Full Name
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="register-name"
                        type="text"
                        required
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Pradeep Kumar"
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="register-email"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="register-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="manager@hotelthavasi.com"
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="register-password"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Password (min. 8 characters)
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="register-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        className="w-full pl-10 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="register-confirm"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Confirm Password
                    </label>
                    <div className="relative">
                      <ShieldCheck className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="register-confirm"
                        type={showConfirmPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter your password"
                        className="w-full pl-10 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword((prev) => !prev)}
                        aria-label={
                          showConfirmPassword
                            ? 'Hide confirm password'
                            : 'Show confirm password'
                        }
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showConfirmPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting || googleSubmitting}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-[#0B192C] text-white text-sm font-semibold rounded-lg hover:bg-[#13294B] transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{submitting ? 'Creating Account...' : 'Create Account'}</span>
                  </button>
                </form>
              )}

              {/* FORGOT PASSWORD FORM */}
              {mode === 'forgot' && (
                <form onSubmit={handleForgotPassword} className="space-y-4" noValidate>
                  <div>
                    <label
                      htmlFor="forgot-email"
                      className="block text-sm font-medium text-slate-700 mb-1.5"
                    >
                      Registered Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="forgot-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="manager@hotelthavasi.com"
                        className="w-full pl-10 pr-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0B192C]/20 focus:border-[#0B192C]"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 bg-[#0B192C] text-white text-sm font-semibold rounded-lg hover:bg-[#13294B] transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Sending Reset Link...' : 'Send Password Reset Email'}
                  </button>

                  <button
                    type="button"
                    onClick={() => switchMode('login')}
                    className="w-full inline-flex items-center justify-center gap-1.5 pt-2 text-xs font-medium text-slate-600 hover:text-[#0B192C] cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Login</span>
                  </button>
                </form>
              )}

              {/* GOOGLE SIGN-IN & MODE SWITCHER */}
              {(mode === 'login' || mode === 'register') && (
                <>
                  <div className="relative my-6">
                    <div className="absolute inset-0 flex items-center">
                      <div className="w-full border-t border-slate-200" />
                    </div>
                    <div className="relative flex justify-center text-xs">
                      <span className="bg-white px-3 text-slate-500">
                        or continue with
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleSignIn}
                    disabled={googleSubmitting || submitting}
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
                    <span>
                      {googleSubmitting
                        ? 'Connecting to Google...'
                        : 'Sign in with Google'}
                    </span>
                  </button>

                  {mode === 'login' ? (
                    <p className="mt-5 text-center text-xs text-slate-600">
                      New to Hotel Thavasi Attendance?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('register')}
                        className="font-semibold text-[#0B192C] hover:underline cursor-pointer"
                      >
                        Create New Account
                      </button>
                    </p>
                  ) : (
                    <p className="mt-5 text-center text-xs text-slate-600">
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="font-semibold text-[#0B192C] hover:underline cursor-pointer"
                      >
                        Back to Login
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
