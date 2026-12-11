import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CalendarHeart,
  ChevronDown,
  ChevronUp,
  Heart,
  MessageCircle,
  Plus,
  Sparkles,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { api, type VideoFeedItem } from '../lib/api';
import { triggerHaptic } from '../lib/haptics';
import type { PublicProfile, UserAccount } from '../types/vibes';
import { MemberMedia } from './MemberMedia';
import { PWAInstallButton } from './PWAInstallButton';
import { ReelVideoPlayer } from './ReelVideoPlayer';

interface VideoFeedViewProps {
  currentUser: UserAccount;
  aiFilter: { query: string; memberIds: string[]; reasonMap: Record<string, string> } | null;
  onClearAiFilter: () => void;
  onOpenAiPopup: () => void;
  onOpenProfile: (profileId: string) => void;
  onOpenMessages: (matchId?: string) => void;
  onOpenPlanDate: (matchId: string, partnerName: string) => void;
  onUserRefresh: () => void;
}

type VideoFeedTab = 'for_you' | 'following';

const VIDEO_FEED_TABS: Array<{ key: VideoFeedTab; label: string }> = [
  { key: 'for_you', label: 'For You' },
  { key: 'following', label: 'Following' },
];

export function VideoFeedView({
  currentUser,
  aiFilter,
  onClearAiFilter,
  onOpenAiPopup,
  onOpenProfile,
  onOpenMessages,
  onOpenPlanDate,
  onUserRefresh,
}: VideoFeedViewProps) {
  const [tab, setTab] = useState<VideoFeedTab>('for_you');
  const [items, setItems] = useState<VideoFeedItem[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [matchPopup, setMatchPopup] = useState<{ matchId: string; partner: PublicProfile } | null>(null);

  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getVideoFeed(tab, aiFilter?.memberIds);
      setItems(res.items);
      setActiveIndex(0);
      scrollerRef.current?.scrollTo({ top: 0 });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load video feed.');
    } finally {
      setLoading(false);
    }
  }, [tab, aiFilter]);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  const scrollToIndex = useCallback(
    (nextIndex: number) => {
      const clamped = Math.max(0, Math.min(items.length - 1, nextIndex));
      const container = scrollerRef.current;
      if (container) {
        container.scrollTo({
          top: clamped * container.clientHeight,
          behavior: 'smooth',
        });
      }
      setActiveIndex(clamped);
    },
    [items.length]
  );

  // Observe settled slide without triggering React re-renders mid-swipe
  useEffect(() => {
    const container = scrollerRef.current;
    if (!container || items.length === 0) return;

    const slides = Array.from(container.querySelectorAll<HTMLElement>('[data-reel-index]'));
    if (slides.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.65) {
            const idxAttr = entry.target.getAttribute('data-reel-index');
            const idx = idxAttr ? Number(idxAttr) : 0;
            if (!Number.isNaN(idx)) {
              setActiveIndex((prev) => {
                if (prev !== idx) triggerHaptic('light');
                return idx;
              });
            }
          }
        }
      },
      { root: container, threshold: 0.65 }
    );

    for (const slide of slides) observer.observe(slide);
    return () => observer.disconnect();
  }, [items]);

  // Keyboard arrow navigation
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        scrollToIndex(activeIndex - 1);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, scrollToIndex]);

  async function handleLikeVideo(videoId: string, onlyIfUnliked = false) {
    const targetItem = items.find((item) => item.video.id === videoId);
    if (!targetItem) return;
    if (onlyIfUnliked && targetItem.video.likeUserIds.includes(currentUser.id)) return;
    triggerHaptic('medium');
    try {
      const res = await api.toggleVideoLike(videoId);
      setItems((prev) =>
        prev.map((item) =>
          item.video.id === videoId ? { ...item, video: { ...item.video, likeUserIds: res.likeUserIds } } : item
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not like video.');
    }
  }

  async function handleConnectCreator(author: PublicProfile) {
    if (author.id === currentUser.id) return;
    triggerHaptic('medium');
    setError('');
    try {
      const res = await api.discoverAction({
        targetUserId: author.id,
        action: 'connect',
        source: aiFilter ? 'ai_assistant' : 'discover',
      });
      if (res.matched && res.match && res.partner) {
        setMatchPopup({ matchId: res.match.id, partner: res.partner });
      } else {
        setToast(`Connection interest sent to ${author.displayName}.`);
        window.setTimeout(() => setToast(''), 3500);
      }
      onUserRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send connection.');
    }
  }

  async function handleFollowCreator(authorId: string) {
    if (authorId === currentUser.id) return;
    triggerHaptic('light');
    try {
      await api.toggleFollow(authorId);
      onUserRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update follow state.');
    }
  }

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* Native Mobile-First Reel Filter & AI Discovery Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1 p-1 bg-[#121216] border border-white/10 rounded-xl">
          {VIDEO_FEED_TABS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setTab(key);
              }}
              className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 active:scale-[0.97] ${
                tab === key ? 'bg-[#E85D75] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {aiFilter && (
            <div className="px-3 py-2 rounded-xl bg-[#E85D75]/15 border border-[#E85D75]/40 text-xs text-white flex items-center gap-2">
              <Sparkles className="w-3.5 h-3.5 text-[#E85D75]" />
              <span className="max-w-[160px] sm:max-w-[200px] truncate">AI: “{aiFilter.query}”</span>
              <button
                type="button"
                onClick={onClearAiFilter}
                aria-label="Clear AI filter"
                className="text-zinc-300 hover:text-white ml-1"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              onOpenAiPopup();
            }}
            className="min-h-[44px] px-3.5 sm:px-4 py-2 rounded-xl bg-[#121216] border border-[#E85D75]/50 hover:border-[#E85D75] text-xs font-semibold text-white inline-flex items-center gap-2 transition-colors active:scale-[0.97] whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 text-[#E85D75]" />
            <span className="hidden xs:inline sm:inline">Ask AI what you’re looking for</span>
            <span className="sm:hidden">AI Match</span>
          </button>

          <PWAInstallButton compact />
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">{error}</div>
      )}
      {toast && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
          {toast}
        </div>
      )}

      {loading ? (
        <div className="h-[calc(100dvh-11.5rem)] sm:h-[74vh] max-w-[440px] mx-auto rounded-2xl sm:rounded-3xl bg-[#121216] border border-white/10 animate-pulse" />
      ) : items.length === 0 ? (
        <div className="max-w-lg mx-auto p-12 rounded-3xl bg-[#121216] border border-white/10 text-center space-y-4">
          <h2 className="font-display text-2xl text-white">
            {tab === 'following' && !aiFilter ? 'Your Following feed is quiet' : 'No videos match this filter yet'}
          </h2>
          <p className="text-sm text-zinc-400">
            {tab === 'following' && !aiFilter
              ? 'Follow creators in For You or tell Vibes AI what kind of content you want to watch.'
              : 'Clear your AI filter or switch to For You for personalized videos tailored to your interests.'}
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            {aiFilter && (
              <button
                type="button"
                onClick={onClearAiFilter}
                className="px-4 py-2.5 rounded-xl bg-[#E85D75] text-white text-xs font-semibold"
              >
                Show All Videos
              </button>
            )}
            {tab === 'following' && (
              <button
                type="button"
                onClick={() => setTab('for_you')}
                className="px-4 py-2.5 rounded-xl bg-[#E85D75] text-white text-xs font-semibold"
              >
                Explore For You
              </button>
            )}
            <button
              type="button"
              onClick={onOpenAiPopup}
              className="px-4 py-2.5 rounded-xl bg-[#1A1A20] border border-white/15 text-xs text-white font-semibold"
            >
              Ask Vibes AI
            </button>
          </div>
        </div>
      ) : (
        /* Native Swipeable Vertical Scroll-Snap Reel Stage — Full-bleed on mobile, centered 9:16 stage on desktop */
        <div className="flex items-center justify-center gap-4 -mx-4 sm:mx-0">
          <div
            ref={scrollerRef}
            className="w-full sm:max-w-[440px] h-[calc(100dvh-11rem)] sm:h-[75dvh] min-h-[360px] sm:min-h-[540px] max-h-[780px] overflow-y-auto overscroll-y-contain touch-pan-y snap-y snap-mandatory no-scrollbar sm:rounded-3xl sm:border sm:border-white/15 bg-[#09090B]"
          >
            {items.map((item, idx) => {
              const isLiked = item.video.likeUserIds.includes(currentUser.id);
              const isFollowing = currentUser.followingUserIds.includes(item.author.id);
              const aiMatchReason = aiFilter ? aiFilter.reasonMap[item.author.id] : undefined;
              const isActive = idx === activeIndex;

              return (
                <div
                  key={item.video.id}
                  data-reel-index={idx}
                  className="relative w-full h-full snap-start snap-always shrink-0 overflow-hidden"
                >
                  <ReelVideoPlayer
                    video={item.video}
                    authorName={item.author.displayName}
                    isActive={isActive}
                    muted={muted}
                    onToggleMute={() => setMuted((m) => !m)}
                    onDoubleTapLike={() => handleLikeVideo(item.video.id, true)}
                  />

                  {/* Top Left Video Counter / AI Match Context */}
                  <div className="pointer-events-none absolute top-4 left-4 right-28 z-20 space-y-1.5">
                    <div className="text-xs font-medium text-zinc-200 drop-shadow">
                      <span className="font-mono-num">
                        {idx + 1}/{items.length}
                      </span>{' '}
                      · {item.video.communityName}
                    </div>
                    {aiMatchReason && (
                      <div className="text-[11px] text-[#D99B52] bg-black/65 backdrop-blur-md px-2.5 py-1 rounded-lg inline-block">
                        AI match: {aiMatchReason}
                      </div>
                    )}
                  </div>

                  {/* Right-Side TikTok Action Rail */}
                  <div className="absolute right-3 bottom-20 z-20 flex flex-col items-center gap-4">
                    {/* Creator Avatar -> ONLY way to open their profile */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          onOpenProfile(item.author.id);
                        }}
                        aria-label={`Open ${item.author.displayName} profile`}
                        className="w-12 h-12 rounded-full overflow-hidden border-2 border-white block active:scale-95 transition-transform"
                      >
                        <MemberMedia
                          src={item.author.photos[0]}
                          alt={item.author.displayName}
                          initials={item.author.displayName.slice(0, 2).toUpperCase()}
                          accentColor={item.author.avatarColor}
                        />
                      </button>
                      {item.author.id !== currentUser.id && (
                        <button
                          type="button"
                          onClick={() => handleFollowCreator(item.author.id)}
                          aria-label="Follow creator"
                          className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-6 h-6 rounded-full bg-[#E85D75] text-white flex items-center justify-center border border-[#09090B]"
                        >
                          {isFollowing ? <UserCheck className="w-3 h-3" /> : <Plus className="w-3.5 h-3.5" />}
                        </button>
                      )}
                    </div>

                    {/* Like Video */}
                    <button
                      type="button"
                      onClick={() => handleLikeVideo(item.video.id)}
                      className="flex flex-col items-center gap-1 min-w-[44px] active:scale-90 transition-transform"
                    >
                      <div
                        className={`w-11 h-11 rounded-full bg-black/55 backdrop-blur-md border border-white/15 flex items-center justify-center transition-colors ${
                          isLiked ? 'text-[#E85D75]' : 'text-white'
                        }`}
                      >
                        <Heart className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} />
                      </div>
                      <span className="text-[11px] font-mono-num text-white">{item.video.likeUserIds.length}</span>
                    </button>

                    {/* Connect / Dating Match */}
                    {item.author.id !== currentUser.id && (
                      <button
                        type="button"
                        onClick={() => handleConnectCreator(item.author)}
                        className="flex flex-col items-center gap-1 min-w-[44px] active:scale-90 transition-transform"
                      >
                        <div className="w-11 h-11 rounded-full bg-[#E85D75] text-white flex items-center justify-center shadow-lg">
                          <MessageCircle className="w-5 h-5" />
                        </div>
                        <span className="text-[11px] text-white font-medium">Connect</span>
                      </button>
                    )}

                    {/* Profile Icon -> Opens Full Profile (hobbies, interests, university, other social videos) */}
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        onOpenProfile(item.author.id);
                      }}
                      className="flex flex-col items-center gap-1 min-w-[44px] active:scale-90 transition-transform"
                    >
                      <div className="w-11 h-11 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-white flex items-center justify-center">
                        <User className="w-5 h-5" />
                      </div>
                      <span className="text-[11px] text-white font-medium">Profile</span>
                    </button>
                  </div>

                  {/* Bottom Overlay: Video Title & Caption only */}
                  <div className="absolute left-4 right-20 bottom-6 z-20 space-y-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        onOpenProfile(item.author.id);
                      }}
                      className="text-left text-sm font-semibold text-white hover:text-[#E85D75] transition-colors"
                    >
                      @{item.author.displayName}
                    </button>
                    <div className="font-display text-xl text-white leading-snug">{item.video.title}</div>
                    <p className="text-xs text-zinc-200 leading-relaxed line-clamp-2">{item.video.caption}</p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop / Tablet Vertical Reel Switcher */}
          <div className="hidden sm:flex flex-col items-center gap-3">
            <button
              type="button"
              disabled={activeIndex === 0}
              onClick={() => scrollToIndex(activeIndex - 1)}
              aria-label="Previous video"
              className="w-12 h-12 rounded-full bg-[#121216] border border-white/15 hover:border-white/35 text-white flex items-center justify-center disabled:opacity-30 transition-colors active:scale-95"
            >
              <ChevronUp className="w-5 h-5" />
            </button>
            <span className="text-xs font-mono-num text-zinc-400">
              {activeIndex + 1}/{items.length}
            </span>
            <button
              type="button"
              disabled={activeIndex >= items.length - 1}
              onClick={() => scrollToIndex(activeIndex + 1)}
              aria-label="Next video"
              className="w-12 h-12 rounded-full bg-[#121216] border border-white/15 hover:border-white/35 text-white flex items-center justify-center disabled:opacity-30 transition-colors active:scale-95"
            >
              <ChevronDown className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* Mutual Match Popup */}
      {matchPopup && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md bg-[#121216] border border-[#E85D75]/40 rounded-t-3xl sm:rounded-3xl p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center space-y-5">
            <div className="w-10 h-1 rounded-full bg-zinc-700 mx-auto sm:hidden" aria-hidden="true" />
            <div className="w-16 h-16 mx-auto rounded-full bg-[#E85D75]/15 border border-[#E85D75]/40 flex items-center justify-center">
              <Heart className="w-8 h-8 text-[#E85D75] fill-current" />
            </div>
            <div>
              <div className="text-xs text-[#D99B52] font-medium mb-1">Mutual Connection</div>
              <h3 className="font-display text-3xl text-white">You and {matchPopup.partner.displayName} matched</h3>
              <p className="text-sm text-zinc-400 mt-2">
                Message directly or hire a Vibes date planner to turn this match into a real-world experience.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  const id = matchPopup.matchId;
                  setMatchPopup(null);
                  onOpenMessages(id);
                }}
                className="min-h-[48px] px-4 py-3 rounded-xl bg-white text-[#09090B] text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Message Now</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = matchPopup.matchId;
                  const name = matchPopup.partner.displayName;
                  setMatchPopup(null);
                  onOpenPlanDate(id, name);
                }}
                className="min-h-[48px] px-4 py-3 rounded-xl bg-[#E85D75] text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
              >
                <CalendarHeart className="w-4 h-4" />
                <span>Plan Our Date</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setMatchPopup(null)}
              className="text-xs text-zinc-500 hover:text-zinc-300"
            >
              Keep watching videos
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
