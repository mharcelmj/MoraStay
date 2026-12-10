import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, Mail, Moon, Sun } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';

export function LoginPage() {
  const { user, signIn } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      navigate('/dashboard', { replace: true });
    }
  }, [user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }
    setSubmitting(true);
    try {
      await signIn(email, password);
      showToast('Welcome back to MoraStay!');
      navigate('/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 bg-[#FAF6F6] lg:grid-cols-12">
      {/* Left Crimson Brand Panel */}
      <div className="relative flex flex-col justify-between overflow-hidden bg-gradient-to-br from-[#8B111C] via-[#660C15] to-[#2F050A] p-8 text-white lg:col-span-5 lg:p-12">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-rose-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-red-600/20 blur-3xl" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#F5F4F0] ring-1 ring-white/25 shadow-sm">
            <img
              src="/morastay-logo.jpg"
              alt="MoraStay logo"
              className="h-full w-full scale-[1.35] object-cover"
            />
          </div>
          <div>
            <p className="font-display text-xl font-extrabold tracking-tight">MoraStay</p>
            <p className="text-xs font-medium tracking-wider text-rose-200 uppercase">
              Boarding House Management System
            </p>
          </div>
        </div>

        <div className="relative z-10 my-10 space-y-5">
          <h1 className="font-display text-3xl font-extrabold leading-tight sm:text-4xl">
            Manage rooms, utilities, leases, and billing in one crimson-clear hub.
          </h1>
          <p className="max-w-md text-sm leading-relaxed text-rose-100/85">
            Built to replace paper logbooks and scattered spreadsheets with live occupancy
            tracking, flexible room utility packages, automated monthly billing, and tenant
            maintenance requests.
          </p>
        </div>

        <p className="relative z-10 text-xs text-rose-200/70">
          MoraStay • Boarding House Operations Portal
        </p>
      </div>

      {/* Right Login Form Panel */}
      <div className="relative flex items-center justify-center p-6 sm:p-10 lg:col-span-7">
        <button
          type="button"
          onClick={toggleTheme}
          className="absolute right-5 top-5 flex h-9 w-9 items-center justify-center rounded-xl border border-[#ECD6D6] bg-white text-[#6B151D] shadow-xs transition hover:bg-crimson-50"
          title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          {isDark ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4" />}
        </button>

        <div className="w-full max-w-md space-y-6">
          <div>
            <h2 className="font-display text-2xl font-extrabold text-[#1F1212]">
              Sign in to your account
            </h2>
            <p className="mt-1 text-sm text-[#6B4B4B]">
              Access your landlord dashboard or tenant portal.
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-crimson-300 bg-crimson-50 px-4 py-3 text-sm font-medium text-crimson-800">
              {error}
            </div>
          )}

          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-[#EED9D9] bg-white p-6 shadow-sm"
          >
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-xs font-semibold tracking-wide text-[#5C3D3D] uppercase"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9B7373]" />
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] py-2.5 pl-10 pr-3.5 text-sm text-[#1F1212] outline-none transition focus:border-crimson-600 focus:bg-white focus:ring-2 focus:ring-crimson-500/20"
                  required
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-xs font-semibold tracking-wide text-[#5C3D3D] uppercase"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9B7373]" />
                <input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] py-2.5 pl-10 pr-3.5 text-sm text-[#1F1212] outline-none transition focus:border-crimson-600 focus:bg-white focus:ring-2 focus:ring-crimson-500/20"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-crimson-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-crimson-900/20 transition hover:bg-crimson-700 disabled:opacity-50"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          <p className="text-center text-sm text-[#6B4B4B]">
            New boarding house tenant?{' '}
            <Link
              to="/register"
              className="font-semibold text-crimson-700 underline-offset-2 hover:underline"
            >
              Create a Tenant Account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
