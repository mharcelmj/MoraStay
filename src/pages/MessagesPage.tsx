import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  AtSign,
  BarChart3,
  Check,
  CheckCheck,
  DoorOpen,
  Megaphone,
  MessageSquare,
  Phone,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  addGroupChatMember,
  checkIsGroupMember,
  deleteMessage,
  fetchConversationMessages,
  fetchGroupChatMembers,
  fetchGroupChatSummary,
  fetchGroupMessages,
  fetchMessageContacts,
  markGroupChatRead,
  markThreadAsRead,
  removeGroupChatMember,
  sendGroupMessage,
  sendMessage,
} from '../lib/api';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { CommunityPollsModal } from '../components/CommunityPollsModal';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { UserAvatar } from '../components/UserAvatar';
import {
  GROUP_CHAT_ID,
  type DirectMessage,
  type GroupChatMember,
  type MessageContact,
} from '../types/database';

function formatMessageTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface MentionOption {
  id: string;
  label: string;
  subtitle: string;
  avatarUrl: string | null;
  roomNumber: string | null;
  isEveryone?: boolean;
}

export function MessagesPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [contacts, setContacts] = useState<MessageContact[]>([]);
  const [isGroupMember, setIsGroupMember] = useState<boolean>(isAdmin);
  const [groupMembers, setGroupMembers] = useState<GroupChatMember[]>([]);
  const [membersModalOpen, setMembersModalOpen] = useState(false);
  const [pollsModalOpen, setPollsModalOpen] = useState(false);
  const [updatingMembers, setUpdatingMembers] = useState(false);

  const [groupSummary, setGroupSummary] = useState<{
    last_message: string | null;
    last_sender_name: string | null;
    last_message_at: string | null;
    unread_count: number;
    total_count: number;
  }>({
    last_message: null,
    last_sender_name: null,
    last_message_at: null,
    unread_count: 0,
    total_count: 0,
  });

  const [selectedId, setSelectedId] = useState<string | null>(isAdmin ? GROUP_CHAT_ID : null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [loadingContacts, setLoadingContacts] = useState(true);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);

  // Mobile view switcher ('list' | 'chat')
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list');
  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);

  // Admin-only @mention picker state (active ONLY in Group Chat)
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionStartIndex, setMentionStartIndex] = useState<number>(-1);
  const [mentionIndex, setMentionIndex] = useState<number>(0);

  const isGroupSelected = selectedId === GROUP_CHAT_ID && isGroupMember;
  const canMentionTenants = isAdmin && isGroupSelected;

  const notifyUnreadRefresh = () => {
    window.dispatchEvent(new CustomEvent('crimsonstay:messages-updated'));
  };

  const loadSidebar = useCallback(
    async (silent = false) => {
      if (!user) return;
      try {
        const [contactRows, memberCheck, memberList] = await Promise.all([
          fetchMessageContacts(user),
          checkIsGroupMember(user),
          user.role === 'admin' ? fetchGroupChatMembers() : Promise.resolve([]),
        ]);

        setContacts(contactRows);
        setIsGroupMember(memberCheck);
        if (user.role === 'admin') {
          setGroupMembers(memberList);
        }

        if (memberCheck) {
          const grpSummary = await fetchGroupChatSummary(user.id);
          setGroupSummary(grpSummary);
        } else {
          setGroupSummary({
            last_message: null,
            last_sender_name: null,
            last_message_at: null,
            unread_count: 0,
            total_count: 0,
          });
        }

        setSelectedId((prev) => {
          if (prev === GROUP_CHAT_ID && memberCheck) return GROUP_CHAT_ID;
          if (prev && prev !== GROUP_CHAT_ID && contactRows.some((c) => c.profile.id === prev)) {
            return prev;
          }
          if (memberCheck) return GROUP_CHAT_ID;
          return contactRows[0]?.profile.id ?? null;
        });
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Failed to load conversations.', 'error');
        }
      } finally {
        if (!silent) {
          setLoadingContacts(false);
        }
      }
    },
    [user, showToast]
  );

  const loadThread = useCallback(
    async (targetId: string, silent = false) => {
      if (!user) return;
      if (!silent) setLoadingThread(true);
      try {
        if (targetId === GROUP_CHAT_ID) {
          const rows = await fetchGroupMessages();
          setMessages(rows);
          const latestAt = rows[rows.length - 1]?.created_at ?? null;
          markGroupChatRead(user.id, latestAt);
          setGroupSummary((prev) => ({ ...prev, unread_count: 0 }));
          notifyUnreadRefresh();
        } else {
          const rows = await fetchConversationMessages(user.id, targetId);
          const hasUnreadIncoming = rows.some((m) => m.sender_id === targetId && !m.is_read);
          if (hasUnreadIncoming) {
            await markThreadAsRead(user.id, targetId);
            setMessages(
              rows.map((m) =>
                m.sender_id === targetId && !m.is_read ? { ...m, is_read: true } : m
              )
            );
            setContacts((prev) =>
              prev.map((c) => (c.profile.id === targetId ? { ...c, unread_count: 0 } : c))
            );
            notifyUnreadRefresh();
          } else {
            setMessages(rows);
          }
        }
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Failed to load messages.', 'error');
        }
      } finally {
        if (!silent) setLoadingThread(false);
      }
    },
    [user, showToast]
  );

  // Keep latest values in refs so the Realtime channel subscribes once without thrashing
  const selectedIdRef = useRef<string | null>(selectedId);
  const isGroupMemberRef = useRef<boolean>(isGroupMember);
  const loadSidebarRef = useRef(loadSidebar);
  const loadThreadRef = useRef(loadThread);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    isGroupMemberRef.current = isGroupMember;
  }, [isGroupMember]);

  useEffect(() => {
    loadSidebarRef.current = loadSidebar;
  }, [loadSidebar]);

  useEffect(() => {
    loadThreadRef.current = loadThread;
  }, [loadThread]);

  useEffect(() => {
    loadSidebar();
  }, [loadSidebar]);

  useEffect(() => {
    if (selectedId) {
      if (selectedId === GROUP_CHAT_ID && !isGroupMember) return;
      loadThread(selectedId);
    }
  }, [selectedId, isGroupMember, loadThread]);

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, selectedId]);

  // Live Supabase Realtime listener + silent fallback sync for cross-device reliability
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !user) return;

    const syncLive = () => {
      loadSidebarRef.current(true);
      const activeId = selectedIdRef.current;
      if (activeId && (activeId !== GROUP_CHAT_ID || isGroupMemberRef.current)) {
        loadThreadRef.current(activeId, true);
      }
      notifyUnreadRefresh();
    };

    const channel = supabase
      .channel(`morastay-messages-live-${user.id}-${Date.now()}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        () => {
          syncLive();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'group_chat_members' },
        () => {
          loadSidebarRef.current(true);
        }
      )
      .subscribe();

    // Fallback silent poll (every 4s while visible) + focus refresh so messages always appear across devices
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncLive();
      }
    }, 4000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncLive();
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      supabase?.removeChannel(channel);
    };
  }, [user?.id]);

  const selectedContact =
    !isGroupSelected && selectedId
      ? contacts.find((c) => c.profile.id === selectedId) ?? null
      : null;

  const filteredContacts = contacts.filter((c) => {
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      c.profile.full_name.toLowerCase().includes(q) ||
      c.profile.email.toLowerCase().includes(q) ||
      (c.active_room_number ?? '').toLowerCase().includes(q)
    );
  });

  // Admin: tenants not yet added to the group chat
  const memberIds = new Set(groupMembers.map((m) => m.user_id));
  const nonMemberTenants = isAdmin
    ? contacts.filter((c) => c.profile.role === 'tenant' && !memberIds.has(c.profile.id))
    : [];

  const handleSelectThread = (targetId: string) => {
    setSelectedId(targetId);
    setMobileView('chat');
  };

  const handleAddMember = async (tenantId: string, tenantName: string) => {
    if (!user || !isAdmin) return;
    setUpdatingMembers(true);
    try {
      await addGroupChatMember(tenantId, user.id);
      showToast(`${tenantName} added to the Group Chat.`);
      await loadSidebar();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to add tenant.', 'error');
    } finally {
      setUpdatingMembers(false);
    }
  };

  const handleAddAllTenants = async () => {
    if (!user || !isAdmin || nonMemberTenants.length === 0) return;
    setUpdatingMembers(true);
    try {
      await Promise.all(
        nonMemberTenants.map((t) => addGroupChatMember(t.profile.id, user.id))
      );
      showToast(`Added ${nonMemberTenants.length} tenant(s) to the Group Chat.`);
      await loadSidebar();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to add tenants.', 'error');
    } finally {
      setUpdatingMembers(false);
    }
  };

  const handleRemoveMember = async (tenantId: string, tenantName: string) => {
    if (!isAdmin) return;
    setUpdatingMembers(true);
    try {
      await removeGroupChatMember(tenantId);
      showToast(`${tenantName} removed from the Group Chat.`, 'info');
      await loadSidebar();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to remove tenant.', 'error');
    } finally {
      setUpdatingMembers(false);
    }
  };

  // Admin-only Group Chat @mention candidates (tenants in group chat + @everyone)
  const mentionCandidates = useMemo<MentionOption[]>(() => {
    if (!canMentionTenants) return [];
    const tenantOptions: MentionOption[] = groupMembers
      .filter((m) => m.role === 'tenant')
      .map((m) => ({
        id: m.user_id,
        label: m.full_name ?? 'Tenant',
        subtitle: m.room_number ? `Room ${m.room_number}` : (m.email ?? ''),
        avatarUrl: m.avatar_url ?? null,
        roomNumber: m.room_number ?? null,
      }));
    tenantOptions.push({
      id: '__everyone__',
      label: 'everyone',
      subtitle: 'Notify all group chat members',
      avatarUrl: null,
      roomNumber: null,
      isEveryone: true,
    });
    return tenantOptions;
  }, [canMentionTenants, groupMembers]);

  const filteredMentions = useMemo(() => {
    if (mentionQuery === null || !canMentionTenants) return [];
    const q = mentionQuery.trim().toLowerCase();
    if (!q) return mentionCandidates;
    return mentionCandidates.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.subtitle.toLowerCase().includes(q) ||
        (opt.roomNumber ?? '').toLowerCase().includes(q)
    );
  }, [mentionQuery, canMentionTenants, mentionCandidates]);

  // Reset mention picker when leaving Group Chat
  useEffect(() => {
    if (!canMentionTenants) {
      setMentionQuery(null);
      setMentionStartIndex(-1);
      setMentionIndex(0);
    }
  }, [canMentionTenants]);

  // Known names for rendering highlighted @mentions in Admin Group Chat messages
  const knownMentionNames = useMemo(() => {
    const names = new Set<string>(['everyone']);
    if (user?.full_name) names.add(user.full_name);
    for (const m of groupMembers) {
      if (m.full_name) names.add(m.full_name);
    }
    for (const c of contacts) {
      if (c.profile.full_name) names.add(c.profile.full_name);
    }
    for (const msg of messages) {
      if (msg.sender_name) names.add(msg.sender_name);
    }
    return Array.from(names)
      .map((n) => n.trim())
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
  }, [user?.full_name, groupMembers, contacts, messages]);

  const mentionHighlightRegex = useMemo(() => {
    const escaped = knownMentionNames.map(escapeRegExp);
    const pattern =
      escaped.length > 0
        ? `@(?:${escaped.join('|')})(?![A-Za-z0-9_])`
        : `@everyone(?![A-Za-z0-9_])`;
    return new RegExp(`(${pattern})`, 'gi');
  }, [knownMentionNames]);

  const doesMentionCurrentUser = useCallback(
    (body: string): boolean => {
      if (!user) return false;
      const lower = body.toLowerCase();
      if (/@everyone(?![a-z0-9_])/i.test(lower)) return true;
      const myName = user.full_name.trim().toLowerCase();
      if (!myName) return false;
      const re = new RegExp(`@${escapeRegExp(myName)}(?![a-z0-9_])`, 'i');
      return re.test(lower);
    },
    [user]
  );

  const renderMessageBody = useCallback(
    (body: string, isGroupAdminMsg: boolean, isMine: boolean) => {
      if (!isGroupAdminMsg) return body;
      const parts = body.split(mentionHighlightRegex);
      if (parts.length <= 1) return body;

      const myNameLower = user?.full_name.trim().toLowerCase() ?? '';
      return parts.map((part, idx) => {
        if (idx % 2 === 1 && part.startsWith('@')) {
          const targetLower = part.slice(1).trim().toLowerCase();
          const isMe = targetLower === 'everyone' || (myNameLower && targetLower === myNameLower);
          return (
            <span
              key={idx}
              className={`inline-block rounded-md px-1.5 py-0.5 font-bold ${
                isMine
                  ? 'bg-white/20 text-white'
                  : isMe
                    ? 'bg-amber-200/90 text-amber-950 ring-1 ring-amber-400/70'
                    : 'bg-crimson-100 text-crimson-800'
              }`}
            >
              {part}
            </span>
          );
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      });
    },
    [mentionHighlightRegex, user?.full_name]
  );

  const updateMentionFromInput = (value: string, cursorPos: number) => {
    if (!canMentionTenants) {
      setMentionQuery(null);
      setMentionStartIndex(-1);
      return;
    }
    const textBeforeCursor = value.slice(0, cursorPos);
    const match = textBeforeCursor.match(/(?:^|\s)@([^\n@]*)$/);
    if (match) {
      const atOffset = textBeforeCursor.lastIndexOf('@');
      setMentionStartIndex(atOffset);
      setMentionQuery(match[1]);
      setMentionIndex(0);
    } else {
      setMentionQuery(null);
      setMentionStartIndex(-1);
    }
  };

  const handleInsertMention = (option: MentionOption) => {
    const textarea = composerRef.current;
    const cursorPos = textarea?.selectionStart ?? draft.length;
    const startIdx = mentionStartIndex >= 0 ? mentionStartIndex : draft.lastIndexOf('@', cursorPos);
    if (startIdx < 0) return;

    const before = draft.slice(0, startIdx);
    const after = draft.slice(cursorPos);
    const inserted = `@${option.label} `;
    const nextDraft = `${before}${inserted}${after}`;
    const nextCursor = before.length + inserted.length;

    setDraft(nextDraft);
    setMentionQuery(null);
    setMentionStartIndex(-1);
    setMentionIndex(0);

    requestAnimationFrame(() => {
      if (textarea) {
        textarea.focus();
        textarea.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleTriggerMentionButton = () => {
    if (!canMentionTenants) return;
    const textarea = composerRef.current;
    const cursorPos = textarea?.selectionStart ?? draft.length;
    const before = draft.slice(0, cursorPos);
    const after = draft.slice(cursorPos);
    const needsSpace = before.length > 0 && !/\s$/.test(before);
    const prefix = needsSpace ? ' @' : '@';
    const nextDraft = `${before}${prefix}${after}`;
    const nextCursor = before.length + prefix.length;

    setDraft(nextDraft);
    setMentionStartIndex(nextCursor - 1);
    setMentionQuery('');
    setMentionIndex(0);

    requestAnimationFrame(() => {
      if (textarea) {
        textarea.focus();
        textarea.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!user || !draft.trim() || sending || !selectedId) return;

    setMentionQuery(null);
    setMentionStartIndex(-1);
    setSending(true);
    try {
      if (isGroupSelected) {
        await sendGroupMessage({
          sender_id: user.id,
          body: draft,
        });
      } else if (selectedContact) {
        await sendMessage({
          sender_id: user.id,
          recipient_id: selectedContact.profile.id,
          room_id: selectedContact.active_room_id,
          body: draft,
        });
      } else {
        return;
      }
      setDraft('');
      await Promise.all([loadThread(selectedId), loadSidebar()]);
      notifyUnreadRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to send message.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleDeleteMsg = async (msgId: string) => {
    if (!selectedId) return;
    try {
      await deleteMessage(msgId);
      showToast('Message deleted.');
      await Promise.all([loadThread(selectedId), loadSidebar()]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete message.', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div>
        <h1 className="font-display text-2xl font-extrabold text-[#1F1212]">
          Messages & Group Chat
        </h1>
        <p className="mt-0.5 text-sm text-[#6B4B4B]">
          {isAdmin
            ? 'Manage the Boarding House Group Chat members, post updates, or message any tenant privately.'
            : isGroupMember
              ? 'Chat in the Boarding House Group Chat or send a private message directly to the Owner.'
              : 'Send a private message directly to the Owner regarding rent, rooms, or maintenance.'}
        </p>
      </div>

      {/* Responsive Split-Pane Messaging Container */}
      <div className="grid h-[calc(100vh-14.5rem)] min-h-[520px] grid-cols-1 overflow-hidden rounded-2xl border border-[#EFE0E0] bg-white shadow-xs lg:grid-cols-12">
        {/* Left Pane: Group Chat (if member/admin) + Direct Contacts */}
        <aside
          className={`min-h-0 flex-col border-r border-[#F1DFDF] bg-[#FCF9F9] lg:col-span-4 ${
            mobileView === 'chat' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="shrink-0 border-b border-[#EFE0E0] bg-white p-3.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9B7373]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  isAdmin ? 'Search tenant or room...' : 'Search Owner contact...'
                }
                className="w-full rounded-xl border border-[#E7D2D2] bg-[#FCF9F9] py-2 pl-9 pr-3 text-sm outline-none focus:border-crimson-600 focus:bg-white"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {/* Pinned Boarding House Group Chat (Visible ONLY to Admin & Added Tenants) */}
            {isGroupMember && (
              <div className="border-b border-[#EFE0E0] bg-white/60">
                <p className="px-4 pt-3 pb-1 text-[10px] font-extrabold tracking-widest text-[#8B5E5E] uppercase">
                  Community Group Chat
                </p>
                <button
                  type="button"
                  onClick={() => handleSelectThread(GROUP_CHAT_ID)}
                  className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition ${
                    isGroupSelected
                      ? 'border-l-4 border-l-crimson-600 bg-crimson-50/90'
                      : 'hover:bg-white'
                  }`}
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-crimson-600 to-[#6B0F1A] text-white shadow-xs">
                    <Users className="h-5 w-5" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-display text-sm font-extrabold text-[#1F1212]">
                        MoraStay Group Chat
                      </p>
                      {groupSummary.unread_count > 0 && !isGroupSelected && (
                        <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-crimson-600 px-1.5 text-[11px] font-bold text-white">
                          {groupSummary.unread_count}
                        </span>
                      )}
                    </div>

                    <div className="mt-0.5 flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded bg-crimson-100/80 px-1.5 py-0.5 text-[10px] font-bold text-crimson-800">
                        <Megaphone className="h-2.5 w-2.5" />
                        {isAdmin
                          ? `${groupMembers.length + 1} ${groupMembers.length + 1 === 1 ? 'member' : 'members'}`
                          : 'House Community'}
                      </span>
                    </div>

                    <p className="mt-1 truncate text-xs text-[#6B4B4B]">
                      {groupSummary.last_message
                        ? `${groupSummary.last_sender_name?.split(' ')[0] ?? 'Member'}: ${groupSummary.last_message}`
                        : 'House announcements & resident chat'}
                    </p>
                  </div>
                </button>
              </div>
            )}

            {/* Private Direct Messages Section */}
            <div>
              <p className="px-4 pt-3 pb-1 text-[10px] font-extrabold tracking-widest text-[#8B5E5E] uppercase">
                {isAdmin
                  ? `Direct Messages — Tenants (${contacts.length})`
                  : 'Direct Message — Owner'}
              </p>

              <div className="divide-y divide-[#F3E4E4]">
                {loadingContacts ? (
                  <div className="p-6 text-center text-sm text-[#7C5A5A]">
                    Loading conversations...
                  </div>
                ) : filteredContacts.length === 0 ? (
                  <div className="p-6 text-center text-sm text-[#7C5A5A]">
                    {isAdmin ? 'No tenant accounts found.' : 'No owner contact found.'}
                  </div>
                ) : (
                  filteredContacts.map((c) => {
                    const isSelected = !isGroupSelected && c.profile.id === selectedId;
                    return (
                      <button
                        key={c.profile.id}
                        type="button"
                        onClick={() => handleSelectThread(c.profile.id)}
                        className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition ${
                          isSelected
                            ? 'border-l-4 border-l-crimson-600 bg-crimson-50/80'
                            : 'hover:bg-white'
                        }`}
                      >
                        <UserAvatar
                          name={c.profile.full_name}
                          avatarUrl={c.profile.avatar_url}
                          role={c.profile.role}
                          size="md"
                        />

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate font-display text-sm font-bold text-[#1F1212]">
                              {c.profile.full_name}
                            </p>
                            {c.unread_count > 0 && (
                              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-crimson-600 px-1.5 text-[11px] font-bold text-white">
                                {c.unread_count}
                              </span>
                            )}
                          </div>

                          <div className="mt-0.5 flex items-center gap-1.5">
                            {c.active_room_number ? (
                              <span className="inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-crimson-800 ring-1 ring-crimson-200">
                                <DoorOpen className="h-2.5 w-2.5" />
                                Room {c.active_room_number}
                              </span>
                            ) : (
                              <span className="text-[11px] font-medium text-[#856262]">
                                {c.profile.role === 'admin' ? 'Boarding House Owner' : 'Tenant'}
                              </span>
                            )}
                          </div>

                          <p className="mt-1 truncate text-xs text-[#6B4B4B]">
                            {c.last_message ?? 'Start a private conversation'}
                          </p>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </aside>

        {/* Right Pane: Active Chat Thread (Group Chat OR Direct Message) */}
        <section
          className={`min-h-0 flex-col bg-[#FAF6F6] lg:col-span-8 ${
            mobileView === 'list' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {isGroupSelected || selectedContact ? (
            <>
              {/* Conversation Header */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-[#EFE0E0] bg-white px-4 py-3 sm:flex-nowrap sm:px-5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMobileView('list')}
                    className="shrink-0 rounded-lg border border-[#E8D2D2] p-1.5 text-[#5C3D3D] hover:bg-crimson-50 lg:hidden"
                    aria-label="Back to conversations"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>

                  {isGroupSelected ? (
                    <>
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-crimson-600 to-[#6B0F1A] text-white">
                        <Users className="h-4 w-4" />
                      </div>
                      <div className="flex min-w-0 items-center gap-2">
                        <h2 className="truncate font-display text-[15px] font-extrabold text-[#1F1212]">
                          MoraStay Group Chat
                        </h2>
                        <span className="shrink-0 rounded-full bg-crimson-100 px-2 py-0.5 text-[10px] font-bold text-crimson-800 uppercase">
                          Community
                        </span>
                      </div>
                    </>
                  ) : (
                    selectedContact && (
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h2 className="truncate font-display text-base font-bold text-[#1F1212]">
                            {selectedContact.profile.full_name}
                          </h2>
                          <StatusBadge value={selectedContact.profile.role} />
                        </div>
                        <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#6B4B4B]">
                          <span className="truncate">{selectedContact.profile.email}</span>
                          {selectedContact.profile.phone && (
                            <>
                              <span>•</span>
                              <span className="inline-flex shrink-0 items-center gap-1">
                                <Phone className="h-3 w-3 text-crimson-600" />
                                {selectedContact.profile.phone}
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                    )
                  )}
                </div>

                {/* Right Header Badge / Action: Polls for everyone in Group Chat; Add Tenant / Members for Admin only */}
                {isGroupSelected ? (
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPollsModalOpen(true)}
                      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#E5CFCF] bg-white px-3 py-1.5 text-xs font-bold text-crimson-700 shadow-xs transition hover:bg-crimson-50"
                    >
                      <BarChart3 className="h-3.5 w-3.5 shrink-0" />
                      Polls & Ideas
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setMembersModalOpen(true)}
                        className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-crimson-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-crimson-700"
                      >
                        <UserPlus className="h-3.5 w-3.5 shrink-0" />
                        Add Tenant ({groupMembers.length + 1})
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="flex shrink-0 items-center gap-2">
                    {isAdmin && selectedContact?.profile.role === 'tenant' && (
                      memberIds.has(selectedContact.profile.id) ? (
                        <button
                          type="button"
                          onClick={() => setMembersModalOpen(true)}
                          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"
                          title="Manage Group Chat members"
                        >
                          <Users className="h-3.5 w-3.5 shrink-0" />
                          In Group Chat
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={updatingMembers}
                          onClick={() =>
                            handleAddMember(
                              selectedContact.profile.id,
                              selectedContact.profile.full_name
                            )
                          }
                          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-crimson-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-crimson-700 disabled:opacity-50"
                        >
                          <UserPlus className="h-3.5 w-3.5 shrink-0" />
                          Add to Group Chat
                        </button>
                      )
                    )}
                    {selectedContact?.active_room_number && (
                      <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-crimson-50 px-3 py-1.5 text-xs font-bold text-crimson-800 ring-1 ring-crimson-200">
                        <DoorOpen className="h-3.5 w-3.5" />
                        Room {selectedContact.active_room_number}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Message Thread Body */}
              <div
                ref={messagesContainerRef}
                className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-6"
              >
                {loadingThread ? (
                  <p className="py-10 text-center text-sm text-[#7C5A5A]">
                    Loading messages...
                  </p>
                ) : messages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-crimson-100 text-crimson-700">
                      {isGroupSelected ? (
                        <Users className="h-6 w-6" />
                      ) : (
                        <MessageSquare className="h-6 w-6" />
                      )}
                    </div>
                    <p className="mt-3 font-display text-sm font-bold text-[#1F1212]">
                      {isGroupSelected
                        ? 'Welcome to the MoraStay Group Chat'
                        : `Start a conversation with ${selectedContact?.profile.full_name}`}
                    </p>
                    <p className="mt-1 max-w-xs text-xs text-[#6B4B4B]">
                      {isGroupSelected
                        ? 'Messages posted here are visible to the Owner and approved group members.'
                        : 'Private conversation — only you and the recipient can read these messages.'}
                    </p>
                  </div>
                ) : (
                  messages.map((m) => {
                    const isMine = m.sender_id === user?.id;
                    const canDelete = isMine || isAdmin;
                    const isSenderAdmin = m.sender_role === 'admin';
                    const isGroupAdminMsg = isGroupSelected && isSenderAdmin;
                    const mentionedMe = isGroupAdminMsg && !isMine && doesMentionCurrentUser(m.body);

                    return (
                      <div
                        key={m.id}
                        className={`group flex flex-col ${
                          isMine ? 'items-end' : 'items-start'
                        }`}
                      >
                        {/* Sender Name & Role Label in Group Chat */}
                        {isGroupSelected && !isMine && (
                          <div className="mb-1 ml-10 flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold text-[#3D2222]">
                              {m.sender_name || 'Resident'}
                            </span>
                            {isSenderAdmin && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-crimson-100 px-1.5 py-0.5 text-[10px] font-extrabold text-crimson-800 uppercase">
                                <ShieldCheck className="h-2.5 w-2.5" />
                                Owner
                              </span>
                            )}
                            {mentionedMe && (
                              <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-900 ring-1 ring-amber-300">
                                <AtSign className="h-2.5 w-2.5" />
                                Mentioned you
                              </span>
                            )}
                          </div>
                        )}

                        <div className="flex max-w-[85%] items-end gap-2 sm:max-w-[75%]">
                          {isGroupSelected && !isMine && (
                            <UserAvatar
                              name={m.sender_name || 'Resident'}
                              avatarUrl={m.sender_avatar_url}
                              role={m.sender_role}
                              size="xs"
                              className="mb-0.5 shrink-0"
                            />
                          )}

                          {canDelete && isMine && (
                            <button
                              type="button"
                              onClick={() => handleDeleteMsg(m.id)}
                              className="mb-1 rounded p-1 text-[#9B7373] opacity-0 transition hover:bg-crimson-100 hover:text-crimson-700 group-hover:opacity-100"
                              title="Delete message"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}

                          <div
                            className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-xs ${
                              isMine
                                ? 'rounded-br-sm bg-crimson-600 text-white'
                                : mentionedMe
                                  ? 'rounded-bl-sm border border-amber-300 bg-amber-50/90 text-[#1F1212] ring-1 ring-amber-200/80'
                                  : isGroupAdminMsg
                                    ? 'rounded-bl-sm border border-crimson-200 bg-crimson-50/70 text-[#1F1212]'
                                    : 'rounded-bl-sm border border-[#EFE0E0] bg-white text-[#1F1212]'
                            }`}
                          >
                            <p className="whitespace-pre-wrap break-words">
                              {renderMessageBody(m.body, isGroupAdminMsg, isMine)}
                            </p>
                          </div>

                          {canDelete && !isMine && (
                            <button
                              type="button"
                              onClick={() => handleDeleteMsg(m.id)}
                              className="mb-1 rounded p-1 text-[#9B7373] opacity-0 transition hover:bg-crimson-100 hover:text-crimson-700 group-hover:opacity-100"
                              title="Remove message (Admin)"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        <div
                          className={`mt-1 flex items-center gap-1 text-[11px] text-[#856262] ${
                            isMine ? 'pr-1' : isGroupSelected ? 'pl-10' : 'pl-1'
                          }`}
                        >
                          <span>{formatMessageTime(m.created_at)}</span>
                          {!isGroupSelected &&
                            isMine &&
                            (m.is_read ? (
                              <span className="inline-flex items-center gap-0.5 font-semibold text-crimson-700">
                                <CheckCheck className="h-3.5 w-3.5" />
                                Read
                              </span>
                            ) : (
                              <Check className="h-3.5 w-3.5 text-[#9B7373]" />
                            ))}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Composer */}
              <div className="relative shrink-0 border-t border-[#EFE0E0] bg-white px-4 py-3 sm:px-5">
                {/* Admin-Only Group Chat @Mention Dropdown */}
                {canMentionTenants && mentionQuery !== null && (
                  <div className="absolute right-4 bottom-full left-4 z-20 mb-2 overflow-hidden rounded-2xl border border-[#E7D2D2] bg-white shadow-lg sm:right-5 sm:left-5">
                    <div className="flex items-center justify-between border-b border-[#F3E4E4] bg-[#FCF9F9] px-3.5 py-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold tracking-wide text-crimson-800 uppercase">
                        <AtSign className="h-3.5 w-3.5" />
                        Mention Tenant in Group Chat
                      </span>
                      <span className="text-[11px] text-[#856262]">
                        ↑↓ Navigate • Enter to select • Esc to close
                      </span>
                    </div>

                    {filteredMentions.length === 0 ? (
                      <div className="px-4 py-3 text-xs text-[#7C5A5A]">
                        No matching group chat tenant found for &ldquo;@{mentionQuery}&rdquo;.
                      </div>
                    ) : (
                      <ul className="max-h-52 divide-y divide-[#F6EAEA] overflow-y-auto py-1">
                        {filteredMentions.map((opt, idx) => {
                          const active = idx === mentionIndex;
                          return (
                            <li key={opt.id}>
                              <button
                                type="button"
                                onMouseDown={(e) => {
                                  e.preventDefault();
                                  handleInsertMention(opt);
                                }}
                                onMouseEnter={() => setMentionIndex(idx)}
                                className={`flex w-full items-center gap-3 px-3.5 py-2 text-left transition ${
                                  active ? 'bg-crimson-50 text-crimson-900' : 'hover:bg-[#FCF9F9]'
                                }`}
                              >
                                {opt.isEveryone ? (
                                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-crimson-100 text-crimson-700">
                                    <Megaphone className="h-4 w-4" />
                                  </div>
                                ) : (
                                  <UserAvatar
                                    name={opt.label}
                                    avatarUrl={opt.avatarUrl}
                                    role="tenant"
                                    size="xs"
                                  />
                                )}
                                <div className="min-w-0 flex-1">
                                  <p className="truncate text-sm font-bold text-[#1F1212]">
                                    @{opt.label}
                                  </p>
                                  <p className="truncate text-xs text-[#7C5A5A]">{opt.subtitle}</p>
                                </div>
                                {opt.roomNumber && (
                                  <span className="shrink-0 rounded-md bg-crimson-50 px-2 py-0.5 text-[10px] font-bold text-crimson-800 ring-1 ring-crimson-200">
                                    Room {opt.roomNumber}
                                  </span>
                                )}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}

                <form onSubmit={handleSend} className="flex items-end gap-2">
                  {canMentionTenants && (
                    <button
                      type="button"
                      onClick={handleTriggerMentionButton}
                      title="Mention a tenant (@)"
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] text-[#5C3D3D] transition hover:border-crimson-300 hover:bg-crimson-50 hover:text-crimson-700"
                    >
                      <AtSign className="h-4 w-4" />
                    </button>
                  )}

                  <textarea
                    ref={composerRef}
                    rows={1}
                    value={draft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraft(val);
                      updateMentionFromInput(val, e.target.selectionStart ?? val.length);
                    }}
                    onClick={(e) => {
                      const target = e.currentTarget;
                      updateMentionFromInput(target.value, target.selectionStart ?? target.value.length);
                    }}
                    onKeyDown={(e) => {
                      if (canMentionTenants && mentionQuery !== null) {
                        if (e.key === 'ArrowDown' && filteredMentions.length > 0) {
                          e.preventDefault();
                          setMentionIndex((prev) => (prev + 1) % filteredMentions.length);
                          return;
                        }
                        if (e.key === 'ArrowUp' && filteredMentions.length > 0) {
                          e.preventDefault();
                          setMentionIndex(
                            (prev) => (prev - 1 + filteredMentions.length) % filteredMentions.length
                          );
                          return;
                        }
                        if ((e.key === 'Enter' || e.key === 'Tab') && filteredMentions.length > 0) {
                          e.preventDefault();
                          handleInsertMention(filteredMentions[mentionIndex] ?? filteredMentions[0]);
                          return;
                        }
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          setMentionQuery(null);
                          setMentionStartIndex(-1);
                          return;
                        }
                      }

                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    placeholder={
                      canMentionTenants
                        ? 'Send a message to MoraStay Group Chat (type @ to mention a tenant)...'
                        : isGroupSelected
                          ? 'Send a message to MoraStay Group Chat...'
                          : `Write a private message to ${selectedContact?.profile.full_name}...`
                    }
                    className="max-h-28 flex-1 resize-none rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] px-3.5 py-2.5 text-sm outline-none focus:border-crimson-600 focus:bg-white focus:ring-2 focus:ring-crimson-500/20"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-crimson-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-crimson-700 disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    <span className="hidden sm:inline">{sending ? 'Sending...' : 'Send'}</span>
                  </button>
                </form>
              </div>
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <MessageSquare className="h-10 w-10 text-crimson-300" />
              <p className="mt-3 font-display text-base font-bold text-[#1F1212]">
                Select a conversation
              </p>
              <p className="mt-1 text-xs text-[#6B4B4B]">
                Choose a conversation from the left to start messaging.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Community Polls & Suggestion Box Modal */}
      <CommunityPollsModal
        open={pollsModalOpen}
        onClose={() => setPollsModalOpen(false)}
      />

      {/* Admin-Only Group Chat Members Management Modal */}
      {isAdmin && (
        <Modal
          open={membersModalOpen}
          onClose={() => setMembersModalOpen(false)}
          title="Group Chat Members"
          subtitle="Only you (Owner) can view this list and add or remove tenants from the Group Chat."
          maxWidthClass="max-w-lg"
        >
          <div className="space-y-5">
            {/* Current Members */}
            <div>
              <p className="mb-2.5 text-xs font-extrabold tracking-wider text-[#7C5A5A] uppercase">
                Current Members ({groupMembers.length + 1})
              </p>
              <div className="space-y-2">
                {/* Owner row (always in group) */}
                {user && (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-crimson-200 bg-crimson-50/70 px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-3">
                      <UserAvatar
                        name={user.full_name}
                        avatarUrl={user.avatar_url}
                        role="admin"
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#1F1212]">
                          {user.full_name}
                        </p>
                        <p className="truncate text-xs text-[#6B4B4B]">{user.email}</p>
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-crimson-600 px-2.5 py-0.5 text-[10px] font-bold text-white uppercase">
                      <ShieldCheck className="h-3 w-3" />
                      Owner
                    </span>
                  </div>
                )}

                {groupMembers.map((member) => (
                  <div
                    key={member.user_id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#EFE0E0] bg-white px-3.5 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <UserAvatar
                        name={member.full_name ?? 'Tenant'}
                        avatarUrl={member.avatar_url}
                        role="tenant"
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-bold text-[#1F1212]">
                            {member.full_name}
                          </p>
                          {member.room_number && (
                            <span className="rounded bg-crimson-50 px-1.5 py-0.5 text-[10px] font-bold text-crimson-800">
                              Room {member.room_number}
                            </span>
                          )}
                        </div>
                        <p className="truncate text-xs text-[#6B4B4B]">{member.email}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={updatingMembers}
                      onClick={() =>
                        handleRemoveMember(member.user_id, member.full_name ?? 'Tenant')
                      }
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#E8D2D2] px-2.5 py-1.5 text-xs font-bold text-crimson-700 transition hover:bg-crimson-600 hover:text-white disabled:opacity-50"
                    >
                      <UserMinus className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>
                ))}

                {groupMembers.length === 0 && (
                  <p className="rounded-xl border border-dashed border-[#DFC4C4] py-4 text-center text-xs text-[#7C5A5A]">
                    No tenants added yet. Add tenants below to let them join the Group Chat.
                  </p>
                )}
              </div>
            </div>

            {/* Add Tenants Section */}
            <div className="border-t border-[#F4E6E6] pt-4">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <p className="text-xs font-extrabold tracking-wider text-[#7C5A5A] uppercase">
                  Add Tenants ({nonMemberTenants.length} available)
                </p>
                {nonMemberTenants.length > 1 && (
                  <button
                    type="button"
                    disabled={updatingMembers}
                    onClick={handleAddAllTenants}
                    className="inline-flex items-center gap-1 rounded-lg bg-crimson-50 px-2.5 py-1 text-[11px] font-bold text-crimson-800 transition hover:bg-crimson-100 disabled:opacity-50"
                  >
                    <UserPlus className="h-3 w-3" />
                    Add All Tenants
                  </button>
                )}
              </div>

              {nonMemberTenants.length === 0 ? (
                <p className="rounded-xl bg-[#FCF9F9] py-3.5 text-center text-xs text-[#7C5A5A]">
                  All registered tenants are already in the Group Chat.
                </p>
              ) : (
                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {nonMemberTenants.map((c) => (
                    <div
                      key={c.profile.id}
                      className="flex items-center justify-between gap-3 rounded-xl border border-[#EFE0E0] bg-[#FCF9F9] px-3.5 py-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <UserAvatar
                          name={c.profile.full_name}
                          avatarUrl={c.profile.avatar_url}
                          role="tenant"
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="truncate text-sm font-bold text-[#1F1212]">
                              {c.profile.full_name}
                            </p>
                            {c.active_room_number && (
                              <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-crimson-800 ring-1 ring-crimson-200">
                                Room {c.active_room_number}
                              </span>
                            )}
                          </div>
                          <p className="truncate text-xs text-[#6B4B4B]">{c.profile.email}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={updatingMembers}
                        onClick={() => handleAddMember(c.profile.id, c.profile.full_name)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-crimson-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-crimson-700 disabled:opacity-50"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        Add
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
