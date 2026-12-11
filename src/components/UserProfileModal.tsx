import { useEffect, useState } from 'react';
import {
  CalendarHeart,
  Flag,
  GraduationCap,
  Heart,
  MapPin,
  MessageCircle,
  Play,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { api, type ProfileDetailPayload } from '../lib/api';
import { INTENTION_LABELS } from '../lib/constants';
import type { PublicProfile, SocialVideo, UserAccount } from '../types/vibes';
import { MemberMedia } from './MemberMedia';
import { PostVideoModal } from './PostVideoModal';
import { ReelVideoPlayer } from './ReelVideoPlayer';

interface UserProfileModalProps {
  profileId: string | null;
  currentUser: UserAccount;
  onClose: () => void;
  onUserRefresh: () => void;
  onOpenMessages: (matchId?: string) => void;
  onOpenPlanDate: (matchId: string, partnerName: string) => void;
  onMatched: (matchId: string, partner: PublicProfile) => void;
  onOpenAccountSettings?: () => void;
}

export function UserProfileModal({
  profileId,
  currentUser,
  onClose,
  onUserRefresh,
  onOpenMessages,
  onOpenPlanDate,
  onMatched,
  onOpenAccountSettings,
}: UserProfileModalProps) {
  const [data, setData] = useState<ProfileDetailPayload | null>(null);
  const [selectedVideo, setSelectedVideo] = useState<SocialVideo | null>(null);
  const [muted, setMuted] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [postVideoOpen, setPostVideoOpen] = useState(false);

  async function loadProfile(id: string) {
    setLoading(true);
    setError('');
    try {
      const res = await api.getProfileDetail(id);
      setData(res);
      const intro = res.videos.find((v) => v.isIntroProfileVideo) ?? res.videos[0] ?? null;
      setSelectedVideo(intro);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load member profile.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!profileId) {
      setData(null);
      setSelectedVideo(null);
      return;
    }
    setStatusMessage('');
    loadProfile(profileId);
  }, [profileId]);

  if (!profileId) return null;

  const isFollowing = data ? currentUser.followingUserIds.includes(data.profile.id) : false;
  const isOwn = data ? data.profile.id === currentUser.id : false;

  async function handleLikeOrConnect() {
    if (!data) return;
    setError('');
    try {
      const res = await api.discoverAction({
        targetUserId: data.profile.id,
        action: 'connect',
        source: 'discover',
      });
      if (res.matched && res.match && res.partner) {
        onMatched(res.match.id, res.partner);
        onClose();
      } else {
        setStatusMessage('Connection request sent! You will be notified if mutual.');
      }
      onUserRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not connect.');
    }
  }

  async function handleFollow() {
    if (!data) return;
    try {
      await api.toggleFollow(data.profile.id);
      onUserRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update follow.');
    }
  }

  async function handleReport() {
    if (!data) return;
    try {
      await api.reportContent({
        targetType: 'profile',
        targetId: data.profile.id,
        reason: 'Reported from member video profile',
      });
      setStatusMessage('Profile reported to Trust & Safety.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not report.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-5xl h-[100dvh] sm:h-auto sm:max-h-[92dvh] bg-[#121216] sm:border border-white/10 sm:rounded-3xl overflow-hidden flex flex-col pt-safe pb-safe">
        {/* Top bar */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2 text-xs text-zinc-300">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Verified 18+ Video Profile</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close member profile"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-zinc-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6">
          {loading ? (
            <div className="h-96 rounded-2xl bg-[#1A1A20] animate-pulse" />
          ) : error ? (
            <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-sm text-red-200">{error}</div>
          ) : (
            data && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Left: Active Video Player */}
                <div className="lg:col-span-5 space-y-3">
                  <div className="aspect-[9/14] w-full rounded-2xl overflow-hidden border border-white/10 bg-[#09090B]">
                    {selectedVideo ? (
                      <ReelVideoPlayer
                        video={selectedVideo}
                        authorName={data.profile.displayName}
                        isActive={true}
                        muted={muted}
                        onToggleMute={() => setMuted((m) => !m)}
                      />
                    ) : (
                      <MemberMedia
                        src={data.profile.photos[0]}
                        alt={data.profile.displayName}
                        initials={data.profile.displayName.slice(0, 2).toUpperCase()}
                        accentColor={data.profile.avatarColor}
                        subtitle={data.profile.universityName}
                      />
                    )}
                  </div>
                  {selectedVideo && (
                    <div className="px-1">
                      <div className="text-sm font-semibold text-white">{selectedVideo.title}</div>
                      <p className="text-xs text-zinc-400 mt-0.5">{selectedVideo.caption}</p>
                    </div>
                  )}
                </div>

                {/* Right: Full Profile Info (University, Hobbies, Interests, Other Social Videos) */}
                <div className="lg:col-span-7 space-y-6">
                  {statusMessage && (
                    <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
                      {statusMessage}
                    </div>
                  )}

                  <div className="space-y-2">
                    <h2 className="font-display text-3xl sm:text-4xl font-semibold text-white">
                      {data.profile.displayName},{' '}
                      <span className="font-mono-num font-normal text-zinc-200">{data.profile.age}</span>
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 text-sm text-zinc-200">
                      <GraduationCap className="w-4 h-4 text-[#D99B52]" />
                      <span>{data.profile.universityName}</span>
                      <span className="text-zinc-500">·</span>
                      <span className="text-zinc-400">{data.profile.campus}</span>
                    </div>
                    <div className="text-xs text-zinc-400">
                      {data.profile.degree}
                      {data.profile.yearOfStudy && data.profile.yearOfStudy !== 'Member'
                        ? ` · ${data.profile.yearOfStudy}`
                        : ''}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-zinc-400 pt-0.5">
                      <MapPin className="w-3.5 h-3.5 text-[#E85D75]" />
                      <span>
                        {data.profile.approximateArea} · ~{data.profile.approximateDistanceKm} km away
                      </span>
                    </div>
                  </div>

                  {/* Primary Action Buttons */}
                  {isOwn ? (
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setPostVideoOpen(true)}
                        className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E85D75] hover:bg-[#d64c64] text-white text-xs font-semibold inline-flex items-center gap-2"
                      >
                        <Video className="w-4 h-4" />
                        <span>Post a Video</span>
                      </button>
                      {onOpenAccountSettings && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenAccountSettings();
                          }}
                          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-zinc-200 hover:border-white/25 inline-flex items-center gap-1.5"
                        >
                          <span>Edit Profile & Privacy</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2.5">
                      {data.isMatched && data.matchId ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              const id = data.matchId!;
                              onClose();
                              onOpenMessages(id);
                            }}
                            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white text-[#09090B] text-xs font-semibold inline-flex items-center gap-2"
                          >
                            <MessageCircle className="w-4 h-4" />
                            <span>Message</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const id = data.matchId!;
                              const name = data.profile.displayName;
                              onClose();
                              onOpenPlanDate(id, name);
                            }}
                            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#D99B52] text-[#09090B] text-xs font-semibold inline-flex items-center gap-2"
                          >
                            <CalendarHeart className="w-4 h-4" />
                            <span>Plan Our Date</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={handleLikeOrConnect}
                          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#E85D75] hover:bg-[#d64c64] text-white text-xs font-semibold inline-flex items-center gap-2"
                        >
                          <Heart className="w-4 h-4 fill-current" />
                          <span>Like & Connect</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleFollow}
                        className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-zinc-200 inline-flex items-center gap-1.5"
                      >
                        {isFollowing ? (
                          <UserCheck className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <UserPlus className="w-4 h-4" />
                        )}
                        <span>{isFollowing ? 'Following' : 'Follow'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleReport}
                        className="min-h-[44px] px-3 py-2.5 rounded-xl border border-white/10 text-xs text-zinc-400 hover:text-white inline-flex items-center gap-1"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span>Report</span>
                      </button>
                    </div>
                  )}

                  {/* Bio */}
                  <div className="border-t border-white/10 pt-4">
                    <h3 className="text-xs font-semibold text-zinc-400 mb-1.5">About</h3>
                    <p className="text-sm text-zinc-100 leading-relaxed">{data.profile.bio}</p>
                  </div>

                  {/* Hobbies, Interests & Intentions */}
                  <div className="border-t border-white/10 pt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <h3 className="text-xs font-semibold text-zinc-400 mb-1.5">Interests</h3>
                      <div className="text-sm text-zinc-200">{data.profile.interests.join(' · ')}</div>
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold text-zinc-400 mb-1.5">Hobbies</h3>
                      <div className="text-sm text-zinc-200">{data.profile.hobbies.join(' · ')}</div>
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold text-zinc-400 mb-1.5">Intentions</h3>
                      <div className="text-sm text-[#D99B52]">
                        {data.profile.visibleIntentions.length > 0
                          ? data.profile.visibleIntentions.map((i) => INTENTION_LABELS[i]).join(' · ')
                          : 'Shared upon mutual connection'}
                      </div>
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold text-zinc-400 mb-1.5">Lifestyle</h3>
                      <div className="text-xs text-zinc-300 space-y-0.5">
                        <div>Weekends: {data.profile.lifestyle.weekends}</div>
                        <div>Fitness: {data.profile.lifestyle.fitness}</div>
                      </div>
                    </div>
                  </div>

                  {/* All Social Videos Posted by This Student */}
                  <div className="border-t border-white/10 pt-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-zinc-400 flex items-center gap-1.5">
                        <Video className="w-4 h-4 text-[#E85D75]" />
                        <span>Posted Videos ({data.videos.length})</span>
                      </h3>
                      <span className="text-[11px] text-zinc-500">Tap any video to watch</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {data.videos.map((vid) => {
                        const active = selectedVideo?.id === vid.id;
                        return (
                          <button
                            key={vid.id}
                            type="button"
                            onClick={() => setSelectedVideo(vid)}
                            className={`text-left rounded-xl overflow-hidden border transition-colors bg-[#1A1A20] ${
                              active ? 'border-[#E85D75]' : 'border-white/10 hover:border-white/30'
                            }`}
                          >
                            <div className="aspect-[3/4] relative">
                              <MemberMedia
                                src={vid.coverImageUrl}
                                alt={vid.title}
                                initials={data.profile.displayName.slice(0, 2).toUpperCase()}
                                accentColor={vid.accentColor}
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent" />
                              <div className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/60 flex items-center justify-center text-white">
                                <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                              </div>
                              <div className="absolute inset-x-0 bottom-0 p-2.5">
                                <div className="text-[11px] font-semibold text-white line-clamp-2">{vid.title}</div>
                                <div className="text-[10px] text-zinc-400 mt-0.5">
                                  {vid.isIntroProfileVideo ? 'Profile Intro' : vid.communityName}
                                </div>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Public Social Posts */}
                  {data.posts.length > 0 && (
                    <div className="border-t border-white/10 pt-4 space-y-2.5">
                      <h3 className="text-xs font-semibold text-zinc-400">Recent Social Posts</h3>
                      {data.posts.map((p) => (
                        <div key={p.id} className="p-3 rounded-xl bg-[#1A1A20] border border-white/5 text-xs">
                          <div className="text-[#D99B52] mb-1">
                            {p.communityName} · {p.postType}
                          </div>
                          <p className="text-zinc-200 leading-relaxed">{p.content}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )
          )}
        </div>
      </div>

      <PostVideoModal
        open={postVideoOpen}
        onClose={() => setPostVideoOpen(false)}
        onPublished={async (score) => {
          setStatusMessage(`Video published to your profile! Participation score: ${score} pts`);
          if (profileId) await loadProfile(profileId);
          onUserRefresh();
        }}
      />
    </div>
  );
}
