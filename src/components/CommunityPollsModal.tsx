import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Lightbulb,
  Lock,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useLiveSync } from '../hooks/useLiveSync';
import {
  createCommunityPoll,
  createCommunitySuggestion,
  deleteCommunityPoll,
  deleteCommunitySuggestion,
  fetchCommunityPolls,
  fetchCommunitySuggestions,
  toggleCommunityPollOpen,
  updateSuggestionStatus,
  voteCommunityPoll,
} from '../lib/api';
import { formatDate } from '../lib/format';
import { Modal } from './Modal';
import type {
  CommunityPoll,
  CommunitySuggestion,
  SuggestionStatus,
} from '../types/database';

interface CommunityPollsModalProps {
  open: boolean;
  onClose: () => void;
}

export function CommunityPollsModal({ open, onClose }: CommunityPollsModalProps) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const isAdmin = user?.role === 'admin';

  const [tab, setTab] = useState<'polls' | 'suggestions'>('polls');
  const [polls, setPolls] = useState<CommunityPoll[]>([]);
  const [suggestions, setSuggestions] = useState<CommunitySuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Admin: New Poll Form
  const [showNewPoll, setShowNewPoll] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);

  // Tenant: New Suggestion Form
  const [sugCategory, setSugCategory] = useState('amenities');
  const [sugMessage, setSugMessage] = useState('');
  const [sugAnonymous, setSugAnonymous] = useState(true);

  const loadAll = useCallback(
    async (silent = false) => {
      if (!user || !open) return;
      if (!silent) setLoading(true);
      try {
        const [pollRows, sugRows] = await Promise.all([
          fetchCommunityPolls(user.id),
          fetchCommunitySuggestions(user),
        ]);
        setPolls(pollRows);
        setSuggestions(sugRows);
      } catch (err) {
        if (!silent) {
          showToast(err instanceof Error ? err.message : 'Unable to load polls.', 'error');
        }
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [user, open, showToast]
  );

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useLiveSync({
    enabled: Boolean(user && open),
    tables: ['community_polls', 'poll_options', 'poll_votes', 'community_suggestions'],
    onSync: () => loadAll(true),
  });

  const handleVote = async (pollId: string, optionIndex: number) => {
    if (!user) return;
    try {
      await voteCommunityPoll(pollId, user.id, optionIndex);
      showToast('Vote recorded!');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to cast vote.', 'error');
    }
  };

  const handleCreatePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isAdmin) return;
    setSaving(true);
    try {
      await createCommunityPoll({
        question: pollQuestion,
        options: pollOptions,
        created_by: user.id,
      });
      setPollQuestion('');
      setPollOptions(['', '']);
      setShowNewPoll(false);
      showToast('Community poll published!');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to create poll.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePoll = async (poll: CommunityPoll) => {
    try {
      await toggleCommunityPollOpen(poll.id, !poll.is_open);
      showToast(poll.is_open ? 'Poll closed.' : 'Poll reopened.');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update poll.', 'error');
    }
  };

  const handleDeletePoll = async (pollId: string) => {
    try {
      await deleteCommunityPoll(pollId);
      showToast('Poll removed.');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete poll.', 'error');
    }
  };

  const handleSubmitSuggestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    try {
      await createCommunitySuggestion({
        submitted_by: user.id,
        is_anonymous: sugAnonymous,
        category: sugCategory,
        message: sugMessage,
      });
      setSugMessage('');
      showToast('Suggestion sent to the boarding house owner!');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to submit suggestion.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSuggestionStatus = async (id: string, status: SuggestionStatus) => {
    try {
      await updateSuggestionStatus(id, status);
      showToast(`Suggestion marked ${status}.`);
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update status.', 'error');
    }
  };

  const handleDeleteSuggestion = async (id: string) => {
    try {
      await deleteCommunitySuggestion(id);
      showToast('Suggestion deleted.');
      await loadAll();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to delete suggestion.', 'error');
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Community Polls & Suggestion Box"
      subtitle="Vote on house decisions or share improvement ideas with the owner"
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Clean Tab Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F4E6E6] pb-3">
          <div className="inline-flex rounded-xl bg-[#FAF4F4] p-1">
            <button
              type="button"
              onClick={() => setTab('polls')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                tab === 'polls'
                  ? 'bg-crimson-600 text-white shadow-xs'
                  : 'text-[#6B4B4B] hover:text-crimson-700'
              }`}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Polls ({polls.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('suggestions')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                tab === 'suggestions'
                  ? 'bg-crimson-600 text-white shadow-xs'
                  : 'text-[#6B4B4B] hover:text-crimson-700'
              }`}
            >
              <Lightbulb className="h-3.5 w-3.5" />
              Suggestion Box ({suggestions.length})
            </button>
          </div>

          {isAdmin && tab === 'polls' && (
            <button
              type="button"
              onClick={() => setShowNewPoll((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-crimson-600 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-crimson-700"
            >
              {showNewPoll ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {showNewPoll ? 'Cancel' : 'New Poll'}
            </button>
          )}
        </div>

        {loading ? (
          <p className="py-8 text-center text-sm text-[#7C5A5A]">Loading...</p>
        ) : tab === 'polls' ? (
          <div className="space-y-4">
            {/* Admin Create Poll Form */}
            {isAdmin && showNewPoll && (
              <form
                onSubmit={handleCreatePoll}
                className="space-y-3 rounded-xl border border-crimson-200 bg-crimson-50/40 p-4"
              >
                <div>
                  <label className="mb-1 block text-xs font-bold text-[#5C3D3D]">
                    Poll Question *
                  </label>
                  <input
                    type="text"
                    value={pollQuestion}
                    onChange={(e) => setPollQuestion(e.target.value)}
                    placeholder="e.g., Preferred time for monthly hallway deep cleaning?"
                    className="w-full rounded-xl border border-[#E5CFCF] bg-white px-3 py-2 text-sm outline-none focus:border-crimson-600"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-[#5C3D3D]">Options (2–4)</label>
                  {pollOptions.map((opt, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={opt}
                        onChange={(e) =>
                          setPollOptions((prev) =>
                            prev.map((v, i) => (i === idx ? e.target.value : v))
                          )
                        }
                        placeholder={`Option ${idx + 1}`}
                        className="flex-1 rounded-xl border border-[#E5CFCF] bg-white px-3 py-1.5 text-sm outline-none focus:border-crimson-600"
                        required
                      />
                      {pollOptions.length > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            setPollOptions((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="rounded-lg p-1.5 text-crimson-700 hover:bg-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                  {pollOptions.length < 4 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions((prev) => [...prev, ''])}
                      className="text-xs font-bold text-crimson-700 hover:underline"
                    >
                      + Add Option
                    </button>
                  )}
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-xl bg-crimson-600 px-4 py-2 text-xs font-bold text-white hover:bg-crimson-700 disabled:opacity-50"
                  >
                    {saving ? 'Publishing...' : 'Publish Poll'}
                  </button>
                </div>
              </form>
            )}

            {/* Polls List */}
            {polls.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#7C5A5A]">
                No community polls yet.
              </p>
            ) : (
              <div className="max-h-[55vh] space-y-3 overflow-y-auto pr-1">
                {polls.map((poll) => {
                  const total = poll.total_votes ?? 0;
                  return (
                    <div
                      key={poll.id}
                      className="rounded-xl border border-[#EFE0E0] bg-white p-4 shadow-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                poll.is_open
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-stone-100 text-stone-600'
                              }`}
                            >
                              {poll.is_open ? 'Open' : 'Closed'}
                            </span>
                            <span className="text-[11px] text-[#856262]">
                              {total} {total === 1 ? 'vote' : 'votes'} •{' '}
                              {formatDate(poll.created_at)}
                            </span>
                          </div>
                          <p className="mt-1.5 font-display text-sm font-bold text-[#1F1212]">
                            {poll.question}
                          </p>
                        </div>

                        {isAdmin && (
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleTogglePoll(poll)}
                              className="rounded-lg border border-[#E5CFCF] px-2 py-1 text-[11px] font-bold text-[#5C3D3D] hover:bg-crimson-50"
                            >
                              {poll.is_open ? 'Close' : 'Reopen'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePoll(poll.id)}
                              className="rounded-lg p-1.5 text-crimson-700 hover:bg-crimson-50"
                              title="Delete poll"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="mt-3 space-y-2">
                        {poll.options.map((opt, idx) => {
                          const count = poll.votes_by_option?.[idx] ?? 0;
                          const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                          const isMyVote = poll.my_vote_index === idx;
                          return (
                            <button
                              key={idx}
                              type="button"
                              disabled={!poll.is_open}
                              onClick={() => handleVote(poll.id, idx)}
                              className={`relative w-full overflow-hidden rounded-xl border px-3.5 py-2 text-left transition ${
                                isMyVote
                                  ? 'border-crimson-500 bg-crimson-50/70'
                                  : 'border-[#EFE0E0] bg-[#FCF9F9] hover:border-crimson-300'
                              } disabled:cursor-default`}
                            >
                              <div
                                style={{ width: `${pct}%` }}
                                className="pointer-events-none absolute inset-y-0 left-0 bg-crimson-500/12 transition-all"
                              />
                              <div className="relative flex items-center justify-between gap-2 text-xs">
                                <span className="flex items-center gap-1.5 font-semibold text-[#1F1212]">
                                  {isMyVote && (
                                    <CheckCircle2 className="h-3.5 w-3.5 text-crimson-600" />
                                  )}
                                  {opt}
                                </span>
                                <span className="font-display font-bold text-crimson-800">
                                  {pct}% ({count})
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* Suggestion Box Tab */
          <div className="space-y-4">
            {!isAdmin && (
              <form
                onSubmit={handleSubmitSuggestion}
                className="space-y-3 rounded-xl border border-[#EFE0E0] bg-[#FCF9F9] p-4"
              >
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-bold text-[#5C3D3D]">
                      Category
                    </label>
                    <select
                      value={sugCategory}
                      onChange={(e) => setSugCategory(e.target.value)}
                      className="w-full rounded-xl border border-[#E5CFCF] bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-crimson-600"
                    >
                      <option value="amenities">Amenities & Facilities</option>
                      <option value="safety">Safety & Security</option>
                      <option value="cleanliness">Cleanliness & Common Areas</option>
                      <option value="general">General Feedback</option>
                    </select>
                  </div>
                  <div className="flex items-end">
                    <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-[#E5CFCF] bg-white px-3 py-2 text-xs font-semibold text-[#4A2C2C]">
                      <input
                        type="checkbox"
                        checked={sugAnonymous}
                        onChange={(e) => setSugAnonymous(e.target.checked)}
                        className="h-3.5 w-3.5 accent-crimson-600"
                      />
                      <Lock className="h-3.5 w-3.5 text-crimson-600" />
                      Submit Anonymously
                    </label>
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={sugMessage}
                  onChange={(e) => setSugMessage(e.target.value)}
                  placeholder="Share an idea to make MoraStay even better..."
                  className="w-full rounded-xl border border-[#E5CFCF] bg-white px-3 py-2 text-sm outline-none focus:border-crimson-600"
                  required
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={saving || !sugMessage.trim()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-crimson-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-crimson-700 disabled:opacity-50"
                  >
                    <Send className="h-3.5 w-3.5" />
                    {saving ? 'Sending...' : 'Send Suggestion'}
                  </button>
                </div>
              </form>
            )}

            <div className="max-h-[45vh] space-y-2.5 overflow-y-auto pr-1">
              {suggestions.length === 0 ? (
                <p className="py-6 text-center text-sm text-[#7C5A5A]">
                  {isAdmin
                    ? 'No resident suggestions received yet.'
                    : 'You have not submitted any suggestions yet.'}
                </p>
              ) : (
                suggestions.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-xl border border-[#EFE0E0] bg-white p-3.5 shadow-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-bold text-[#1F1212]">{s.author_name}</span>
                        <span className="rounded bg-crimson-50 px-1.5 py-0.5 text-[10px] font-bold text-crimson-800 uppercase">
                          {s.category}
                        </span>
                        <span className="text-[11px] text-[#856262]">
                          {formatDate(s.created_at)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {isAdmin ? (
                          <select
                            value={s.status}
                            onChange={(e) =>
                              handleSuggestionStatus(s.id, e.target.value as SuggestionStatus)
                            }
                            aria-label="Suggestion status"
                            className="rounded-lg border border-[#E5CFCF] bg-[#FCF9F9] px-2 py-1 text-[11px] font-bold outline-none focus:border-crimson-600"
                          >
                            <option value="new">New</option>
                            <option value="reviewed">Reviewed</option>
                            <option value="planned">Planned</option>
                          </select>
                        ) : (
                          <span className="rounded-full bg-crimson-50 px-2 py-0.5 text-[10px] font-bold text-crimson-800 uppercase">
                            {s.status}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteSuggestion(s.id)}
                          className="rounded-lg p-1 text-crimson-700 hover:bg-crimson-50"
                          title="Delete suggestion"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="mt-2 text-sm text-[#4A2C2C]">{s.message}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
