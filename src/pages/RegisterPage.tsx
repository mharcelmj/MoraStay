import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, Mail, Moon, Phone, Sun, User, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';

export function RegisterPage() {
  const { signUp } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await signUp({ fullName, email, phone, password });
      if (result.requiresEmailConfirmation) {
        showToast(
          'Account created! Please check your email to confirm your address before signing in.',
          'info'
        );
        navigate('/login');
      } else {
        showToast('Account registered! Welcome to MoraStay.');
        navigate('/dashboard');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-gradient-to-br from-[#FFF5F5] via-[#FAF6F6] to-[#FCE8E8] p-4 sm:p-8">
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
        <div className="text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl bg-[#F5F4F0] shadow-md shadow-crimson-900/15 ring-1 ring-[#ECD6D6]">
            <img
              src="/morastay-logo.jpg"
              alt="MoraStay logo"
              className="h-full w-full scale-[1.3] object-cover"
            />
          </div>
          <h1 className="mt-4 font-display text-2xl font-extrabold text-[#1F1212]">
            Create Tenant Account
          </h1>
          <p className="mt-1 text-sm text-[#6B4B4B]">
            Register to browse available rooms, request leases, and track invoices.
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
            <label className="mb-1.5 block text-xs font-semibold tracking-wide text-[#5C3D3D] uppercase">
              Full Name
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9B7373]" />
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="e.g., Juan Dela Cruz"
                className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] py-2.5 pl-10 pr-3.5 text-sm outline-none transition focus:border-crimson-600 focus:bg-white focus:ring-2 focus:ring-crimson-500/20"
                required
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold tracking-wide text-[#5C3D3D] uppercase">
              Email Address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9B7373]" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="juan@example.com"
                className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] py-2.5 pl-10 pr-3.5 text-sm outline-none transition focus:border-crimson-600 focus:bg-white focus:ring-2 focus:ring-crimson-500/20"
                required
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold tracking-wide text-[#5C3D3D] uppercase">
              Phone Number
            </label>
            <div className="relative">
              <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9B7373]" />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+63 917 000 0000"
                className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] py-2.5 pl-10 pr-3.5 text-sm outline-none transition focus:border-crimson-600 focus:bg-white focus:ring-2 focus:ring-crimson-500/20"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold tracking-wide text-[#5C3D3D] uppercase">
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9B7373]" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min. 6 chars"
                  className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] py-2.5 pl-10 pr-3 text-sm outline-none transition focus:border-crimson-600 focus:bg-white focus:ring-2 focus:ring-crimson-500/20"
                  required
                />
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold tracking-wide text-[#5C3D3D] uppercase">
                Confirm
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9B7373]" />
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat"
                  className="w-full rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] py-2.5 pl-10 pr-3 text-sm outline-none transition focus:border-crimson-600 focus:bg-white focus:ring-2 focus:ring-crimson-500/20"
                  required
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-crimson-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-crimson-700 disabled:opacity-50"
          >
            <UserPlus className="h-4 w-4" />
            {submitting ? 'Creating Account...' : 'Create Tenant Account'}
          </button>
        </form>

        <p className="text-center text-sm text-[#6B4B4B]">
          Already registered?{' '}
          <Link
            to="/login"
            className="font-semibold text-crimson-700 underline-offset-2 hover:underline"
          >
            Sign in here
          </Link>
        </p>
      </div>
    </div>
  );
}
