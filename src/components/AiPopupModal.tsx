import { useState } from 'react';
import { Calendar, Compass, Play, Send, Sparkles, Store, Users, X } from 'lucide-react';
import { api, type AiDiscoverResult } from '../lib/api';
import { MemberMedia } from './MemberMedia';

interface AiPopupModalProps {
  open: boolean;
  onClose: () => void;
  onApplyVideoFilter: (query: string, memberIds: string[], reasonMap: Record<string, string>) => void;
  onOpenProfile: (profileId: string) => void;
  onNavigateMarketplace: () => void;
}

const QUICK_PROMPTS = [
  'Find women near me into film, art, or coffee',
  'People who love fitness and sunrise hikes',
  'People interested in entrepreneurship and music',
  'Find someone looking for casual dating nearby',
  'What is happening around Cape Town this weekend?',
  'Help me find a date planner for a sunset picnic',
];

export function AiPopupModal({
  open,
  onClose,
  onApplyVideoFilter,
  onOpenProfile,
  onNavigateMarketplace,
}: AiPopupModalProps) {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lastQuery, setLastQuery] = useState('');
  const [result, setResult] = useState<AiDiscoverResult | null>(null);

  if (!open) return null;

  async function handleSearch(queryText: string) {
    const clean = queryText.trim();
    if (!clean || loading) return;
    setLoading(true);
    setError('');
    setLastQuery(clean);
    try {
      const res = await api.aiDiscover(clean);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI discovery.');
    } finally {
      setLoading(false);
    }
  }

  function handleStreamMatchedVideos() {
    if (!result) return;
    const memberIds = result.matchedMembers.map((m) => m.profile.id);
    const reasonMap: Record<string, string> = {};
    for (const item of result.matchedMembers) {
      reasonMap[item.profile.id] = item.reason;
    }
    onApplyVideoFilter(lastQuery, memberIds, reasonMap);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-2xl bg-[#121216] border-t sm:border border-white/15 rounded-t-3xl sm:rounded-3xl overflow-hidden sm:my-auto max-h-[90dvh] flex flex-col pb-safe">
        <div className="w-10 h-1 rounded-full bg-zinc-700 mx-auto mt-2.5 sm:hidden shrink-0" aria-hidden="true" />
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-[#E85D75]" />
            <div>
              <h2 className="font-display text-xl text-white">Tell Vibes AI What You Want</h2>
              <p className="text-xs text-zinc-400">
                Tell Vibes AI what content or people you want — your feed updates with matching reels and creators
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI popup"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-zinc-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Input box */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSearch(prompt);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              autoFocus
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. Live music reels, sunrise hikes, or creators into 35mm film..."
              className="flex-1 px-4 py-3 rounded-xl bg-[#1A1A20] border border-white/15 text-sm text-white focus:outline-none focus:border-[#E85D75]"
            />
            <button
              type="submit"
              disabled={loading || !prompt.trim()}
              className="min-h-[44px] px-5 rounded-xl bg-[#E85D75] disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>{loading ? 'Searching...' : 'Find'}</span>
            </button>
          </form>

          {/* Quick prompts */}
          <div className="flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => {
                  setPrompt(q);
                  handleSearch(q);
                }}
                className="px-3 py-1.5 rounded-lg bg-[#1A1A20] border border-white/10 hover:border-[#E85D75]/60 text-xs text-zinc-300 transition-colors"
              >
                {q}
              </button>
            ))}
          </div>

          {loading && (
            <div className="p-5 rounded-2xl bg-[#1A1A20] border border-white/10 text-xs text-zinc-400 animate-pulse">
              Matching 18+ video profiles, communities, and local events...
            </div>
          )}

          {error && (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">{error}</div>
          )}

          {result && (
            <div className="space-y-5 border-t border-white/10 pt-5">
              <p className="text-sm text-zinc-100 leading-relaxed">{result.reply}</p>

              {/* Action CTA to immediately stream matched contacts in the TikTok video feed */}
              {result.matchedMembers.length > 0 && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-zinc-400">
                      {result.matchedMembers.length} Matching Contacts Found
                    </span>
                    <button
                      type="button"
                      onClick={handleStreamMatchedVideos}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#E85D75] hover:bg-[#d64c64] text-white text-xs font-semibold inline-flex items-center gap-2"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>Show Their Videos in Feed</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {result.matchedMembers.map(({ profile, reason }) => (
                      <button
                        key={profile.id}
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenProfile(profile.id);
                        }}
                        className="text-left p-3 rounded-2xl bg-[#1A1A20] border border-white/10 hover:border-[#E85D75]/60 flex gap-3 items-start transition-colors"
                      >
                        <div className="w-14 h-16 rounded-xl overflow-hidden shrink-0 border border-white/10">
                          <MemberMedia
                            src={profile.photos[0]}
                            alt={profile.displayName}
                            initials={profile.displayName.slice(0, 2).toUpperCase()}
                            accentColor={profile.avatarColor}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white">
                            {profile.displayName}, {profile.age}
                          </div>
                          <div className="text-[11px] text-zinc-400 truncate">
                            {profile.universityName} · ~{profile.approximateDistanceKm} km
                          </div>
                          <p className="text-xs text-zinc-300 mt-1 line-clamp-2">{reason}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Communities, Events & Planners */}
              {(result.matchedCommunities.length > 0 ||
                result.matchedEvents.length > 0 ||
                result.matchedListings.length > 0 ||
                result.dateIdeas.length > 0) && (
                <div className="space-y-3 border-t border-white/10 pt-4 text-xs">
                  {result.dateIdeas.length > 0 && (
                    <div className="space-y-1">
                      <div className="font-semibold text-zinc-400 flex items-center gap-1.5">
                        <Compass className="w-3.5 h-3.5 text-[#D99B52]" />
                        <span>Date Ideas</span>
                      </div>
                      {result.dateIdeas.map((idea, idx) => (
                        <div key={idx} className="text-zinc-200">
                          · {idea}
                        </div>
                      ))}
                    </div>
                  )}

                  {result.matchedEvents.length > 0 && (
                    <div className="space-y-1">
                      <div className="font-semibold text-zinc-400 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#E85D75]" />
                        <span>Campus Events</span>
                      </div>
                      {result.matchedEvents.map((ev) => (
                        <div key={ev.id} className="text-zinc-200">
                          {ev.title} — {ev.locationArea} ({ev.priceLabel})
                        </div>
                      ))}
                    </div>
                  )}

                  {result.matchedCommunities.length > 0 && (
                    <div className="space-y-1">
                      <div className="font-semibold text-zinc-400 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5" />
                        <span>Communities</span>
                      </div>
                      <div className="text-zinc-200">
                        {result.matchedCommunities.map((c) => c.name).join(' · ')}
                      </div>
                    </div>
                  )}

                  {result.matchedListings.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="font-semibold text-zinc-400 flex items-center gap-1.5">
                        <Store className="w-3.5 h-3.5 text-[#D99B52]" />
                        <span>Date Planners & Services</span>
                      </div>
                      {result.matchedListings.map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => {
                            onClose();
                            onNavigateMarketplace();
                          }}
                          className="block w-full text-left p-2.5 rounded-xl bg-[#1A1A20] hover:border-[#D99B52]/40 border border-transparent text-zinc-200"
                        >
                          <span className="font-semibold text-white">{l.title}</span> ·{' '}
                          <span className="font-mono-num text-[#D99B52]">R{l.priceZar}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {result.sponsoredRecommendation && (
                <div className="p-3.5 rounded-xl bg-[#17151C] border border-[#D99B52]/30 text-xs">
                  <div className="text-[#D99B52] font-semibold">
                    Sponsored · {result.sponsoredRecommendation.businessName}
                  </div>
                  <div className="text-white font-semibold mt-0.5">{result.sponsoredRecommendation.headline}</div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
