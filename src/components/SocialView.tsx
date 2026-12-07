import { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  ExternalLink,
  Flag,
  Heart,
  MessageSquare,
  Send,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { api } from '../lib/api';
import type { AdCampaign, CampusEvent, Community, SocialPost, UserAccount } from '../types/vibes';
import { MemberMedia } from './MemberMedia';

interface SocialViewProps {
  currentUser: UserAccount;
  onUserRefresh: () => void;
  onNavigateMarketplace: () => void;
}

export function SocialView({ currentUser, onUserRefresh, onNavigateMarketplace }: SocialViewProps) {
  const [tab, setTab] = useState<'main' | 'university' | 'following' | 'trending'>('main');
  const [communityId, setCommunityId] = useState<string>('all');
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [communities, setCommunities] = useState<Community[]>([]);
  const [events, setEvents] = useState<CampusEvent[]>([]);
  const [sponsoredPost, setSponsoredPost] = useState<AdCampaign | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Composer state
  const [postContent, setPostContent] = useState('');
  const [postCommunityId, setPostCommunityId] = useState('c_student_life');
  const [postType, setPostType] = useState<'thought' | 'question' | 'experience' | 'discussion'>('thought');
  const [submitting, setSubmitting] = useState(false);
  const [rewardToast, setRewardToast] = useState('');

  // Comment state per post
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getSocialFeed(tab, communityId);
      setPosts(res.posts);
      setCommunities(res.communities);
      setEvents(res.events);
      setSponsoredPost(res.sponsoredPost);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load social feed.');
    } finally {
      setLoading(false);
    }
  }, [tab, communityId]);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  async function handlePublishPost(e: React.FormEvent) {
    e.preventDefault();
    if (!postContent.trim()) return;
    setSubmitting(true);
    setError('');
    setRewardToast('');
    try {
      const res = await api.createPost({
        content: postContent,
        communityId: postCommunityId,
        postType,
      });
      setPostContent('');
      setRewardToast(
        `Published! Participation score: ${res.participationScore} (+${res.dailyDiscoveryBonus} bonus daily connections)`
      );
      await loadFeed();
      onUserRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish post.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleLike(postId: string) {
    try {
      const res = await api.togglePostLike(postId);
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, likeUserIds: res.likeUserIds } : p)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not like post.');
    }
  }

  async function handleAddComment(postId: string) {
    const draft = (commentDrafts[postId] ?? '').trim();
    if (!draft) return;
    try {
      const res = await api.addComment(postId, draft);
      setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, comments: [...p.comments, res.comment] } : p))
      );
      onUserRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not post reply.');
    }
  }

  async function handleFollow(authorId: string) {
    try {
      await api.toggleFollow(authorId);
      onUserRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update follow state.');
    }
  }

  async function handleJoinCommunity(id: string) {
    try {
      const res = await api.toggleCommunityJoin(id);
      setCommunities((prev) => prev.map((c) => (c.id === id ? res.community : c)));
      onUserRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update community membership.');
    }
  }

  async function handleConnectFromPost(authorId: string) {
    try {
      await api.discoverAction({ targetUserId: authorId, action: 'like', source: 'social' });
      setRewardToast('Connection interest sent! If mutual, messaging unlocks automatically.');
      onUserRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send connection.');
    }
  }

  async function handleReportPost(postId: string) {
    try {
      await api.reportContent({
        targetType: 'post',
        targetId: postId,
        reason: 'User safety flag from Social feed',
      });
      setRewardToast('Post submitted to Trust & Safety review queue.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit report.');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white tracking-tight">
            Campus Social & Communities
          </h1>
          <p className="text-sm text-zinc-400 mt-1.5">
            Discover personalities through ideas, communities, and events — genuine posts earn extra daily discovery
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#121216] border border-white/10 rounded-xl overflow-x-auto">
          {(
            [
              ['main', 'Main Feed'],
              ['university', 'My University'],
              ['following', 'Following'],
              ['trending', 'Trending'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === key ? 'bg-[#E85D75] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">{error}</div>
      )}
      {rewardToast && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
          {rewardToast}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Feed Column */}
        <div className="lg:col-span-8 space-y-5">
          {/* Post Composer */}
          <form onSubmit={handlePublishPost} className="p-5 rounded-2xl bg-[#121216] border border-white/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-300">Share a thought, question, or campus plan</span>
              <div className="flex items-center gap-2">
                <select
                  value={postType}
                  onChange={(e) => setPostType(e.target.value as typeof postType)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#1A1A20] border border-white/10 text-xs text-zinc-200"
                >
                  <option value="thought">Thought</option>
                  <option value="question">Question</option>
                  <option value="experience">Experience</option>
                  <option value="discussion">Discussion</option>
                </select>
                <select
                  value={postCommunityId}
                  onChange={(e) => setPostCommunityId(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#1A1A20] border border-white/10 text-xs text-zinc-200"
                >
                  {communities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <textarea
              rows={3}
              value={postContent}
              onChange={(e) => setPostContent(e.target.value)}
              placeholder="Ask about a great first-date spot, share a film walk invite, or spark a conversation..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#1A1A20] border border-white/10 text-sm text-white focus:outline-none focus:border-[#E85D75]"
            />
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-zinc-500">
                Original posts award +10 participation score · Anti-spam enforced
              </span>
              <button
                type="submit"
                disabled={submitting || !postContent.trim()}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#E85D75] disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'Publishing...' : 'Post to Feed'}</span>
              </button>
            </div>
          </form>

          {/* Clearly Labelled Sponsored Social Feed Placement */}
          {sponsoredPost && (
            <div className="p-5 rounded-2xl bg-[#16151B] border border-[#D99B52]/30 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#D99B52]">Sponsored · Campus Partner</span>
                <span className="text-zinc-500">{sponsoredPost.businessName}</span>
              </div>
              <h3 className="text-base font-semibold text-white">{sponsoredPost.headline}</h3>
              <p className="text-sm text-zinc-300 leading-relaxed">{sponsoredPost.bodyCopy}</p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    api.trackAd(sponsoredPost.id, 'click').catch(() => {});
                    onNavigateMarketplace();
                  }}
                  className="px-3.5 py-2 rounded-xl bg-[#D99B52]/15 border border-[#D99B52]/40 text-xs font-semibold text-[#D99B52] hover:bg-[#D99B52]/25 inline-flex items-center gap-1.5"
                >
                  <span>{sponsoredPost.ctaLabel}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Posts */}
          {loading ? (
            <div className="space-y-4">
              <div className="h-44 rounded-2xl bg-[#121216] animate-pulse border border-white/10" />
              <div className="h-44 rounded-2xl bg-[#121216] animate-pulse border border-white/10" />
            </div>
          ) : posts.length === 0 ? (
            <div className="p-10 rounded-2xl bg-[#121216] border border-white/10 text-center text-sm text-zinc-400">
              No posts in this feed filter yet. Start the conversation above!
            </div>
          ) : (
            <div className="space-y-4">
              {posts.map((post) => {
                const liked = post.likeUserIds.includes(currentUser.id);
                const isFollowing = currentUser.followingUserIds.includes(post.authorId);
                const isOwn = post.authorId === currentUser.id;
                const showComments = expandedComments[post.id] ?? post.comments.length > 0;

                return (
                  <article key={post.id} className="p-5 rounded-2xl bg-[#121216] border border-white/10 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-full overflow-hidden shrink-0 border border-white/10">
                          <MemberMedia
                            src={post.authorPhoto}
                            alt={post.authorName}
                            initials={post.authorName.slice(0, 2).toUpperCase()}
                            accentColor={post.authorAvatarColor}
                          />
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold text-white">
                            <span>
                              {post.authorName}, <span className="font-mono-num font-normal">{post.authorAge}</span>
                            </span>
                            <span className="text-zinc-500">·</span>
                            <span className="text-xs font-normal text-zinc-400">{post.authorUniversity}</span>
                          </div>
                          <div className="text-xs text-zinc-400 mt-0.5">
                            <span className="text-[#D99B52]">{post.communityName}</span> · {post.postType} ·{' '}
                            {post.authorCampus}
                          </div>
                        </div>
                      </div>

                      {!isOwn && (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleFollow(post.authorId)}
                            className="px-3 py-1.5 rounded-lg bg-[#1A1A20] border border-white/10 text-xs text-zinc-200 hover:border-white/25 inline-flex items-center gap-1"
                          >
                            {isFollowing ? <UserCheck className="w-3.5 h-3.5 text-emerald-400" /> : <UserPlus className="w-3.5 h-3.5" />}
                            <span>{isFollowing ? 'Following' : 'Follow'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleConnectFromPost(post.authorId)}
                            className="px-3 py-1.5 rounded-lg bg-[#E85D75]/15 border border-[#E85D75]/40 text-xs text-[#E85D75] hover:bg-[#E85D75]/25 font-medium"
                          >
                            Connect
                          </button>
                        </div>
                      )}
                    </div>

                    <p className="text-sm text-zinc-100 leading-relaxed">{post.content}</p>

                    {post.imageUrl && (
                      <div className="rounded-xl overflow-hidden max-h-72 border border-white/10">
                        <MemberMedia
                          src={post.imageUrl}
                          alt="Community post photo"
                          initials="VB"
                          className="max-h-72"
                        />
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-white/5 text-xs text-zinc-400">
                      <div className="flex items-center gap-4">
                        <button
                          type="button"
                          onClick={() => handleToggleLike(post.id)}
                          className={`min-h-[36px] flex items-center gap-1.5 transition-colors ${
                            liked ? 'text-[#E85D75]' : 'hover:text-white'
                          }`}
                        >
                          <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
                          <span className="font-mono-num">{post.likeUserIds.length}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedComments((prev) => ({ ...prev, [post.id]: !showComments }))
                          }
                          className="min-h-[36px] flex items-center gap-1.5 hover:text-white transition-colors"
                        >
                          <MessageSquare className="w-4 h-4" />
                          <span className="font-mono-num">{post.comments.length}</span>
                          <span>Comments</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleReportPost(post.id)}
                        className="text-zinc-500 hover:text-zinc-300 flex items-center gap-1"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span>Report</span>
                      </button>
                    </div>

                    {showComments && (
                      <div className="pt-2 space-y-3 border-t border-white/5">
                        {post.comments.map((cm) => (
                          <div key={cm.id} className="text-xs space-y-0.5 pl-3 border-l border-white/10">
                            <div className="text-zinc-200 font-semibold">
                              {cm.authorName} <span className="font-normal text-zinc-500">· {cm.authorUniversity}</span>
                            </div>
                            <p className="text-zinc-300">{cm.body}</p>
                          </div>
                        ))}
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={commentDrafts[post.id] ?? ''}
                            onChange={(e) =>
                              setCommentDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                            }
                            placeholder="Write a thoughtful reply (+4 participation pts)..."
                            className="flex-1 px-3 py-2 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddComment(post.id)}
                            className="px-3.5 py-2 rounded-xl bg-white text-[#09090B] text-xs font-semibold"
                          >
                            Reply
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Communities & Campus Events Sidebar */}
        <aside className="lg:col-span-4 space-y-6">
          <div className="p-5 rounded-2xl bg-[#121216] border border-white/10 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-white">Interest Communities</h2>
              {communityId !== 'all' && (
                <button
                  type="button"
                  onClick={() => setCommunityId('all')}
                  className="text-xs text-[#E85D75] hover:underline"
                >
                  Show all
                </button>
              )}
            </div>
            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
              {communities.map((comm) => {
                const joined = currentUser.joinedCommunityIds.includes(comm.id);
                const selected = communityId === comm.id;
                return (
                  <div
                    key={comm.id}
                    className={`p-3 rounded-xl border transition-colors ${
                      selected ? 'bg-[#1A1A20] border-[#E85D75]/60' : 'bg-[#16161B] border-white/5'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setCommunityId(selected ? 'all' : comm.id)}
                        className="text-left flex-1"
                      >
                        <div className="text-sm font-semibold text-white">{comm.name}</div>
                        <div className="text-xs text-zinc-400 mt-0.5 line-clamp-2">{comm.description}</div>
                        <div className="text-[11px] text-zinc-500 mt-1 flex items-center gap-1 font-mono-num">
                          <Users className="w-3 h-3" />
                          <span>{comm.memberCount.toLocaleString()} students</span>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleJoinCommunity(comm.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold shrink-0 ${
                          joined
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'bg-white text-[#09090B]'
                        }`}
                      >
                        {joined ? 'Joined' : 'Join'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-[#121216] border border-white/10 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-white">Upcoming Campus Events</h2>
              <Calendar className="w-4 h-4 text-[#D99B52]" />
            </div>
            <div className="space-y-3">
              {events.map((ev) => (
                <div key={ev.id} className="pb-3 border-b border-white/5 last:border-0 last:pb-0 space-y-1">
                  <div className="text-xs text-[#D99B52]">
                    {ev.category} · {ev.priceLabel}
                  </div>
                  <div className="text-sm font-semibold text-white">{ev.title}</div>
                  <div className="text-xs text-zinc-400">
                    {ev.locationArea} · {new Date(ev.dateISO).toLocaleDateString()}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
