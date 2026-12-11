import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Calendar,
  Check,
  ChevronDown,
  Compass,
  Copy,
  Flame,
  MessageSquare,
  Music,
  PanelLeft,
  Play,
  Plus,
  Sparkles,
  Square,
  SquarePen,
  Store,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api, type AiDiscoverResult } from '../lib/api';
import { triggerHaptic } from '../lib/haptics';
import type { UserAccount } from '../types/vibes';
import { MemberMedia } from './MemberMedia';

interface AiAssistantViewProps {
  currentUser: UserAccount;
  onApplyVideoFilter: (query: string, memberIds: string[], reasonMap: Record<string, string>) => void;
  onOpenProfile: (profileId: string) => void;
  onNavigateMarketplace: () => void;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  queryText?: string;
  result?: AiDiscoverResult;
  error?: string;
  createdAt: string;
}

interface ChatThread {
  id: string;
  title: string;
  messages: ChatMessage[];
  updatedAt: string;
}

const STARTER_CHIPS = [
  { label: 'Show me live music reels', icon: Music, color: 'text-amber-400' },
  { label: 'People into fitness & sunrise hikes', icon: Flame, color: 'text-emerald-400' },
  { label: 'Creators into 35mm film or coffee', icon: Sparkles, color: 'text-sky-400' },
  { label: 'Plan a sunset picnic date in Cape Town', icon: Calendar, color: 'text-rose-400' },
];

const EXTRA_PROMPTS = [
  'Find women near me into film, art, or coffee',
  'People interested in entrepreneurship and music',
  'Find someone looking for casual dating nearby',
  'What is happening around Cape Town this weekend?',
];

export function AiAssistantView({
  currentUser,
  onApplyVideoFilter,
  onOpenProfile,
  onNavigateMarketplace,
}: AiAssistantViewProps) {
  const storageKey = `vibes_chatgpt_threads_${currentUser.id}`;

  const [threads, setThreads] = useState<ChatThread[]>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as ChatThread[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [
      {
        id: `chat_${Date.now()}`,
        title: 'New chat',
        messages: [],
        updatedAt: new Date().toISOString(),
      },
    ];
  });

  const [activeThreadId, setActiveThreadId] = useState<string>(() => threads[0]?.id ?? '');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [showQuickMenu, setShowQuickMenu] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedbackMap, setFeedbackMap] = useState<Record<string, 'up' | 'down'>>({});

  const endRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? threads[0];
  const messages = activeThread?.messages ?? [];
  const isEmpty = messages.length === 0;

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(threads.slice(0, 20)));
    } catch {
      // ignore storage quota
    }
  }, [threads, storageKey]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, loading]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [prompt]);

  function handleNewChat() {
    triggerHaptic('light');
    const existingEmpty = threads.find((t) => t.messages.length === 0);
    if (existingEmpty) {
      setActiveThreadId(existingEmpty.id);
      setPrompt('');
      setShowQuickMenu(false);
      if (window.innerWidth < 1024) setSidebarOpen(false);
      return;
    }
    const newThread: ChatThread = {
      id: `chat_${Date.now()}`,
      title: 'New chat',
      messages: [],
      updatedAt: new Date().toISOString(),
    };
    setThreads((prev) => [newThread, ...prev]);
    setActiveThreadId(newThread.id);
    setPrompt('');
    setShowQuickMenu(false);
    if (window.innerWidth < 1024) setSidebarOpen(false);
  }

  function handleDeleteThread(threadId: string) {
    triggerHaptic('light');
    setThreads((prev) => {
      const filtered = prev.filter((t) => t.id !== threadId);
      if (filtered.length === 0) {
        const fresh: ChatThread = {
          id: `chat_${Date.now()}`,
          title: 'New chat',
          messages: [],
          updatedAt: new Date().toISOString(),
        };
        setActiveThreadId(fresh.id);
        return [fresh];
      }
      if (activeThreadId === threadId) {
        setActiveThreadId(filtered[0].id);
      }
      return filtered;
    });
  }

  async function handleSend(textOverride?: string) {
    const clean = (textOverride ?? prompt).trim();
    if (!clean || loading || !activeThread) return;

    triggerHaptic('light');
    setPrompt('');
    setShowQuickMenu(false);
    setLoading(true);

    const targetThreadId = activeThread.id;
    const userMsg: ChatMessage = {
      id: `msg_${Date.now()}_u`,
      role: 'user',
      content: clean,
      createdAt: new Date().toISOString(),
    };

    setThreads((prev) =>
      prev.map((t) => {
        if (t.id !== targetThreadId) return t;
        const nextTitle = t.messages.length === 0 ? clean.slice(0, 40) : t.title;
        return {
          ...t,
          title: nextTitle,
          messages: [...t.messages, userMsg],
          updatedAt: new Date().toISOString(),
        };
      })
    );

    try {
      const res = await api.aiDiscover(clean);
      const assistantMsg: ChatMessage = {
        id: `msg_${Date.now()}_a`,
        role: 'assistant',
        content: res.reply,
        queryText: clean,
        result: res,
        createdAt: new Date().toISOString(),
      };
      setThreads((prev) =>
        prev.map((t) =>
          t.id === targetThreadId
            ? { ...t, messages: [...t.messages, assistantMsg], updatedAt: new Date().toISOString() }
            : t
        )
      );
    } catch (err) {
      const assistantErr: ChatMessage = {
        id: `msg_${Date.now()}_e`,
        role: 'assistant',
        content: '',
        error: err instanceof Error ? err.message : 'Unable to reach AI assistant right now.',
        createdAt: new Date().toISOString(),
      };
      setThreads((prev) =>
        prev.map((t) =>
          t.id === targetThreadId
            ? { ...t, messages: [...t.messages, assistantErr], updatedAt: new Date().toISOString() }
            : t
        )
      );
    } finally {
      setLoading(false);
    }
  }

  function handleStreamMatchedVideos(queryText: string, result: AiDiscoverResult) {
    triggerHaptic('medium');
    const memberIds = result.matchedMembers.map((m) => m.profile.id);
    const reasonMap: Record<string, string> = {};
    for (const item of result.matchedMembers) {
      reasonMap[item.profile.id] = item.reason;
    }
    onApplyVideoFilter(queryText, memberIds, reasonMap);
  }

  async function handleCopy(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  }

  function renderComposer(centered: boolean) {
    const canSend = prompt.trim().length > 0 && !loading;
    return (
      <div className={`w-full ${centered ? 'max-w-3xl mx-auto' : 'max-w-3xl mx-auto'} relative`}>
        {showQuickMenu && (
          <div className="absolute bottom-full left-0 mb-2 w-full sm:w-80 rounded-2xl bg-[#2F2F2F] border border-white/10 shadow-2xl p-2 z-30 space-y-1">
            <div className="px-2.5 py-1 text-[11px] font-medium text-zinc-400">Suggested prompts</div>
            {EXTRA_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleSend(q)}
                className="w-full text-left px-3 py-2 rounded-xl text-xs text-[#ECECEC] hover:bg-white/10 transition-colors"
              >
                {q}
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="rounded-[26px] bg-[#2F2F2F] border border-white/10 px-3 sm:px-4 pt-3 pb-2.5 shadow-lg focus-within:border-white/20 transition-colors"
        >
          <textarea
            ref={textareaRef}
            rows={1}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="Message Vibes AI"
            className="w-full resize-none bg-transparent text-[15px] text-[#ECECEC] placeholder:text-zinc-400 focus:outline-none max-h-40 px-1 leading-6"
          />

          <div className="flex items-center justify-between gap-2 pt-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  setShowQuickMenu((v) => !v);
                }}
                aria-label="Prompt ideas"
                className="w-9 h-9 rounded-full flex items-center justify-center text-zinc-300 hover:bg-white/10 hover:text-white transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <button
              type="submit"
              disabled={!canSend && !loading}
              aria-label={loading ? 'Generating response' : 'Send message'}
              className={`w-9 h-9 rounded-full flex items-center justify-center transition-all shrink-0 ${
                loading
                  ? 'bg-white text-[#171717]'
                  : canSend
                    ? 'bg-white text-[#171717] hover:bg-zinc-200 active:scale-95'
                    : 'bg-[#676767] text-[#212121] cursor-not-allowed'
              }`}
            >
              {loading ? <Square className="w-3.5 h-3.5 fill-current" /> : <ArrowUp className="w-4 h-4 stroke-[2.5]" />}
            </button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="relative flex-1 flex h-full min-h-0 bg-[#212121] text-[#ECECEC] overflow-hidden">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar (ChatGPT exact #171717 drawer) */}
      <aside
        className={`${
          sidebarOpen ? 'translate-x-0 lg:w-[260px]' : '-translate-x-full lg:translate-x-0 lg:w-0 lg:overflow-hidden'
        } fixed lg:static inset-y-0 left-0 z-40 w-[270px] bg-[#171717] border-r border-white/5 flex flex-col transition-all duration-200 shrink-0`}
      >
        <div className="h-12 px-3 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleNewChat}
            aria-label="New chat"
            className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
          >
            <SquarePen className="w-4 h-4" />
          </button>
        </div>

        <div className="px-2 pb-2">
          <button
            type="button"
            onClick={handleNewChat}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm text-[#ECECEC] hover:bg-white/10 transition-colors"
          >
            <Sparkles className="w-4 h-4 text-white shrink-0" />
            <span className="truncate font-medium">New chat</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-2 py-2 space-y-1">
          <div className="px-3 py-1.5 text-[11px] font-medium text-zinc-500">Recent</div>
          {threads.map((t) => {
            const isActive = t.id === activeThread?.id;
            return (
              <div
                key={t.id}
                className={`group flex items-center gap-1 rounded-xl px-2.5 py-2 text-sm transition-colors ${
                  isActive ? 'bg-[#212121] text-white' : 'text-zinc-300 hover:bg-white/5'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveThreadId(t.id);
                    if (window.innerWidth < 1024) setSidebarOpen(false);
                  }}
                  className="flex-1 min-w-0 text-left flex items-center gap-2"
                >
                  <MessageSquare className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                  <span className="truncate text-[13px]">{t.title || 'New chat'}</span>
                </button>
                {threads.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDeleteThread(t.id)}
                    aria-label="Delete chat"
                    className="opacity-70 lg:opacity-0 group-hover:opacity-100 p-1 rounded text-zinc-400 hover:text-red-300 transition-opacity shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="p-3 border-t border-white/5 flex items-center gap-2.5 shrink-0">
          <div className="w-8 h-8 rounded-full bg-[#E85D75] text-white text-xs font-semibold flex items-center justify-center shrink-0">
            {currentUser.displayName.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-medium text-[#ECECEC] truncate">{currentUser.displayName}</div>
            <div className="text-[11px] text-zinc-500 truncate">Vibes AI Member</div>
          </div>
        </div>
      </aside>

      {/* Main ChatGPT Canvas */}
      <div className="flex-1 flex flex-col min-w-0 h-full bg-[#212121]">
        {/* ChatGPT Top Model Header */}
        <div className="h-12 px-3 sm:px-4 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            {!sidebarOpen && (
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                aria-label="Open sidebar"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
              >
                <PanelLeft className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle history"
              className="lg:hidden w-9 h-9 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
            >
              {sidebarOpen ? <X className="w-4 h-4" /> : <PanelLeft className="w-4 h-4" />}
            </button>
            {!sidebarOpen && (
              <button
                type="button"
                onClick={handleNewChat}
                aria-label="New chat"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
              >
                <SquarePen className="w-4 h-4" />
              </button>
            )}
            <div className="px-2.5 py-1.5 rounded-xl hover:bg-white/5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#ECECEC] cursor-default select-none">
              <span>Vibes AI</span>
              <span className="text-zinc-400 font-normal">4</span>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
            </div>
          </div>

          <button
            type="button"
            onClick={handleNewChat}
            className="lg:hidden min-h-[36px] px-2.5 py-1 rounded-lg text-xs text-zinc-300 hover:bg-white/10 inline-flex items-center gap-1.5"
          >
            <SquarePen className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
        </div>

        {/* Empty Start Screen OR Active Conversation Stream */}
        {isEmpty ? (
          <div className="flex-1 overflow-y-auto px-4 flex flex-col items-center justify-center pb-12">
            <div className="w-full max-w-3xl space-y-6">
              <h1 className="text-2xl sm:text-[32px] font-semibold text-white text-center tracking-tight">
                What can I help with?
              </h1>

              {renderComposer(true)}

              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {STARTER_CHIPS.map(({ label, icon: Icon, color }) => (
                  <button
                    key={label}
                    type="button"
                    disabled={loading}
                    onClick={() => handleSend(label)}
                    className="min-h-[38px] px-3.5 py-2 rounded-full bg-[#212121] border border-white/10 hover:bg-[#2F2F2F] text-xs text-zinc-300 inline-flex items-center gap-2 transition-colors active:scale-[0.98]"
                  >
                    <Icon className={`w-3.5 h-3.5 ${color} shrink-0`} />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-4">
              <div className="max-w-3xl mx-auto space-y-7 pb-6">
                {messages.map((msg) => {
                  if (msg.role === 'user') {
                    return (
                      <div key={msg.id} className="flex justify-end">
                        <div className="max-w-[85%] sm:max-w-[75%] px-5 py-3 rounded-3xl bg-[#2F2F2F] text-[15px] text-[#ECECEC] leading-relaxed break-words">
                          {msg.content}
                        </div>
                      </div>
                    );
                  }

                  const feedback = feedbackMap[msg.id];
                  const res = msg.result;

                  return (
                    <div key={msg.id} className="flex items-start gap-3 sm:gap-4">
                      <div className="w-8 h-8 rounded-full border border-white/15 bg-[#171717] flex items-center justify-center shrink-0 mt-0.5">
                        <Sparkles className="w-4 h-4 text-white" />
                      </div>

                      <div className="flex-1 min-w-0 space-y-4">
                        {msg.error ? (
                          <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/30 text-sm text-red-200 break-words">
                            {msg.error}
                          </div>
                        ) : (
                          <div className="text-[15px] text-[#ECECEC] leading-7 whitespace-pre-wrap break-words">
                            {msg.content}
                          </div>
                        )}

                        {res && res.matchedMembers.length > 0 && (
                          <div className="space-y-3 pt-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-medium text-zinc-400">
                                {res.matchedMembers.length} Matching Reels &amp; Creators
                              </span>
                              <button
                                type="button"
                                onClick={() => handleStreamMatchedVideos(msg.queryText || msg.content, res)}
                                className="min-h-[38px] px-4 py-2 rounded-full bg-white text-[#171717] hover:bg-zinc-200 text-xs font-semibold inline-flex items-center gap-2 transition-colors active:scale-[0.97]"
                              >
                                <Play className="w-3.5 h-3.5 fill-current" />
                                <span>Show Their Videos in Feed</span>
                              </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              {res.matchedMembers.map(({ profile, reason }) => (
                                <button
                                  key={profile.id}
                                  type="button"
                                  onClick={() => onOpenProfile(profile.id)}
                                  className="text-left p-3 rounded-2xl bg-[#2A2A2E] border border-white/10 hover:border-white/25 flex gap-3 items-start transition-colors"
                                >
                                  <div className="w-12 h-14 rounded-xl overflow-hidden shrink-0 border border-white/10">
                                    <MemberMedia
                                      src={profile.photos[0]}
                                      alt={profile.displayName}
                                      initials={profile.displayName.slice(0, 2).toUpperCase()}
                                      accentColor={profile.avatarColor}
                                    />
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="text-sm font-semibold text-white truncate">
                                      {profile.displayName}, {profile.age}
                                    </div>
                                    <div className="text-[11px] text-zinc-400 truncate">
                                      {profile.approximateArea} · ~{profile.approximateDistanceKm} km
                                    </div>
                                    <p className="text-xs text-zinc-300 mt-1 line-clamp-2 break-words">{reason}</p>
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {res &&
                          (res.dateIdeas.length > 0 ||
                            res.matchedEvents.length > 0 ||
                            res.matchedCommunities.length > 0 ||
                            res.matchedListings.length > 0) && (
                            <div className="rounded-2xl bg-[#1A1A1D] border border-white/10 p-4 space-y-3 text-xs">
                              {res.dateIdeas.length > 0 && (
                                <div className="space-y-1">
                                  <div className="font-semibold text-zinc-300 flex items-center gap-1.5">
                                    <Compass className="w-3.5 h-3.5 text-amber-400" />
                                    <span>Date Ideas</span>
                                  </div>
                                  {res.dateIdeas.map((idea, idx) => (
                                    <div key={idx} className="text-zinc-300 pl-5">
                                      • {idea}
                                    </div>
                                  ))}
                                </div>
                              )}

                              {res.matchedEvents.length > 0 && (
                                <div className="space-y-1">
                                  <div className="font-semibold text-zinc-300 flex items-center gap-1.5">
                                    <Calendar className="w-3.5 h-3.5 text-rose-400" />
                                    <span>Events</span>
                                  </div>
                                  {res.matchedEvents.map((ev) => (
                                    <div key={ev.id} className="text-zinc-300 pl-5">
                                      {ev.title} — {ev.locationArea} ({ev.priceLabel})
                                    </div>
                                  ))}
                                </div>
                              )}

                              {res.matchedCommunities.length > 0 && (
                                <div className="space-y-1">
                                  <div className="font-semibold text-zinc-300 flex items-center gap-1.5">
                                    <Users className="w-3.5 h-3.5 text-sky-400" />
                                    <span>Communities</span>
                                  </div>
                                  <div className="text-zinc-300 pl-5">
                                    {res.matchedCommunities.map((c) => c.name).join(' · ')}
                                  </div>
                                </div>
                              )}

                              {res.matchedListings.length > 0 && (
                                <div className="space-y-1.5">
                                  <div className="font-semibold text-zinc-300 flex items-center gap-1.5">
                                    <Store className="w-3.5 h-3.5 text-amber-400" />
                                    <span>Date Planners &amp; Services</span>
                                  </div>
                                  <div className="space-y-1.5 pl-1">
                                    {res.matchedListings.map((l) => (
                                      <button
                                        key={l.id}
                                        type="button"
                                        onClick={onNavigateMarketplace}
                                        className="block w-full text-left p-2.5 rounded-xl bg-[#26262B] hover:border-white/25 border border-transparent text-zinc-200 transition-colors"
                                      >
                                        <span className="font-semibold text-white">{l.title}</span> ·{' '}
                                        <span className="font-mono-num text-amber-300">R{l.priceZar}</span>
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}

                        {/* ChatGPT Message Action Bar */}
                        {!msg.error && (
                          <div className="flex items-center gap-1 text-zinc-400 pt-0.5">
                            <button
                              type="button"
                              onClick={() => handleCopy(msg.id, msg.content)}
                              aria-label="Copy response"
                              className="p-1.5 rounded-lg hover:bg-white/10 hover:text-white transition-colors"
                            >
                              {copiedId === msg.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setFeedbackMap((prev) => ({
                                  ...prev,
                                  [msg.id]: prev[msg.id] === 'up' ? 'down' : 'up',
                                }))
                              }
                              aria-label="Good response"
                              className={`p-1.5 rounded-lg hover:bg-white/10 transition-colors ${
                                feedback === 'up' ? 'text-white' : 'hover:text-white'
                              }`}
                            >
                              <ThumbsUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setFeedbackMap((prev) => ({
                                  ...prev,
                                  [msg.id]: 'down',
                                }))
                              }
                              aria-label="Bad response"
                              className={`p-1.5 rounded-lg hover:bg-white/10 transition-colors ${
                                feedback === 'down' ? 'text-white' : 'hover:text-white'
                              }`}
                            >
                              <ThumbsDown className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {loading && (
                  <div className="flex items-start gap-3 sm:gap-4">
                    <div className="w-8 h-8 rounded-full border border-white/15 bg-[#171717] flex items-center justify-center shrink-0">
                      <Sparkles className="w-4 h-4 text-white" />
                    </div>
                    <div className="pt-2.5 flex items-center gap-2">
                      <span className="w-3 h-3 rounded-full bg-white animate-pulse" />
                    </div>
                  </div>
                )}

                <div ref={endRef} />
              </div>
            </div>

            {/* Bottom-pinned ChatGPT Composer */}
            <div className="px-3 sm:px-6 pb-3 pt-1 shrink-0 bg-[#212121]">
              {renderComposer(false)}
              <p className="text-[11px] text-zinc-500 text-center mt-2">
                Vibes AI matches 18+ video feeds, creators, events, and date planners.
              </p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
