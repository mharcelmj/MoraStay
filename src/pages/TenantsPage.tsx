import { useCallback, useEffect, useState } from 'react';
import { Briefcase, HeartPulse, Mail, Phone, Search, UserMinus, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLiveSync } from '../hooks/useLiveSync';
import {
  addGroupChatMember,
  fetchGroupChatMembers,
  fetchLeases,
  fetchProfiles,
  removeGroupChatMember,
} from '../lib/api';
import { formatDate } from '../lib/format';
import { StatusBadge } from '../components/StatusBadge';
import { UserAvatar } from '../components/UserAvatar';
import type { Lease, Profile } from '../types/database';

export function TenantsPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [leases, setLeases] = useState<Lease[]>([]);
  const [groupMemberIds, setGroupMemberIds] = useState<Set<string>>(new Set());
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const loadData = useCallback(
    async (silent = false) => {
      if (!user) return;
      if (!silent) setLoading(true);
      try {
        const [profileRows, leaseRows, memberRows] = await Promise.all([
          fetchProfiles(search),
          fetchLeases(user),
          fetchGroupChatMembers(),
        ]);
        setProfiles(profileRows);
        setLeases(leaseRows);
        setGroupMemberIds(new Set(memberRows.map((m) => m.user_id)));
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Failed to load directory.', 'error');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [user, search, showToast]
  );

  useEffect(() => {
    loadData();
  }, [loadData]);

  useLiveSync({
    enabled: Boolean(user),
    tables: ['profiles', 'leases', 'group_chat_members'],
    onSync: () => loadData(true),
  });

  const handleToggleGroupChat = async (profile: Profile) => {
    if (!user) return;
    const isMember = groupMemberIds.has(profile.id);
    setUpdatingId(profile.id);
    try {
      if (isMember) {
        await removeGroupChatMember(profile.id);
        setGroupMemberIds((prev) => {
          const next = new Set(prev);
          next.delete(profile.id);
          return next;
        });
        showToast(`${profile.full_name} removed from Group Chat.`, 'info');
      } else {
        await addGroupChatMember(profile.id, user.id);
        setGroupMemberIds((prev) => new Set(prev).add(profile.id));
        showToast(`${profile.full_name} added to Group Chat!`);
      }
      window.dispatchEvent(new CustomEvent('crimsonstay:messages-updated'));
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Could not update Group Chat membership.',
        'error'
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const filtered =
    roleFilter === 'all' ? profiles : profiles.filter((p) => p.role === roleFilter);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-[#1F1212]">
          Tenants & Accounts Directory
        </h1>
        <p className="mt-0.5 text-sm text-[#6B4B4B]">
          Admin-only view of registered boarding house accounts and their active room leases.
        </p>
      </div>

      {/* Search & Filter */}
      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-[#EFE0E0] bg-white p-4 sm:grid-cols-12">
        <div className="relative sm:col-span-8">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9B7373]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by full name, email, or phone..."
            className="w-full rounded-xl border border-[#E7D2D2] bg-[#FCF9F9] py-2 pl-10 pr-3 text-sm outline-none focus:border-crimson-600 focus:bg-white"
          />
        </div>
        <div className="sm:col-span-4">
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            aria-label="Filter directory by role"
            className="w-full rounded-xl border border-[#E7D2D2] bg-[#FCF9F9] px-3 py-2 text-sm text-[#2E1A1A] outline-none focus:border-crimson-600 focus:bg-white"
          >
            <option value="all">All Roles</option>
            <option value="tenant">Tenants</option>
            <option value="admin">Admins</option>
          </select>
        </div>
      </div>

      {/* Directory Cards */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-32 animate-pulse rounded-2xl bg-white" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((profile) => {
            const activeLease = leases.find(
              (l) => l.tenant_id === profile.id && l.status === 'active'
            );
            return (
              <div
                key={profile.id}
                className="flex flex-col justify-between rounded-2xl border border-[#EFE0E0] bg-white p-5 shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <UserAvatar
                      name={profile.full_name}
                      avatarUrl={profile.avatar_url}
                      role={profile.role}
                      size="lg"
                    />
                    <div>
                      <h3 className="font-display text-base font-bold text-[#1F1212]">
                        {profile.full_name}
                      </h3>
                      <p className="text-xs text-[#856262]">
                        Joined {formatDate(profile.created_at)}
                      </p>
                    </div>
                  </div>
                  <StatusBadge value={profile.role} />
                </div>

                <div className="mt-4 space-y-1.5 text-xs text-[#5C3D3D]">
                  <p className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 shrink-0 text-crimson-600" />
                    {profile.email}
                  </p>
                  <p className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 shrink-0 text-crimson-600" />
                    {profile.phone || 'No phone number listed'}
                  </p>
                  {profile.occupation_or_school && (
                    <p className="flex items-center gap-2">
                      <Briefcase className="h-3.5 w-3.5 shrink-0 text-crimson-600" />
                      {profile.occupation_or_school}
                    </p>
                  )}
                  {profile.emergency_contact_name && (
                    <p className="flex items-center gap-2">
                      <HeartPulse className="h-3.5 w-3.5 shrink-0 text-crimson-600" />
                      Emergency: {profile.emergency_contact_name}
                      {profile.emergency_contact_relation
                        ? ` (${profile.emergency_contact_relation})`
                        : ''}
                      {profile.emergency_contact_phone
                        ? ` • ${profile.emergency_contact_phone}`
                        : ''}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#F4E6E6] pt-3 text-xs">
                  {profile.role === 'admin' ? (
                    <span className="font-semibold text-crimson-700">
                      System Administrator • Full Property Management Access
                    </span>
                  ) : (
                    <>
                      {activeLease ? (
                        <span className="font-semibold text-emerald-700">
                          Active Lease: Room {activeLease.room_number} (until{' '}
                          {formatDate(activeLease.end_date)})
                        </span>
                      ) : (
                        <span className="text-[#856262]">No active room lease</span>
                      )}

                      {groupMemberIds.has(profile.id) ? (
                        <button
                          type="button"
                          disabled={updatingId === profile.id}
                          onClick={() => handleToggleGroupChat(profile)}
                          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E8D2D2] bg-white px-2.5 py-1.5 text-xs font-bold text-crimson-700 transition hover:bg-crimson-600 hover:text-white disabled:opacity-50"
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                          Remove from Group Chat
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={updatingId === profile.id}
                          onClick={() => handleToggleGroupChat(profile)}
                          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-crimson-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-crimson-700 disabled:opacity-50"
                        >
                          <UserPlus className="h-3.5 w-3.5" />
                          Add to Group Chat
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
