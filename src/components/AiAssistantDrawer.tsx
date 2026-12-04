import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  fetchBoardingHouseTrustScore,
  fetchDashboardKpis,
  fetchEmergencyResources,
  fetchHouseRules,
  fetchInvoices,
  fetchLeases,
  fetchMaintenanceTickets,
  fetchRoomsWithUtilities,
} from '../lib/api';
import { askAiAssistant, type AiChatTurn } from '../lib/aiApi';

const ADMIN_PROMPTS = [
  'Summarize current occupancy, unpaid bills, and open tickets.',
  'Draft a polite overdue rent reminder message for a tenant.',
  'Draft a Group Chat announcement about Saturday water filter cleaning.',
  'Which rooms are currently vacant and what are their total monthly packages?',
];

const TENANT_PROMPTS = [
  'What are the curfew, visitor, and quiet-hours rules?',
  'Which vacant rooms have the lowest total monthly package?',
  'Summarize my active lease, unpaid balance, and open tickets.',
  'What are the emergency hotlines and fire exit locations?',
];

function stripMarkdownForCopy(text: string): string {
  return text
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/^(\s*)\*\s+/gm, '$1- ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\*/g, '');
}

function renderInlineBold(text: string): React.ReactNode {
  const cleaned = text.replace(/`([^`]+)`/g, '$1');
  const parts = cleaned.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-[#1F1212]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part.replace(/\*/g, '')}</React.Fragment>;
  });
}

function FormattedAiMessage({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) {
          return <div key={idx} className="h-1" />;
        }

        // Heading (e.g., ### Summary)
        const headingMatch = line.match(/^\s*#{1,6}\s+(.*)$/);
        if (headingMatch) {
          return (
            <p key={idx} className="pt-1 font-display text-xs font-extrabold text-[#1F1212]">
              {renderInlineBold(headingMatch[1])}
            </p>
          );
        }

        // Bullet item (*, -, •) with optional indentation for sub-bullets
        const bulletMatch = line.match(/^(\s*)(?:\*|-|•)\s+(.*)$/);
        if (bulletMatch) {
          const isSub = bulletMatch[1].length >= 2;
          return (
            <div key={idx} className={`flex items-start gap-2 ${isSub ? 'pl-4' : ''}`}>
              <span
                className={`mt-1.5 shrink-0 rounded-full ${
                  isSub ? 'h-1 w-1 bg-[#8A5A5A]' : 'h-1.5 w-1.5 bg-crimson-600'
                }`}
              />
              <span className="flex-1">{renderInlineBold(bulletMatch[2])}</span>
            </div>
          );
        }

        return <p key={idx}>{renderInlineBold(line)}</p>;
      })}
    </div>
  );
}

export function AiAssistantDrawer() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<AiChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [contextData, setContextData] = useState<Record<string, unknown> | null>(null);
  const [loadingContext, setLoadingContext] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || !user) return;
    let active = true;
    setLoadingContext(true);
    Promise.all([
      fetchRoomsWithUtilities(),
      fetchLeases(user),
      fetchInvoices(user),
      fetchMaintenanceTickets(user),
      fetchHouseRules(user),
      fetchEmergencyResources(),
      isAdmin ? fetchDashboardKpis() : Promise.resolve(null),
      fetchBoardingHouseTrustScore(),
    ])
      .then(([rooms, leases, invoices, tickets, rules, emergency, kpis, trust]) => {
        if (!active) return;
        setContextData({
          property: 'MoraStay',
          rooms: rooms.map((r) => ({
            room_number: r.room_number,
            floor: r.floor,
            type: r.room_type,
            capacity: r.capacity,
            status: r.status,
            base_rate: r.monthly_rate,
            utilities_fee: r.total_utilities_fee,
            total_monthly_package: r.total_monthly_package,
            utilities: r.utilities.map((u) => `${u.name} (₱${u.monthly_fee})`),
          })),
          leases: leases.map((l) => ({
            room_number: l.room_number,
            tenant_name: l.tenant_name,
            start_date: l.start_date,
            end_date: l.end_date,
            monthly_rent: l.monthly_rent,
            status: l.status,
          })),
          invoices: invoices.map((i) => ({
            room_number: i.room_number,
            tenant_name: i.tenant_name,
            billing_month: i.billing_month,
            due_date: i.due_date,
            total_amount: i.total_amount,
            status: i.status,
            payment_method: i.payment_method,
          })),
          maintenance_tickets: tickets.map((t) => ({
            room_number: t.room_number,
            title: t.title,
            priority: t.priority,
            status: t.status,
          })),
          house_rules: rules.map((r) => ({
            category: r.category,
            title: r.title,
            description: r.description,
          })),
          emergency_resources: emergency.map((e) => ({
            type: e.resource_type,
            title: e.title,
            contact_number: e.contact_number,
            location: e.location,
            description: e.description,
          })),
          trust_score: trust.composite_trust_score,
          ...(kpis ? { admin_kpis: kpis } : {}),
        });
      })
      .catch(() => {
        // Keep drawer usable even if context partially fails
      })
      .finally(() => {
        if (active) setLoadingContext(false);
      });

    return () => {
      active = false;
    };
  }, [open, user, isAdmin]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, sending]);

  if (!user) return null;

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || sending) return;
    setError('');
    const nextHistory: AiChatTurn[] = [...messages, { role: 'user', text: trimmed }];
    setMessages(nextHistory);
    setInput('');
    setSending(true);
    try {
      const { reply } = await askAiAssistant({
        message: trimmed,
        history: messages,
        role: user.role,
        userName: user.full_name,
        context: contextData ?? {},
      });
      setMessages([...nextHistory, { role: 'assistant', text: reply }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach Gemini AI Assistant.');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendPrompt(input);
  };

  const handleCopy = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1500);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const quickPrompts = isAdmin ? ADMIN_PROMPTS : TENANT_PROMPTS;

  return (
    <>
      {/* Floating AI Assistant Trigger */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#8B111C] via-crimson-600 to-[#6B0F1A] px-4 py-3 text-xs font-bold text-white shadow-lg shadow-crimson-950/30 ring-2 ring-white/80 transition hover:scale-[1.03] hover:brightness-110"
          aria-label="Open MoraStay AI Assistant"
        >
          <Sparkles className="h-4 w-4 text-amber-200" />
          <span>AI Assistant</span>
        </button>
      )}

      {/* Slide-over AI Management Assistant Panel */}
      {open && (
        <div className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-[#EED9D9] bg-white shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between gap-3 bg-gradient-to-r from-[#6B0F1A] via-[#8B111C] to-[#580C15] px-4 py-3.5 text-white">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
                <Bot className="h-5 w-5 text-amber-200" />
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <h2 className="font-display text-sm font-extrabold">
                    AI Management Assistant
                  </h2>
                  <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-bold tracking-wide text-rose-100 uppercase">
                    Gemini
                  </span>
                </div>
                <p className="text-[11px] text-rose-100/80">
                  {loadingContext
                    ? 'Syncing live boarding house context...'
                    : isAdmin
                      ? 'Landlord Copilot • Live KPIs, Rules & Drafting'
                      : 'Resident Helper • Rooms, Billing, Rules & Safety'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMessages([]);
                    setError('');
                  }}
                  title="Clear conversation"
                  className="rounded-lg p-1.5 text-rose-100/80 transition hover:bg-white/15 hover:text-white"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close AI Assistant"
                className="rounded-lg p-1.5 text-rose-100/80 transition hover:bg-white/15 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-[#FAF6F6] p-4">
            {messages.length === 0 ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-[#EFE0E0] bg-white p-4 shadow-xs">
                  <p className="font-display text-sm font-bold text-[#1F1212]">
                    Hi {user.full_name.split(' ')[0]}! How can I help today?
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#6B4B4B]">
                    {isAdmin
                      ? 'I can summarize live occupancy & billing, draft polite tenant reminders or group announcements, and answer questions using your live Supabase data.'
                      : 'Ask me about vacant rooms, monthly utility packages, house rules, emergency exits, or your own leases and invoices.'}
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-bold tracking-wider text-[#7C5A5A] uppercase">
                    Suggested Prompts
                  </p>
                  {quickPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={sending}
                      onClick={() => sendPrompt(prompt)}
                      className="block w-full rounded-xl border border-[#EED9D9] bg-white px-3.5 py-2.5 text-left text-xs font-medium text-[#3D2222] transition hover:border-crimson-400 hover:bg-crimson-50/70"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-xs ${
                      m.role === 'user'
                        ? 'bg-crimson-600 text-white'
                        : 'border border-[#EFE0E0] bg-white text-[#2E1A1A]'
                    }`}
                  >
                    {m.role === 'assistant' ? (
                      <FormattedAiMessage text={m.text} />
                    ) : (
                      <p className="whitespace-pre-wrap">{m.text}</p>
                    )}
                    {m.role === 'assistant' && (
                      <div className="mt-2 flex justify-end border-t border-[#F4E6E6] pt-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopy(stripMarkdownForCopy(m.text), idx)}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#7C5A5A] hover:text-crimson-700"
                        >
                          {copiedIdx === idx ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copy
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {sending && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 rounded-2xl border border-[#EFE0E0] bg-white px-3.5 py-2.5 text-xs font-medium text-[#6B4B4B]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-crimson-600" />
                  Gemini is thinking...
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-crimson-300 bg-crimson-50 p-3 text-xs font-medium text-crimson-800">
                {error}
              </div>
            )}
          </div>

          {/* Input Composer */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-[#EFE0E0] bg-white p-3"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isAdmin
                  ? 'Ask about occupancy, billing, or draft a notice...'
                  : 'Ask about rooms, house rules, or your bills...'
              }
              className="flex-1 rounded-xl border border-[#E5CFCF] bg-[#FCF9F9] px-3.5 py-2 text-xs text-[#1F1212] outline-none focus:border-crimson-600 focus:bg-white"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-crimson-600 text-white shadow-xs transition hover:bg-crimson-700 disabled:opacity-50"
              aria-label="Send message to AI Assistant"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
}
