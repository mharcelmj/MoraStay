import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Award,
  Bell,
  BookOpenCheck,
  Calculator,
  ClipboardCheck,
  FileSignature,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  MessageSquare,
  Moon,
  ReceiptText,
  ShieldCheck,
  Sun,
  UserCheck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { fetchUnreadMessageCount } from '../lib/api';
import { fetchSmartAlerts } from '../lib/alertsEngine';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { StatusBadge } from './StatusBadge';
import { UserAvatar } from './UserAvatar';
import { AiAssistantDrawer } from './AiAssistantDrawer';

interface NavGroup {
  heading: string;
  items: Array<{
    to: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    matchPaths?: string[];
    badge?: number;
    show: boolean;
  }>;
}

export function AppLayout({ children }: { children?: React.ReactNode }) {
  const { user, signOut } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [alertCount, setAlertCount] = useState(0);

  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    if (!user) return;
    let active = true;
    const refreshBadges = () => {
      fetchUnreadMessageCount(user.id).then((count) => {
        if (active) setUnreadCount(count);
      });
      fetchSmartAlerts(user).then((rows) => {
        if (active) setAlertCount(rows.length);
      });
    };
    refreshBadges();
    window.addEventListener('crimsonstay:messages-updated', refreshBadges);
    window.addEventListener('crimsonstay:alerts-updated', refreshBadges);
    window.addEventListener('focus', refreshBadges);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchUnreadMessageCount(user.id).then((count) => {
          if (active) setUnreadCount(count);
        });
      }
    }, 10000);

    const channel =
      isSupabaseConfigured && supabase
        ? supabase
            .channel(`morastay-unread-badge-${user.id}-${Date.now()}`)
            .on(
              'postgres_changes',
              { event: '*', schema: 'public', table: 'messages' },
              () => {
                fetchUnreadMessageCount(user.id).then((count) => {
                  if (active) setUnreadCount(count);
                });
              }
            )
            .on(
              'postgres_changes',
              { event: '*', schema: 'public', table: 'group_chat_members' },
              () => {
                fetchUnreadMessageCount(user.id).then((count) => {
                  if (active) setUnreadCount(count);
                });
              }
            )
            .subscribe()
        : null;

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('crimsonstay:messages-updated', refreshBadges);
      window.removeEventListener('crimsonstay:alerts-updated', refreshBadges);
      window.removeEventListener('focus', refreshBadges);
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
    };
  }, [user, location.pathname]);

  const navGroups: NavGroup[] = [
    {
      heading: 'Overview',
      items: [
        {
          to: '/dashboard',
          label: 'Dashboard',
          icon: LayoutDashboard,
          matchPaths: isAdmin
            ? undefined
            : ['/dashboard', '/inspections', '/house-rules', '/safety-trust', '/emergency'],
          show: true,
        },
        {
          to: '/messages',
          label: 'Messages',
          icon: MessageSquare,
          badge: unreadCount,
          show: true,
        },
      ],
    },
    {
      heading: 'Property & Billing',
      items: [
        {
          to: '/room-map',
          label: 'Floor Map',
          icon: Map,
          matchPaths: ['/room-map', '/rooms'],
          show: true,
        },
        { to: '/leases', label: 'Leases', icon: FileSignature, show: true },
        { to: '/invoices', label: 'Billing', icon: ReceiptText, show: true },
        { to: '/maintenance', label: 'Maintenance', icon: Wrench, show: true },
      ],
    },
    {
      heading: 'Residence & Safety',
      items: [
        { to: '/inspections', label: 'Inspections', icon: ClipboardCheck, show: isAdmin },
        { to: '/house-rules', label: 'House Rules', icon: BookOpenCheck, show: isAdmin },
        {
          to: '/safety-trust',
          label: 'Safety & Emergency',
          icon: Award,
          matchPaths: ['/safety-trust', '/emergency'],
          show: isAdmin,
        },
      ],
    },
    {
      heading: 'Planning & Directory',
      items: [
        {
          to: '/budget-calculator',
          label: 'Budget & Splitter',
          icon: Calculator,
          matchPaths: ['/budget-calculator', '/utility-splitter'],
          show: true,
        },
        { to: '/owner', label: 'Owner Profile', icon: UserCheck, show: !isAdmin },
        { to: '/tenants', label: 'Tenants', icon: Users, show: isAdmin },
      ],
    },
  ];

  const handleLogout = async () => {
    await signOut();
    showToast('You have been signed out.', 'info');
    navigate('/login');
  };

  const SidebarContent = isAdmin ? (
    <div className="flex h-full flex-col bg-gradient-to-b from-[#6B0F1A] via-[#530A13] to-[#34060B] text-white">
      {/* Brand Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#F5F4F0] ring-1 ring-white/25 shadow-xs">
            <img
              src="/morastay-logo.jpg"
              alt="MoraStay logo"
              className="h-full w-full scale-[1.35] object-cover"
            />
          </div>
          <div className="min-w-0">
            <p className="font-display text-lg font-extrabold leading-tight tracking-tight text-white">
              MoraStay
            </p>
            <p className="text-[10px] font-medium tracking-wider text-rose-200/80 uppercase">
              Admin Operations
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-rose-200 hover:bg-white/10 lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Grouped Navigation Links */}
      <nav
        className="flex-1 space-y-3 overflow-y-auto px-3.5 py-3"
        aria-label="Main navigation"
      >
        {navGroups.map((group) => {
          const visibleItems = group.items.filter((i) => i.show);
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.heading}>
              <p className="mb-1.5 px-3 text-[10px] font-bold tracking-wider text-rose-200/65 uppercase">
                {group.heading}
              </p>
              <div className="space-y-0.5">
                {visibleItems.map(({ to, label, icon: Icon, badge, matchPaths }) => {
                  const isCustomActive = matchPaths
                    ? matchPaths.includes(location.pathname)
                    : location.pathname === to;
                  return (
                    <NavLink
                      key={to}
                      to={to}
                      data-hero-cta={isCustomActive ? 'light' : undefined}
                      onClick={() => setMobileOpen(false)}
                      className={`group flex items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-all ${
                        isCustomActive
                          ? 'bg-white text-[#7F1D1D] font-semibold shadow-sm shadow-black/20'
                          : 'text-rose-100/90 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{label}</span>
                      </span>
                      {badge && badge > 0 ? (
                        <span className="inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full bg-crimson-500 px-1 text-[10px] font-bold text-white ring-1 ring-white/25">
                          {badge}
                        </span>
                      ) : null}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* User Card & Sign Out */}
      <div className="border-t border-white/10 p-3.5">
        <div className="rounded-xl bg-white/10 p-3 ring-1 ring-white/10">
          <NavLink
            to="/profile"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2.5 rounded-lg transition hover:opacity-90"
          >
            <UserAvatar
              name={user?.full_name ?? 'User'}
              avatarUrl={user?.avatar_url}
              role={user?.role}
              size="sm"
              className="bg-white/20 text-white"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1.5">
                <p className="truncate text-[13px] font-semibold text-white" title={user?.full_name}>
                  {user?.full_name}
                </p>
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-rose-500/30 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-rose-100 uppercase">
                  <ShieldCheck className="h-2.5 w-2.5" />
                  {user?.role}
                </span>
              </div>
              <p className="truncate text-[11px] text-rose-200/85" title={user?.email}>
                {user?.email}
              </p>
            </div>
          </NavLink>
          <button
            type="button"
            onClick={handleLogout}
            className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 text-xs font-semibold text-white transition hover:bg-crimson-500"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  ) : (
    /* Tenant Resident Portal Sidebar — Distinct Warm Blush-Rose & Ruby-Scarlet Red UI */
    <div className="tenant-sidebar flex h-full flex-col">
      {/* Vibrant Ruby Top Accent Bar */}
      <div className="h-1.5 w-full bg-gradient-to-r from-[#E11D48] via-[#F43F5E] to-[#FB7185]" />

      {/* Brand Header */}
      <div className="tenant-sidebar-divider flex items-center justify-between border-b px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#F5F4F0] ring-2 ring-[#F43F5E]/30 shadow-xs">
            <img
              src="/morastay-logo.jpg"
              alt="MoraStay logo"
              className="h-full w-full scale-[1.35] object-cover"
            />
          </div>
          <div className="min-w-0">
            <p className="font-display text-lg font-extrabold leading-tight tracking-tight text-[#881337] dark:text-[#fde8ec]">
              MoraStay
            </p>
            <p className="text-[10px] font-bold tracking-wider text-[#E11D48] dark:text-[#fb7185] uppercase">
              Resident Portal
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="tenant-nav-link rounded-lg p-1.5 lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Streamlined Tenant Navigation (Residence & Safety lives inside Dashboard) */}
      <nav
        className="flex-1 space-y-4 overflow-y-auto px-3.5 py-4"
        aria-label="Main navigation"
      >
        {navGroups.map((group) => {
          const visibleItems = group.items.filter((i) => i.show);
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.heading}>
              <p className="tenant-sidebar-heading mb-1.5 px-3 text-[10px] font-extrabold tracking-wider uppercase">
                {group.heading}
              </p>
              <div className="space-y-1">
                {visibleItems.map(({ to, label, icon: Icon, badge, matchPaths }) => {
                  const isCustomActive = matchPaths
                    ? matchPaths.includes(location.pathname)
                    : location.pathname === to;
                  return (
                    <NavLink
                      key={to}
                      to={to}
                      onClick={() => setMobileOpen(false)}
                      className={`group flex items-center justify-between gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                        isCustomActive
                          ? 'tenant-nav-active font-semibold'
                          : 'tenant-nav-link'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{label}</span>
                      </span>
                      {badge && badge > 0 ? (
                        <span
                          className={`inline-flex h-4 min-w-4 shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-bold ${
                            isCustomActive
                              ? 'bg-white/25 text-white'
                              : 'bg-[#E11D48] text-white'
                          }`}
                        >
                          {badge}
                        </span>
                      ) : null}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Tenant User Card & Sign Out */}
      <div className="tenant-sidebar-divider border-t p-3.5">
        <div className="tenant-user-card rounded-2xl p-3 shadow-xs">
          <NavLink
            to="/profile"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2.5 rounded-lg transition hover:opacity-90"
          >
            <UserAvatar
              name={user?.full_name ?? 'User'}
              avatarUrl={user?.avatar_url}
              role={user?.role}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-1.5">
                <p
                  className="truncate text-[13px] font-bold text-[#1F1212]"
                  title={user?.full_name}
                >
                  {user?.full_name}
                </p>
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-rose-50 px-1.5 py-0.5 text-[9px] font-extrabold tracking-wide text-rose-800 uppercase ring-1 ring-rose-200">
                  <ShieldCheck className="h-2.5 w-2.5" />
                  Resident
                </span>
              </div>
              <p className="truncate text-[11px] text-[#7C5A5A]" title={user?.email}>
                {user?.email}
              </p>
            </div>
          </NavLink>
          <button
            type="button"
            onClick={handleLogout}
            className="tenant-signout-btn mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className={`flex min-h-screen w-full ${isAdmin ? 'bg-[#FAF6F6]' : 'bg-[#FFF8F8]'}`}>
      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-72 shrink-0 lg:block">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex bg-black/50 backdrop-blur-[1px] lg:hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileOpen(false);
          }}
        >
          <div className="w-72 max-w-[85vw]">{SidebarContent}</div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-72">
        {/* Top Mobile / Context Header */}
        <header
          className={`sticky top-0 z-20 flex items-center justify-between border-b bg-white/95 px-4 py-3 backdrop-blur sm:px-6 lg:px-7 ${
            isAdmin ? 'border-[#EFE0E0]' : 'border-rose-200/80'
          }`}
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-xl border border-[#ECD6D6] bg-white p-2 text-[#6B151D] hover:bg-crimson-50 lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 lg:hidden">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#F5F4F0] ring-1 ring-[#ECD6D6]">
                <img
                  src="/morastay-logo.jpg"
                  alt="MoraStay logo"
                  className="h-full w-full scale-[1.35] object-cover"
                />
              </div>
              <span className="font-display text-base font-extrabold text-[#3B090E]">
                MoraStay
              </span>
            </div>
            {isAdmin ? (
              <div className="hidden items-center gap-2 text-[13px] font-medium text-[#755353] lg:flex">
                <span className="h-2 w-2 rounded-full bg-crimson-600" />
                <span>Boarding House Operations Portal</span>
                <span className="text-[#D4B4B4]">•</span>
                <span>Live Property Management</span>
              </div>
            ) : (
              <div className="hidden items-center gap-2.5 text-[13px] font-medium text-[#755353] lg:flex">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-[#E11D48] to-[#BE123C] px-2.5 py-0.5 text-[11px] font-bold text-white shadow-xs">
                  Resident Home Portal
                </span>
                <span className="text-[#D4B4B4]">•</span>
                <span>MoraStay Living &amp; Safety Hub</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#ECD6D6] bg-white text-[#6B151D] transition hover:bg-crimson-50"
              title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {isDark ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4" />}
            </button>

            <NavLink
              to="/alerts"
              className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-[#ECD6D6] bg-white text-[#6B151D] transition hover:bg-crimson-50"
              title="Smart Alerts & Reminders"
              aria-label="Smart Alerts & Reminders"
            >
              <Bell className="h-4 w-4" />
              {alertCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-crimson-600 px-1 text-[10px] font-bold text-white">
                  {alertCount}
                </span>
              )}
            </NavLink>

            <NavLink
              to="/profile"
              className="flex items-center gap-2.5 rounded-xl px-2 py-1 transition hover:bg-crimson-50"
              title="Edit Profile"
            >
              <UserAvatar
                name={user?.full_name ?? 'User'}
                avatarUrl={user?.avatar_url}
                role={user?.role}
                size="xs"
              />
              <StatusBadge value={user?.role ?? 'tenant'} />
              <span className="hidden text-sm font-medium text-[#3D2222] sm:inline">
                {user?.full_name}
              </span>
            </NavLink>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-5 sm:px-6 lg:px-7">
          {children ?? <Outlet />}
        </main>
      </div>
      <AiAssistantDrawer />
    </div>
  );
}
