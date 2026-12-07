import { useState } from 'react';
import { Calendar, Compass, ExternalLink, Heart, MapPin, Send, Sparkles, Store, Users } from 'lucide-react';
import { api, type AiDiscoverResult } from '../lib/api';
import { INTENTION_LABELS, MARKETPLACE_CATEGORY_LABELS } from '../lib/constants';
import { MemberMedia } from './MemberMedia';

interface AiAssistantViewProps {
  onNavigateMarketplace: () => void;
  onUserRefresh: () => void;
}

const EXAMPLE_PROMPTS = [
  'Find women near me interested in casual dating',
  'Find someone who enjoys fitness and going out',
  'Show me students interested in entrepreneurship',
  'What is happening around my university this weekend?',
  'Help me organise a memorable first date and find a date planner',
  'I am looking for a friends-with-benefits arrangement',
];

interface ConversationTurn {
  id: string;
  query: string;
  result?: AiDiscoverResult;
  error?: string;
}

export function AiAssistantView({ onNavigateMarketplace, onUserRefresh }: AiAssistantViewProps) {
  const [prompt, setPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [turns, setTurns] = useState<ConversationTurn[]>([]);
  const [connectFeedback, setConnectFeedback] = useState<Record<string, string>>({});

  async function handleAsk(queryText: string) {
    const clean = queryText.trim();
    if (!clean || loading) return;
    setPrompt('');
    setLoading(true);
    const turnId = `t_${Date.now()}`;
    setTurns((prev) => [...prev, { id: turnId, query: clean }]);
    try {
      const result = await api.aiDiscover(clean);
      setTurns((prev) => prev.map((t) => (t.id === turnId ? { ...t, result } : t)));
    } catch (err) {
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turnId
            ? { ...t, error: err instanceof Error ? err.message : 'Unable to process AI discovery.' }
            : t
        )
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleConnectMember(memberId: string) {
    try {
      const res = await api.discoverAction({
        targetUserId: memberId,
        action: 'connect',
        source: 'ai_assistant',
      });
      setConnectFeedback((prev) => ({
        ...prev,
        [memberId]: res.matched ? 'Matched! Open Messages to chat.' : 'Discreet connection request sent.',
      }));
      onUserRefresh();
    } catch (err) {
      setConnectFeedback((prev) => ({
        ...prev,
        [memberId]: err instanceof Error ? err.message : 'Could not connect.',
      }));
    }
  }

  return (
    <div className="space-y-6">
      <div className="border-b border-white/10 pb-5">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white tracking-tight">
          AI Discovery Concierge
        </h1>
        <p className="text-sm text-zinc-400 mt-1.5">
          Describe who you want to meet, weekend campus plans, or date ideas — grounded strictly in verified platform
          members and real listings
        </p>
      </div>

      {/* Prompt starters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {EXAMPLE_PROMPTS.map((sample) => (
          <button
            key={sample}
            type="button"
            disabled={loading}
            onClick={() => handleAsk(sample)}
            className="text-left px-4 py-3 rounded-xl bg-[#121216] border border-white/10 hover:border-[#E85D75]/60 text-xs text-zinc-200 transition-colors min-h-[48px]"
          >
            “{sample}”
          </button>
        ))}
      </div>

      {/* Conversation stream */}
      <div className="space-y-6">
        {turns.length === 0 && (
          <div className="p-10 rounded-3xl bg-[#121216] border border-white/10 text-center space-y-3">
            <Sparkles className="w-7 h-7 text-[#D99B52] mx-auto" />
            <h3 className="font-display text-2xl text-white">Ask naturally, discover authentically</h3>
            <p className="text-sm text-zinc-400 max-w-lg mx-auto leading-relaxed">
              The assistant enforces every member’s age verification, discovery opt-in, blocklist, and visibility
              preferences — returning only real profiles, communities, events, and verified date planners.
            </p>
          </div>
        )}

        {turns.map((turn) => (
          <div key={turn.id} className="space-y-4">
            <div className="flex justify-end">
              <div className="max-w-xl px-4 py-3 rounded-2xl bg-[#E85D75] text-white text-sm font-medium">
                {turn.query}
              </div>
            </div>

            {!turn.result && !turn.error && (
              <div className="p-5 rounded-2xl bg-[#121216] border border-white/10 text-xs text-zinc-400 animate-pulse">
                Searching verified campus profiles, communities, events, and date planners...
              </div>
            )}

            {turn.error && (
              <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">
                {turn.error}
              </div>
            )}

            {turn.result && (
              <div className="p-6 rounded-3xl bg-[#121216] border border-white/10 space-y-6">
                <p className="text-base text-zinc-100 leading-relaxed">{turn.result.reply}</p>

                {/* Matched Members */}
                {turn.result.matchedMembers.length > 0 && (
                  <div className="space-y-3">
                    <div className="text-xs font-semibold text-zinc-400">Verified Member Matches</div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {turn.result.matchedMembers.map(({ profile, reason }) => (
                        <div
                          key={profile.id}
                          className="p-4 rounded-2xl bg-[#1A1A20] border border-white/10 flex gap-4 items-start"
                        >
                          <div className="w-20 h-24 rounded-xl overflow-hidden shrink-0 border border-white/10">
                            <MemberMedia
                              src={profile.photos[0]}
                              alt={profile.displayName}
                              initials={profile.displayName.slice(0, 2).toUpperCase()}
                              accentColor={profile.avatarColor}
                            />
                          </div>
                          <div className="flex-1 min-w-0 space-y-1.5">
                            <div className="text-sm font-semibold text-white">
                              {profile.displayName}, <span className="font-mono-num">{profile.age}</span>
                            </div>
                            <div className="text-xs text-zinc-400">
                              {profile.universityName} · ~{profile.approximateDistanceKm} km
                            </div>
                            <p className="text-xs text-zinc-300 leading-relaxed">{reason}</p>
                            {profile.visibleIntentions.length > 0 && (
                              <div className="text-[11px] text-[#D99B52]">
                                {profile.visibleIntentions.map((i) => INTENTION_LABELS[i]).join(' · ')}
                              </div>
                            )}
                            <div className="pt-1 flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleConnectMember(profile.id)}
                                className="px-3 py-1.5 rounded-lg bg-[#E85D75] text-white text-xs font-semibold inline-flex items-center gap-1"
                              >
                                <Heart className="w-3.5 h-3.5" />
                                <span>Connect</span>
                              </button>
                              {connectFeedback[profile.id] && (
                                <span className="text-[11px] text-emerald-300">{connectFeedback[profile.id]}</span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Date Ideas */}
                {turn.result.dateIdeas.length > 0 && (
                  <div className="space-y-2 border-t border-white/10 pt-4">
                    <div className="text-xs font-semibold text-zinc-400 flex items-center gap-1.5">
                      <Compass className="w-3.5 h-3.5 text-[#D99B52]" />
                      <span>Curated Date Suggestions</span>
                    </div>
                    <ul className="space-y-1.5 text-sm text-zinc-200">
                      {turn.result.dateIdeas.map((idea, idx) => (
                        <li key={idx}>· {idea}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Communities, Events & Marketplace Results */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 border-t border-white/10 pt-4">
                  {turn.result.matchedCommunities.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-zinc-400 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5" />
                        <span>Communities</span>
                      </div>
                      {turn.result.matchedCommunities.map((c) => (
                        <div key={c.id} className="p-3 rounded-xl bg-[#1A1A20] text-xs">
                          <div className="font-semibold text-white">{c.name}</div>
                          <div className="text-zinc-400 mt-0.5">{c.description}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {turn.result.matchedEvents.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-zinc-400 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>Campus Events</span>
                      </div>
                      {turn.result.matchedEvents.map((ev) => (
                        <div key={ev.id} className="p-3 rounded-xl bg-[#1A1A20] text-xs space-y-0.5">
                          <div className="font-semibold text-white">{ev.title}</div>
                          <div className="text-zinc-400 flex items-center gap-1">
                            <MapPin className="w-3 h-3" />
                            <span>
                              {ev.locationArea} · {ev.priceLabel}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {turn.result.matchedListings.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-zinc-400 flex items-center gap-1.5">
                        <Store className="w-3.5 h-3.5" />
                        <span>Marketplace & Planners</span>
                      </div>
                      {turn.result.matchedListings.map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={onNavigateMarketplace}
                          className="w-full text-left p-3 rounded-xl bg-[#1A1A20] hover:border-[#D99B52]/50 border border-transparent text-xs space-y-0.5"
                        >
                          <div className="font-semibold text-white">{l.title}</div>
                          <div className="text-[#D99B52] font-mono-num">
                            R{l.priceZar} · {MARKETPLACE_CATEGORY_LABELS[l.category]}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Clearly Labelled Sponsored AI Recommendation */}
                {turn.result.sponsoredRecommendation && (
                  <div className="p-4 rounded-2xl bg-[#17151C] border border-[#D99B52]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-semibold text-[#D99B52]">
                        Sponsored Recommendation · {turn.result.sponsoredRecommendation.businessName}
                      </div>
                      <div className="text-sm font-semibold text-white mt-0.5">
                        {turn.result.sponsoredRecommendation.headline}
                      </div>
                      <p className="text-xs text-zinc-400 mt-0.5">{turn.result.sponsoredRecommendation.bodyCopy}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        api.trackAd(turn.result!.sponsoredRecommendation!.campaignId, 'click').catch(() => {});
                        onNavigateMarketplace();
                      }}
                      className="px-4 py-2 rounded-xl bg-[#D99B52]/20 text-[#D99B52] text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 shrink-0"
                    >
                      <span>{turn.result.sponsoredRecommendation.ctaLabel}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleAsk(prompt);
        }}
        className="sticky bottom-20 md:bottom-4 z-20 flex gap-2 p-2 rounded-2xl bg-[#121216]/95 backdrop-blur-md border border-white/15"
      >
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Ask Vibes AI to find compatible students, campus events, or a date planner..."
          className="flex-1 px-4 py-3 bg-transparent text-sm text-white focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || !prompt.trim()}
          className="min-h-[44px] px-5 rounded-xl bg-[#E85D75] disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-2 shrink-0"
        >
          <Send className="w-4 h-4" />
          <span>{loading ? 'Thinking...' : 'Ask Vibes'}</span>
        </button>
      </form>
    </div>
  );
}
