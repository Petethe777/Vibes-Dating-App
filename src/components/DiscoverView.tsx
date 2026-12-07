import { useCallback, useEffect, useState } from 'react';
import {
  CalendarHeart,
  Check,
  Flame,
  Heart,
  MapPin,
  MessageCircle,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { api, type DiscoverCandidate, type DiscoverPayload } from '../lib/api';
import { ALL_INTERESTS, INTENTION_LABELS } from '../lib/constants';
import type { PublicProfile, RelationshipIntention, UserAccount } from '../types/vibes';
import { MemberMedia } from './MemberMedia';

interface DiscoverViewProps {
  currentUser: UserAccount;
  onUserRefresh: () => void;
  onOpenMessages: (matchId?: string) => void;
  onOpenPlanDate: (matchId: string, partnerName: string) => void;
}

export function DiscoverView({
  currentUser,
  onUserRefresh,
  onOpenMessages,
  onOpenPlanDate,
}: DiscoverViewProps) {
  const [data, setData] = useState<DiscoverPayload | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Filters
  const [maxDistance, setMaxDistance] = useState(currentUser.preferences.maxDistanceKm);
  const [minAge, setMinAge] = useState(currentUser.preferences.minAge);
  const [maxAge, setMaxAge] = useState(currentUser.preferences.maxAge);
  const [crossUniversity, setCrossUniversity] = useState(currentUser.preferences.allowCrossUniversity);
  const [intentionFilter, setIntentionFilter] = useState<string>('all');
  const [interestFilter, setInterestFilter] = useState<string>('all');

  // Connect note state
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [connectNote, setConnectNote] = useState('');
  const [connectIntention, setConnectIntention] = useState<RelationshipIntention>(
    currentUser.intentions[0] ?? 'dating'
  );

  // Mutual Match celebration modal
  const [matchPopup, setMatchPopup] = useState<{ matchId: string; partner: PublicProfile } | null>(null);

  const fetchCandidates = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getDiscover({
        maxDistance,
        minAge,
        maxAge,
        crossUniversity,
        intention: intentionFilter,
        interest: interestFilter,
      });
      setData(res);
      setActiveIndex(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load discovery profiles.');
    } finally {
      setLoading(false);
    }
  }, [maxDistance, minAge, maxAge, crossUniversity, intentionFilter, interestFilter]);

  useEffect(() => {
    fetchCandidates();
  }, [fetchCandidates]);

  const currentCandidate: DiscoverCandidate | undefined = data?.candidates[activeIndex];

  async function handleAction(action: 'like' | 'skip' | 'connect', note?: string) {
    if (!currentCandidate) return;
    setError('');
    try {
      const res = await api.discoverAction({
        targetUserId: currentCandidate.profile.id,
        action,
        intentionContext: connectIntention,
        note,
        source: 'discover',
      });
      if (res.matched && res.match && res.partner) {
        setMatchPopup({ matchId: res.match.id, partner: res.partner });
      }
      setConnectModalOpen(false);
      setConnectNote('');
      if (activeIndex + 1 < (data?.candidates.length ?? 0)) {
        setActiveIndex((prev) => prev + 1);
      } else {
        fetchCandidates();
      }
      onUserRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not complete discovery action.');
    }
  }

  const remaining = data ? Math.max(0, data.allowance.total - data.allowance.used) : 0;

  return (
    <div className="space-y-6">
      {/* Top header & allowance bar */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white tracking-tight">
            Discover on Campus
          </h1>
          <p className="text-sm text-zinc-400 mt-1.5">
            Verified 18+ university students · Approximate distance only · Social personality previews
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {data && (
            <div className="px-4 py-2 rounded-xl bg-[#121216] border border-white/10 text-xs text-zinc-300 flex items-center gap-2.5">
              <Flame className="w-4 h-4 text-[#D99B52]" />
              <span>
                Daily connections:{' '}
                <strong className="font-mono-num text-white">
                  {remaining} / {data.allowance.total}
                </strong>{' '}
                left
              </span>
              <span className="text-zinc-500">·</span>
              <span className="text-[#D99B52] font-mono-num">+{data.allowance.bonus} from Social</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowFilters((s) => !s)}
            className={`min-h-[44px] px-4 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap ${
              showFilters
                ? 'bg-white text-[#09090B] border-white'
                : 'bg-[#121216] text-zinc-200 border-white/10 hover:border-white/25'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Preferences</span>
          </button>
        </div>
      </div>

      {/* Discovery preferences panel */}
      {showFilters && (
        <div className="p-5 rounded-2xl bg-[#121216] border border-white/10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">
              Max Distance (<span className="font-mono-num text-white">{maxDistance} km</span>)
            </label>
            <input
              type="range"
              min={2}
              max={100}
              value={maxDistance}
              onChange={(e) => setMaxDistance(Number(e.target.value))}
              className="w-full accent-[#E85D75]"
            />
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Age Range (18+)</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={18}
                max={maxAge}
                value={minAge}
                onChange={(e) => setMinAge(Math.max(18, Number(e.target.value)))}
                className="w-full px-3 py-2 rounded-lg bg-[#1A1A20] border border-white/10 text-xs text-white font-mono-num"
              />
              <span className="text-zinc-500">–</span>
              <input
                type="number"
                min={minAge}
                max={99}
                value={maxAge}
                onChange={(e) => setMaxAge(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg bg-[#1A1A20] border border-white/10 text-xs text-white font-mono-num"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Intention</label>
            <select
              value={intentionFilter}
              onChange={(e) => setIntentionFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#1A1A20] border border-white/10 text-xs text-white"
            >
              <option value="all">All intentions</option>
              {(Object.keys(INTENTION_LABELS) as RelationshipIntention[]).map((k) => (
                <option key={k} value={k}>
                  {INTENTION_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-zinc-400 mb-1.5">Interest</label>
            <select
              value={interestFilter}
              onChange={(e) => setInterestFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#1A1A20] border border-white/10 text-xs text-white"
            >
              <option value="all">Any interest</option>
              {ALL_INTERESTS.map((interest) => (
                <option key={interest} value={interest}>
                  {interest}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col justify-between">
            <label className="text-xs text-zinc-400">University Scope</label>
            <button
              type="button"
              onClick={() => setCrossUniversity((v) => !v)}
              className={`mt-1.5 px-3 py-2 rounded-lg border text-xs font-medium text-left transition-colors ${
                crossUniversity
                  ? 'bg-[#E85D75]/15 border-[#E85D75] text-white'
                  : 'bg-[#1A1A20] border-white/10 text-zinc-300'
              }`}
            >
              {crossUniversity ? 'Across participating universities' : 'My university only'}
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">{error}</div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 h-[520px] rounded-3xl bg-[#121216] animate-pulse border border-white/10" />
          <div className="lg:col-span-7 h-[520px] rounded-3xl bg-[#121216] animate-pulse border border-white/10" />
        </div>
      ) : !currentCandidate ? (
        <div className="p-12 rounded-3xl bg-[#121216] border border-white/10 text-center space-y-4">
          <h3 className="font-display text-2xl text-white">You have explored all current matches in your filter</h3>
          <p className="text-sm text-zinc-400 max-w-md mx-auto">
            Try widening your distance or cross-university preferences, or ask the AI Assistant to discover compatible
            students through shared activities.
          </p>
          <button
            type="button"
            onClick={() => {
              setMaxDistance(100);
              setCrossUniversity(true);
              setIntentionFilter('all');
              setInterestFilter('all');
            }}
            className="px-5 py-2.5 rounded-xl bg-[#E85D75] text-white text-xs font-semibold"
          >
            Reset Discovery Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Portrait Focal Card */}
          <div className="lg:col-span-5 relative rounded-3xl overflow-hidden bg-[#121216] border border-white/10 min-h-[480px] lg:min-h-[580px] flex flex-col justify-end">
            <div className="absolute inset-0">
              <MemberMedia
                src={currentCandidate.profile.photos[0]}
                alt={`${currentCandidate.profile.displayName} campus portrait`}
                initials={currentCandidate.profile.displayName.slice(0, 2).toUpperCase()}
                accentColor={currentCandidate.profile.avatarColor}
                subtitle={currentCandidate.profile.universityName}
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#09090B] via-[#09090B]/35 to-transparent" />
            </div>

            <div className="relative z-10 p-6 space-y-3">
              <div className="flex items-center gap-2 text-xs text-zinc-300">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>Verified 18+ Student</span>
                <span aria-hidden="true">·</span>
                <span>{currentCandidate.profile.isDemoFictional ? 'Demo profile' : 'Campus member'}</span>
              </div>

              <div>
                <h2 className="font-display text-3xl sm:text-4xl font-semibold text-white">
                  {currentCandidate.profile.displayName},{' '}
                  <span className="font-mono-num font-normal text-zinc-200">{currentCandidate.profile.age}</span>
                </h2>
                <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300 mt-1.5">
                  <span>{currentCandidate.profile.universityName}</span>
                  <span aria-hidden="true">·</span>
                  <span>{currentCandidate.profile.campus}</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-zinc-400 mt-1">
                  <MapPin className="w-3.5 h-3.5 text-[#E85D75]" />
                  <span>
                    {currentCandidate.profile.approximateArea} · ~{currentCandidate.profile.approximateDistanceKm} km away
                  </span>
                </div>
              </div>

              {/* Action Controls */}
              <div className="flex items-center gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => handleAction('skip')}
                  className="min-h-[48px] px-5 py-3 rounded-2xl bg-[#1A1A20]/90 hover:bg-[#27272A] border border-white/10 text-zinc-200 text-xs font-semibold flex items-center gap-2 transition-colors"
                >
                  <X className="w-4 h-4" />
                  <span>Skip</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConnectModalOpen(true)}
                  className="min-h-[48px] px-4 py-3 rounded-2xl bg-[#1A1A20]/90 hover:bg-[#27272A] border border-white/15 text-zinc-100 text-xs font-semibold flex items-center gap-2 transition-colors"
                >
                  <MessageCircle className="w-4 h-4 text-[#D99B52]" />
                  <span>Connect Note</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleAction('like')}
                  className="flex-1 min-h-[48px] px-5 py-3 rounded-2xl bg-[#E85D75] hover:bg-[#d64c64] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <Heart className="w-4 h-4 fill-current" />
                  <span>Like Profile</span>
                </button>
              </div>
            </div>
          </div>

          {/* Rich Personality, Intentions & Social Activity Panel */}
          <div className="lg:col-span-7 rounded-3xl bg-[#121216] border border-white/10 p-6 sm:p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-6">
              <div>
                <div className="text-xs text-zinc-400 mb-2">
                  {currentCandidate.profile.degree} · {currentCandidate.profile.yearOfStudy}
                </div>
                <p className="text-base text-zinc-100 leading-relaxed">{currentCandidate.profile.bio}</p>
              </div>

              <div className="border-t border-white/10 pt-5 grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                  <h3 className="text-xs font-semibold text-zinc-400 mb-2">Relationship Intentions</h3>
                  <div className="text-sm text-white leading-relaxed">
                    {currentCandidate.profile.visibleIntentions.length > 0
                      ? currentCandidate.profile.visibleIntentions.map((i) => INTENTION_LABELS[i]).join(' · ')
                      : 'Shared upon connection'}
                  </div>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-zinc-400 mb-2">Preferred Dates & Connections</h3>
                  <div className="text-sm text-zinc-200 leading-relaxed">
                    {currentCandidate.profile.preferredConnectionTypes.join(' · ')}
                  </div>
                </div>
              </div>

              <div className="border-t border-white/10 pt-5 grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div>
                  <h3 className="text-xs font-semibold text-zinc-400 mb-2">Interests & Communities</h3>
                  <div className="text-sm text-zinc-200">{currentCandidate.profile.interests.join(' · ')}</div>
                  <div className="text-xs text-zinc-400 mt-1.5">
                    Hobbies: {currentCandidate.profile.hobbies.join(', ')}
                  </div>
                </div>
                <div>
                  <h3 className="text-xs font-semibold text-zinc-400 mb-2">Lifestyle</h3>
                  <div className="space-y-1 text-xs text-zinc-300">
                    <div>Weekends: {currentCandidate.profile.lifestyle.weekends}</div>
                    <div>Fitness: {currentCandidate.profile.lifestyle.fitness}</div>
                    <div>Social energy: {currentCandidate.profile.lifestyle.socialEnergy}</div>
                  </div>
                </div>
              </div>

              {/* Public Social Activity Preview */}
              <div className="border-t border-white/10 pt-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-xs font-semibold text-zinc-400">Recent in Vibes Social</h3>
                  <span className="text-xs text-zinc-500 font-mono-num">
                    {currentCandidate.profile.followerCount} followers
                  </span>
                </div>
                {currentCandidate.recentPosts.length > 0 ? (
                  <div className="space-y-3">
                    {currentCandidate.recentPosts.map((post) => (
                      <div key={post.id} className="py-3 border-b border-white/5 last:border-0">
                        <div className="text-xs text-[#D99B52] mb-1">
                          {post.communityName} · {post.postType}
                        </div>
                        <p className="text-sm text-zinc-200 leading-relaxed">{post.content}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500">
                    No public posts yet — social participation is optional and always stays under member control.
                  </p>
                )}
              </div>
            </div>

            {/* Queue Pagination + Sponsored Discovery Placement */}
            <div className="border-t border-white/10 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-zinc-500">
                Profile <span className="font-mono-num text-zinc-300">{activeIndex + 1}</span> of{' '}
                <span className="font-mono-num text-zinc-300">{data?.candidates.length ?? 0}</span> in queue
              </div>
              {data?.candidates && data.candidates.length > 1 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={activeIndex === 0}
                    onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                    className="px-3 py-1.5 rounded-lg bg-[#1A1A20] border border-white/10 text-xs text-zinc-300 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={activeIndex >= data.candidates.length - 1}
                    onClick={() => setActiveIndex((i) => Math.min(data.candidates.length - 1, i + 1))}
                    className="px-3 py-1.5 rounded-lg bg-[#1A1A20] border border-white/10 text-xs text-zinc-300 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Optional Connect Note Modal (supports discreet intention selection) */}
      {connectModalOpen && currentCandidate && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#121216] border border-white/10 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-xl text-white">Send Connection Request</h3>
              <button
                type="button"
                onClick={() => setConnectModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              Connecting with <strong className="text-white">{currentCandidate.profile.displayName}</strong>. Sensitive
              intentions always use discreet notification language so recipients choose whether to review.
            </p>
            <div>
              <label className="block text-xs text-zinc-300 mb-1.5">Connection Intention</label>
              <select
                value={connectIntention}
                onChange={(e) => setConnectIntention(e.target.value as RelationshipIntention)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white"
              >
                {(Object.keys(INTENTION_LABELS) as RelationshipIntention[]).map((k) => (
                  <option key={k} value={k}>
                    {INTENTION_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-zinc-300 mb-1.5">Optional Note (Text Only)</label>
              <textarea
                rows={3}
                value={connectNote}
                onChange={(e) => setConnectNote(e.target.value)}
                placeholder="Mention a shared interest or ask about a recent post..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-sm text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConnectModalOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-white/10 text-xs text-zinc-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleAction('connect', connectNote)}
                className="px-5 py-2.5 rounded-xl bg-[#E85D75] text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Send Request</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mutual Match Modal: Message OR Hire a Date Planner */}
      {matchPopup && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#121216] border border-[#E85D75]/40 rounded-3xl p-6 text-center space-y-5">
            <div className="w-16 h-16 mx-auto rounded-full bg-[#E85D75]/15 border border-[#E85D75]/40 flex items-center justify-center">
              <Heart className="w-8 h-8 text-[#E85D75] fill-current" />
            </div>
            <div>
              <div className="text-xs text-[#D99B52] font-medium mb-1">Mutual Connection</div>
              <h3 className="font-display text-3xl text-white">You and {matchPopup.partner.displayName} matched</h3>
              <p className="text-sm text-zinc-400 mt-2">
                Start a conversation in Messages, or let a verified Vibes Date Planner curate your first meetup.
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
                className="min-h-[48px] px-4 py-3 rounded-xl bg-white text-[#09090B] text-xs font-semibold flex items-center justify-center gap-2"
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
                className="min-h-[48px] px-4 py-3 rounded-xl bg-[#E85D75] text-white text-xs font-semibold flex items-center justify-center gap-2"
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
              Keep browsing profiles
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
