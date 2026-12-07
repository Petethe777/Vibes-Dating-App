import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Ban, CalendarHeart, Check, Flag, Lock, Send, Trash2, UserX, X } from 'lucide-react';
import { api, type ConnectionsPayload } from '../lib/api';
import { triggerHaptic } from '../lib/haptics';
import type { DirectMessage, UserAccount } from '../types/vibes';
import { MemberMedia } from './MemberMedia';

interface MessagesViewProps {
  currentUser: UserAccount;
  initialMatchId?: string;
  onOpenPlanDate: (matchId: string, partnerName: string) => void;
}

export function MessagesView({ currentUser, initialMatchId, onOpenPlanDate }: MessagesViewProps) {
  const [connections, setConnections] = useState<ConnectionsPayload | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(initialMatchId ?? null);
  const [mobileShowThread, setMobileShowThread] = useState<boolean>(Boolean(initialMatchId));
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [safetyNotice, setSafetyNotice] = useState('');
  const [reviewedRequests, setReviewedRequests] = useState<Record<string, boolean>>({});

  const loadConnections = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getConnections();
      setConnections(res);
      if (!selectedMatchId && res.activeMatches.length > 0) {
        setSelectedMatchId(res.activeMatches[0].match.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load connections.');
    } finally {
      setLoading(false);
    }
  }, [selectedMatchId]);

  useEffect(() => {
    loadConnections();
  }, [loadConnections]);

  useEffect(() => {
    if (initialMatchId) {
      setSelectedMatchId(initialMatchId);
      setMobileShowThread(true);
    }
  }, [initialMatchId]);

  const loadThread = useCallback(async (matchId: string) => {
    try {
      const res = await api.getMessages(matchId);
      setMessages(res.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open thread.');
    }
  }, []);

  useEffect(() => {
    if (selectedMatchId) {
      loadThread(selectedMatchId);
    } else {
      setMessages([]);
    }
  }, [selectedMatchId, loadThread]);

  const activeThread = connections?.activeMatches.find((m) => m.match.id === selectedMatchId) ?? null;

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedMatchId || !draft.trim()) return;
    setError('');
    try {
      const res = await api.sendMessage(selectedMatchId, draft);
      setMessages((prev) => [...prev, res.message]);
      setDraft('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send message.');
    }
  }

  async function handleRespondRequest(likeId: string, decision: 'accept' | 'decline') {
    setError('');
    try {
      const res = await api.respondConnection(likeId, decision);
      await loadConnections();
      if (res.accepted && res.match) {
        setSelectedMatchId(res.match.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update request.');
    }
  }

  async function handleUnmatch(deleteConversation: boolean) {
    if (!activeThread) return;
    try {
      await api.unmatch(activeThread.match.id, deleteConversation);
      setSafetyNotice(deleteConversation ? 'Unmatched and conversation deleted.' : 'Unmatched.');
      setSelectedMatchId(null);
      await loadConnections();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not unmatch.');
    }
  }

  async function handleBlock() {
    if (!activeThread) return;
    try {
      await api.blockUser(activeThread.partner.id);
      setSafetyNotice(`${activeThread.partner.displayName} has been blocked and removed.`);
      setSelectedMatchId(null);
      await loadConnections();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not block user.');
    }
  }

  async function handleReport() {
    if (!activeThread) return;
    try {
      await api.reportContent({
        targetType: 'profile',
        targetId: activeThread.partner.id,
        reason: 'Reported from private messaging safety controls',
      });
      setSafetyNotice('Safety report logged for immediate Trust & Safety review.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not file report.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 border-b border-white/10 pb-5">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white tracking-tight">
            Messages & Connections
          </h1>
          <p className="text-sm text-zinc-400 mt-1.5">
            Unlocked only by mutual interest · Text-only safety policy (no private photo attachments)
          </p>
        </div>
        <div className="text-xs text-zinc-400 flex items-center gap-1.5">
          <Lock className="w-3.5 h-3.5 text-emerald-400" />
          <span>Automated moderation active</span>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">{error}</div>
      )}
      {safetyNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
          {safetyNotice}
        </div>
      )}

      {/* Discreet Incoming Connection Requests */}
      {connections && connections.incomingRequests.length > 0 && (
        <div className="p-5 rounded-2xl bg-[#121216] border border-[#D99B52]/30 space-y-3">
          <h2 className="text-sm font-semibold text-white">Pending Connection Notifications</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {connections.incomingRequests.map((req) => {
              const revealed = reviewedRequests[req.id] || !req.isSensitiveIntention;
              return (
                <div key={req.id} className="p-4 rounded-xl bg-[#1A1A20] border border-white/10 space-y-3">
                  <div className="text-xs text-[#D99B52]">{req.discreetNotificationText}</div>
                  {!revealed ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-zinc-400">
                        Protected discreet request — choose whether to preview profile
                      </span>
                      <button
                        type="button"
                        onClick={() => setReviewedRequests((prev) => ({ ...prev, [req.id]: true }))}
                        className="px-3 py-1.5 rounded-lg bg-white text-[#09090B] text-xs font-semibold whitespace-nowrap"
                      >
                        Review Request
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-full overflow-hidden shrink-0 border border-white/10">
                          <MemberMedia
                            src={req.senderPreview.photos[0]}
                            alt={req.senderPreview.displayName}
                            initials={req.senderPreview.displayName.slice(0, 2).toUpperCase()}
                            accentColor={req.senderPreview.avatarColor}
                          />
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-white">
                            {req.senderPreview.displayName}, {req.senderPreview.age}
                          </div>
                          <div className="text-xs text-zinc-400">
                            {req.senderPreview.universityName} · ~{req.senderPreview.approximateDistanceKm} km
                          </div>
                        </div>
                      </div>
                      {req.note && <p className="text-xs text-zinc-300 italic">“{req.note}”</p>}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleRespondRequest(req.id, 'accept')}
                          className="px-3.5 py-2 rounded-lg bg-[#E85D75] text-white text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Accept & Chat</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRespondRequest(req.id, 'decline')}
                          className="px-3.5 py-2 rounded-lg border border-white/10 text-zinc-300 text-xs inline-flex items-center gap-1"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Decline</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Split Conversations View — Native 2-screen navigation on mobile, side-by-side on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 min-h-[500px]">
        {/* Matches List */}
        <div
          className={`lg:col-span-4 rounded-2xl bg-[#121216] border border-white/10 p-4 space-y-2 ${
            mobileShowThread && activeThread ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="text-xs font-semibold text-zinc-400 px-2 pb-2 border-b border-white/5">
            Active Matches ({connections?.activeMatches.length ?? 0})
          </div>
          {loading ? (
            <div className="h-32 rounded-xl bg-[#1A1A20] animate-pulse" />
          ) : connections?.activeMatches.length === 0 ? (
            <p className="text-xs text-zinc-500 p-4">
              No active matches yet. Like profiles in Discover or accept a connection request above.
            </p>
          ) : (
            connections?.activeMatches.map(({ match, partner, lastMessage }) => {
              const selected = match.id === selectedMatchId;
              return (
                <button
                  key={match.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setSelectedMatchId(match.id);
                    setMobileShowThread(true);
                  }}
                  className={`w-full text-left p-3 rounded-xl flex items-center gap-3 transition-colors min-h-[64px] active:scale-[0.99] ${
                    selected ? 'bg-[#1A1A20] border border-[#E85D75]/50' : 'hover:bg-[#1A1A20]/60 border border-transparent'
                  }`}
                >
                  <div className="w-11 h-11 rounded-full overflow-hidden shrink-0 border border-white/10">
                    <MemberMedia
                      src={partner.photos[0]}
                      alt={partner.displayName}
                      initials={partner.displayName.slice(0, 2).toUpperCase()}
                      accentColor={partner.avatarColor}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-white truncate">{partner.displayName}</div>
                    <div className="text-xs text-zinc-400 truncate">
                      {lastMessage ? lastMessage.body : `${partner.universityName}`}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Active Conversation Thread */}
        <div
          className={`lg:col-span-8 rounded-2xl bg-[#121216] border border-white/10 flex-col overflow-hidden ${
            mobileShowThread && activeThread ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!activeThread ? (
            <div className="flex-1 flex items-center justify-center p-10 text-sm text-zinc-500">
              Select a match to message or plan a date together.
            </div>
          ) : (
            <>
              <div className="p-4 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      setMobileShowThread(false);
                    }}
                    aria-label="Back to matches"
                    className="lg:hidden min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center text-zinc-300 hover:text-white rounded-xl"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <div>
                    <div className="text-base font-semibold text-white">{activeThread.partner.displayName}</div>
                    <div className="text-xs text-zinc-400">
                      {activeThread.partner.universityName} · ~{activeThread.partner.approximateDistanceKm} km away
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenPlanDate(activeThread.match.id, activeThread.partner.displayName)}
                    className="px-3.5 py-2 rounded-xl bg-[#D99B52] text-[#09090B] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <CalendarHeart className="w-4 h-4" />
                    <span>Plan Our Date</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUnmatch(false)}
                    title="Unmatch"
                    className="px-2.5 py-2 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-zinc-300 hover:text-white inline-flex items-center gap-1"
                  >
                    <UserX className="w-3.5 h-3.5" />
                    <span>Unmatch</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUnmatch(true)}
                    title="Delete Conversation"
                    className="px-2.5 py-2 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-zinc-300 hover:text-white inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete Chat</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleBlock}
                    className="px-2.5 py-2 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-zinc-300 hover:text-red-300 inline-flex items-center gap-1"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>Block</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleReport}
                    className="px-2.5 py-2 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-zinc-300 hover:text-amber-300 inline-flex items-center gap-1"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>Report</span>
                  </button>
                </div>
              </div>

              <div className="flex-1 p-5 space-y-3 overflow-y-auto max-h-[380px]">
                {messages.map((msg) => {
                  const mine = msg.senderId === currentUser.id;
                  return (
                    <div key={msg.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-md px-4 py-2.5 rounded-2xl text-sm leading-relaxed ${
                          mine ? 'bg-[#E85D75] text-white' : 'bg-[#1A1A20] text-zinc-100 border border-white/10'
                        }`}
                      >
                        {msg.body}
                      </div>
                    </div>
                  );
                })}
              </div>

              <form onSubmit={handleSend} className="p-3 border-t border-white/10 flex items-center gap-2">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Write a text message (image attachments disabled for safety)..."
                  className="flex-1 px-4 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-sm text-white focus:outline-none focus:border-[#E85D75]"
                />
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  className="min-h-[44px] px-4 rounded-xl bg-[#E85D75] disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Send className="w-4 h-4" />
                  <span>Send</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
