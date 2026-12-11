import { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  Check,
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
import { triggerHaptic } from '../lib/haptics';
import type { AdCampaign, CampusEvent, Community, SocialPost, UserAccount } from '../types/vibes';
import { MemberMedia } from './MemberMedia';

interface SocialViewProps {
  currentUser: UserAccount;
  onUserRefresh: () => void;
  onNavigateMarketplace: () => void;
}

export function SocialView({ currentUser, onUserRefresh, onNavigateMarketplace }: SocialViewProps) {
  const [tab, setTab] = useState<'main' | 'local' | 'following' | 'trending'>('main');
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

  // Responsive immediate UI states
  const [followingIds, setFollowingIds] = useState<string[]>(currentUser.followingUserIds);
  const [joinedCommIds, setJoinedCommIds] = useState<string[]>(currentUser.joinedCommunityIds);
  const [connectedAuthorIds, setConnectedAuthorIds] = useState<string[]>([]);
  const [reportedPostIds, setReportedPostIds] = useState<string[]>([]);
  const [busyFollowId, setBusyFollowId] = useState<string | null>(null);
  const [busyConnectId, setBusyConnectId] = useState<string | null>(null);
  const [busyCommunityId, setBusyCommunityId] = useState<string | null>(null);
  const [busyCommentPostId, setBusyCommentPostId] = useState<string | null>(null);

  // Comment state per post
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [expandedComments, setExpandedComments] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setFollowingIds(currentUser.followingUserIds);
  }, [currentUser.followingUserIds]);

  useEffect(() => {
    setJoinedCommIds(currentUser.joinedCommunityIds);
  }, [currentUser.joinedCommunityIds]);

  function showToast(msg: string) {
    setRewardToast(msg);
    window.setTimeout(() => {
      setRewardToast((prev) => (prev === msg ? '' : prev));
    }, 4500);
  }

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
    if (!postContent.trim() || submitting) return;
    triggerHaptic('medium');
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
      showToast(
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
    triggerHaptic('light');
    const prevPosts = posts;
    setPosts((current) =>
      current.map((p) => {
        if (p.id !== postId) return p;
        const alreadyLiked = p.likeUserIds.includes(currentUser.id);
        return {
          ...p,
          likeUserIds: alreadyLiked
            ? p.likeUserIds.filter((id) => id !== currentUser.id)
            : [...p.likeUserIds, currentUser.id],
        };
      })
    );
    try {
      const res = await api.togglePostLike(postId);
      setPosts((current) => current.map((p) => (p.id === postId ? { ...p, likeUserIds: res.likeUserIds } : p)));
    } catch (err) {
      setPosts(prevPosts);
      setError(err instanceof Error ? err.message : 'Could not like post.');
    }
  }

  async function handleAddComment(postId: string) {
    const draft = (commentDrafts[postId] ?? '').trim();
    if (!draft || busyCommentPostId === postId) return;
    triggerHaptic('light');
    setBusyCommentPostId(postId);
    setError('');
    try {
      const res = await api.addComment(postId, draft);
      setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, comments: [...p.comments, res.comment] } : p))
      );
      onUserRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not post reply.');
    } finally {
      setBusyCommentPostId(null);
    }
  }

  async function handleFollow(authorId: string) {
    if (busyFollowId === authorId) return;
    triggerHaptic('light');
    setBusyFollowId(authorId);
    setError('');
    const wasFollowing = followingIds.includes(authorId);
    setFollowingIds((prev) => (wasFollowing ? prev.filter((id) => id !== authorId) : [...prev, authorId]));
    try {
      const res = await api.toggleFollow(authorId);
      setFollowingIds(res.followingUserIds);
      onUserRefresh();
    } catch (err) {
      setFollowingIds((prev) => (wasFollowing ? [...prev, authorId] : prev.filter((id) => id !== authorId)));
      setError(err instanceof Error ? err.message : 'Could not update follow state.');
    } finally {
      setBusyFollowId(null);
    }
  }

  async function handleJoinCommunity(id: string) {
    if (busyCommunityId === id) return;
    triggerHaptic('light');
    setBusyCommunityId(id);
    setError('');
    const wasJoined = joinedCommIds.includes(id);
    setJoinedCommIds((prev) => (wasJoined ? prev.filter((c) => c !== id) : [...prev, id]));
    setCommunities((prev) =>
      prev.map((c) =>
        c.id === id ? { ...c, memberCount: Math.max(0, c.memberCount + (wasJoined ? -1 : 1)) } : c
      )
    );
    try {
      const res = await api.toggleCommunityJoin(id);
      setJoinedCommIds(res.joinedCommunityIds);
      setCommunities((prev) => prev.map((c) => (c.id === id ? res.community : c)));
      onUserRefresh();
    } catch (err) {
      setJoinedCommIds((prev) => (wasJoined ? [...prev, id] : prev.filter((c) => c !== id)));
      setError(err instanceof Error ? err.message : 'Could not update community membership.');
    } finally {
      setBusyCommunityId(null);
    }
  }

  async function handleConnectFromPost(authorId: string, authorName: string) {
    if (busyConnectId === authorId || connectedAuthorIds.includes(authorId)) return;
    triggerHaptic('medium');
    setBusyConnectId(authorId);
    setError('');
    try {
      const res = await api.discoverAction({ targetUserId: authorId, action: 'connect', source: 'social' });
      setConnectedAuthorIds((prev) => (prev.includes(authorId) ? prev : [...prev, authorId]));
      showToast(
        res.matched
          ? `You and ${authorName} matched! Check Messages to start chatting.`
          : `Connection interest sent to ${authorName}! If mutual, messaging unlocks automatically.`
      );
      onUserRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send connection.');
    } finally {
      setBusyConnectId(null);
    }
  }

  async function handleReportPost(postId: string) {
    if (reportedPostIds.includes(postId)) return;
    triggerHaptic('light');
    setError('');
    try {
      await api.reportContent({
        targetType: 'post',
        targetId: postId,
        reason: 'User safety flag from Social feed',
      });
      setReportedPostIds((prev) => (prev.includes(postId) ? prev : [...prev, postId]));
      showToast('Post submitted to Trust & Safety review queue.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit report.');
    }
  }

  return (
    <div className="space-y-6 w-full max-w-full overflow-x-hidden">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-white tracking-tight">
            Social &amp; Communities
          </h1>
          <p className="text-sm text-zinc-400 mt-1.5">
            Discover personalities through ideas, communities, and events — genuine posts earn extra daily discovery
          </p>
        </div>

        <div className="grid grid-cols-2 sm:inline-flex items-center gap-1 p-1 bg-[#121216] border border-white/10 rounded-xl w-full md:w-auto shrink-0">
          {(
            [
              ['main', 'Main Feed'],
              ['local', 'Local Area'],
              ['following', 'Following'],
              ['trending', 'Trending'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                triggerHaptic('light');
                setTab(key);
              }}
              className={`min-h-[40px] px-3 sm:px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap text-center active:scale-[0.97] ${
                tab === key ? 'bg-[#E85D75] text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200 break-words">
          {error}
        </div>
      )}
      {rewardToast && (
        <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 break-words">
          {rewardToast}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main Feed Column */}
        <div className="lg:col-span-8 space-y-5 min-w-0">
          {/* Post Composer */}
          <form onSubmit={handlePublishPost} className="p-4 sm:p-5 rounded-2xl bg-[#121216] border border-white/10 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <span className="text-xs font-semibold text-zinc-300">Share a thought, question, or plan</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full sm:w-auto min-w-0">
                <select
                  aria-label="Post type"
                  value={postType}
                  onChange={(e) => setPostType(e.target.value as typeof postType)}
                  className="w-full min-w-0 sm:max-w-[160px] min-h-[40px] px-3 py-2 rounded-lg bg-[#1A1A20] border border-white/10 text-xs text-zinc-200 truncate"
                >
                  <option value="thought">Thought</option>
                  <option value="question">Question</option>
                  <option value="experience">Experience</option>
                  <option value="discussion">Discussion</option>
                </select>
                <select
                  aria-label="Community"
                  value={postCommunityId}
                  onChange={(e) => setPostCommunityId(e.target.value)}
                  className="w-full min-w-0 sm:max-w-[210px] min-h-[40px] px-3 py-2 rounded-lg bg-[#1A1A20] border border-white/10 text-xs text-zinc-200 truncate"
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
            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
              <span className="text-[11px] text-zinc-500 leading-relaxed min-w-0">
                Original posts award +10 participation score · Anti-spam enforced
              </span>
              <button
                type="submit"
                disabled={submitting || !postContent.trim()}
                className="min-h-[44px] w-full sm:w-auto px-4 py-2 rounded-xl bg-[#E85D75] disabled:opacity-40 text-white text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 active:scale-[0.97] transition-transform"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'Publishing...' : 'Post to Feed'}</span>
              </button>
            </div>
          </form>

          {/* Clearly Labelled Sponsored Social Feed Placement */}
          {sponsoredPost && (
            <div className="p-4 sm:p-5 rounded-2xl bg-[#16151B] border border-[#D99B52]/30 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#D99B52]">Sponsored · Partner</span>
                <span className="text-zinc-500 truncate">{sponsoredPost.businessName}</span>
              </div>
              <h3 className="text-base font-semibold text-white break-words">{sponsoredPost.headline}</h3>
              <p className="text-sm text-zinc-300 leading-relaxed break-words">{sponsoredPost.bodyCopy}</p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    api.trackAd(sponsoredPost.id, 'click').catch(() => {});
                    onNavigateMarketplace();
                  }}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#D99B52]/15 border border-[#D99B52]/40 text-xs font-semibold text-[#D99B52] hover:bg-[#D99B52]/25 inline-flex items-center gap-1.5 whitespace-nowrap active:scale-[0.97]"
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
                const isFollowing = followingIds.includes(post.authorId);
                const isConnected = connectedAuthorIds.includes(post.authorId);
                const isReported = reportedPostIds.includes(post.id);
                const isOwn = post.authorId === currentUser.id;
                const showComments = expandedComments[post.id] ?? post.comments.length > 0;

                return (
                  <article
                    key={post.id}
                    className="p-4 sm:p-5 rounded-2xl bg-[#121216] border border-white/10 space-y-4 overflow-hidden"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                        <div className="w-11 h-11 rounded-full overflow-hidden shrink-0 border border-white/10">
                          <MemberMedia
                            src={post.authorPhoto}
                            alt={post.authorName}
                            initials={post.authorName.slice(0, 2).toUpperCase()}
                            accentColor={post.authorAvatarColor}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm font-semibold text-white">
                            <span className="break-words">
                              {post.authorName}, <span className="font-mono-num font-normal">{post.authorAge}</span>
                            </span>
                            <span className="text-zinc-500">·</span>
                            <span className="text-xs font-normal text-zinc-400 break-words">
                              {post.authorUniversity}
                            </span>
                          </div>
                          <div className="text-xs text-zinc-400 mt-0.5 break-words">
                            <span className="text-[#D99B52]">{post.communityName}</span> · {post.postType} ·{' '}
                            {post.authorCampus}
                          </div>
                        </div>
                      </div>

                      {!isOwn && (
                        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto shrink-0">
                          <button
                            type="button"
                            disabled={busyFollowId === post.authorId}
                            onClick={() => handleFollow(post.authorId)}
                            className="flex-1 sm:flex-initial min-h-[40px] sm:min-h-[36px] px-3.5 py-2 sm:py-1.5 rounded-lg bg-[#1A1A20] border border-white/10 text-xs text-zinc-200 hover:border-white/25 inline-flex items-center justify-center gap-1.5 whitespace-nowrap active:scale-[0.97] disabled:opacity-60 transition-transform"
                          >
                            {isFollowing ? (
                              <UserCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                            ) : (
                              <UserPlus className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{isFollowing ? 'Following' : 'Follow'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyConnectId === post.authorId || isConnected}
                            onClick={() => handleConnectFromPost(post.authorId, post.authorName)}
                            className={`flex-1 sm:flex-initial min-h-[40px] sm:min-h-[36px] px-3.5 py-2 sm:py-1.5 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap active:scale-[0.97] transition-all ${
                              isConnected
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                                : 'bg-[#E85D75]/15 border-[#E85D75]/40 text-[#E85D75] hover:bg-[#E85D75]/25'
                            }`}
                          >
                            {isConnected && <Check className="w-3.5 h-3.5 shrink-0" />}
                            <span>
                              {busyConnectId === post.authorId
                                ? 'Sending...'
                                : isConnected
                                  ? 'Interest Sent'
                                  : 'Connect'}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>

                    <p className="text-sm text-zinc-100 leading-relaxed break-words">{post.content}</p>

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

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/5 text-xs text-zinc-400">
                      <div className="flex flex-wrap items-center gap-4">
                        <button
                          type="button"
                          onClick={() => handleToggleLike(post.id)}
                          className={`min-h-[40px] px-1 flex items-center gap-1.5 transition-colors whitespace-nowrap active:scale-95 ${
                            liked ? 'text-[#E85D75]' : 'hover:text-white'
                          }`}
                        >
                          <Heart className={`w-4 h-4 shrink-0 ${liked ? 'fill-current' : ''}`} />
                          <span className="font-mono-num">{post.likeUserIds.length}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            setExpandedComments((prev) => ({ ...prev, [post.id]: !showComments }));
                          }}
                          className="min-h-[40px] px-1 flex items-center gap-1.5 hover:text-white transition-colors whitespace-nowrap active:scale-95"
                        >
                          <MessageSquare className="w-4 h-4 shrink-0" />
                          <span className="font-mono-num">{post.comments.length}</span>
                          <span>Comments</span>
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={isReported}
                        onClick={() => handleReportPost(post.id)}
                        className={`min-h-[40px] px-1 flex items-center gap-1 whitespace-nowrap transition-colors ${
                          isReported ? 'text-amber-300' : 'text-zinc-500 hover:text-zinc-300'
                        }`}
                      >
                        <Flag className="w-3.5 h-3.5 shrink-0" />
                        <span>{isReported ? 'Reported' : 'Report'}</span>
                      </button>
                    </div>

                    {showComments && (
                      <div className="pt-2 space-y-3 border-t border-white/5">
                        {post.comments.map((cm) => (
                          <div key={cm.id} className="text-xs space-y-0.5 pl-3 border-l border-white/10">
                            <div className="text-zinc-200 font-semibold break-words">
                              {cm.authorName}{' '}
                              <span className="font-normal text-zinc-500">· {cm.authorUniversity}</span>
                            </div>
                            <p className="text-zinc-300 break-words">{cm.body}</p>
                          </div>
                        ))}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleAddComment(post.id);
                          }}
                          className="flex flex-col sm:flex-row gap-2"
                        >
                          <input
                            type="text"
                            value={commentDrafts[post.id] ?? ''}
                            onChange={(e) =>
                              setCommentDrafts((prev) => ({ ...prev, [post.id]: e.target.value }))
                            }
                            placeholder="Write a thoughtful reply (+4 participation pts)..."
                            className="w-full min-w-0 flex-1 min-h-[40px] px-3 py-2 rounded-xl bg-[#1A1A20] border border-white/10 text-xs text-white focus:outline-none focus:border-[#E85D75]"
                          />
                          <button
                            type="submit"
                            disabled={busyCommentPostId === post.id || !(commentDrafts[post.id] ?? '').trim()}
                            className="w-full sm:w-auto min-h-[40px] px-4 py-2 rounded-xl bg-white disabled:opacity-40 text-[#09090B] text-xs font-semibold whitespace-nowrap shrink-0 active:scale-[0.97]"
                          >
                            {busyCommentPostId === post.id ? 'Sending...' : 'Reply'}
                          </button>
                        </form>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Communities & Events Sidebar */}
        <aside className="lg:col-span-4 space-y-6 min-w-0">
          <div className="p-4 sm:p-5 rounded-2xl bg-[#121216] border border-white/10 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-white min-w-0">Interest Communities</h2>
              {communityId !== 'all' && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setCommunityId('all');
                  }}
                  className="min-h-[36px] px-2 py-1 text-xs text-[#E85D75] hover:underline whitespace-nowrap shrink-0"
                >
                  Show all
                </button>
              )}
            </div>
            <div className="space-y-2.5 max-h-[360px] lg:max-h-[420px] overflow-y-auto pr-1">
              {communities.map((comm) => {
                const joined = joinedCommIds.includes(comm.id);
                const selected = communityId === comm.id;
                return (
                  <div
                    key={comm.id}
                    className={`p-3 rounded-xl border transition-colors ${
                      selected ? 'bg-[#1A1A20] border-[#E85D75]/60' : 'bg-[#16161B] border-white/5'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic('light');
                          setCommunityId(selected ? 'all' : comm.id);
                        }}
                        className="text-left flex-1 min-w-0"
                      >
                        <div className="text-sm font-semibold text-white break-words">{comm.name}</div>
                        <div className="text-xs text-zinc-400 mt-0.5 line-clamp-2 break-words">
                          {comm.description}
                        </div>
                        <div className="text-[11px] text-zinc-500 mt-1 flex items-center gap-1 font-mono-num">
                          <Users className="w-3 h-3 shrink-0" />
                          <span>{comm.memberCount.toLocaleString()} members</span>
                        </div>
                      </button>
                      <button
                        type="button"
                        disabled={busyCommunityId === comm.id}
                        onClick={() => handleJoinCommunity(comm.id)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 whitespace-nowrap active:scale-[0.97] disabled:opacity-60 transition-transform ${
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

          <div className="p-4 sm:p-5 rounded-2xl bg-[#121216] border border-white/10 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg font-semibold text-white min-w-0">Upcoming Events</h2>
              <Calendar className="w-4 h-4 text-[#D99B52] shrink-0" />
            </div>
            <div className="space-y-3">
              {events.map((ev) => (
                <div key={ev.id} className="pb-3 border-b border-white/5 last:border-0 last:pb-0 space-y-1">
                  <div className="text-xs text-[#D99B52] break-words">
                    {ev.category} · {ev.priceLabel}
                  </div>
                  <div className="text-sm font-semibold text-white break-words">{ev.title}</div>
                  <div className="text-xs text-zinc-400 break-words">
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
