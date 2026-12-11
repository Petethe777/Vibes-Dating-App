import { createSeedDatabase, type PlatformDatabase } from '../server/seed';
import type {
  AdCampaign,
  BookingRecord,
  DatePlanRequest,
  DirectMessage,
  MarketplaceCategory,
  MarketplaceListing,
  MatchRecord,
  ParticipationConfig,
  PlannerProposal,
  PublicProfile,
  RelationshipIntention,
  SafetyReport,
  SocialPost,
  SocialVideo,
  UserAccount,
} from '../types/vibes';

const DB_STORAGE_KEY = 'vibes_static_db_v1';
const USER_STORAGE_KEY = 'vibes_static_user_v1';
const HASHES_STORAGE_KEY = 'vibes_static_hashes_v1';
const otpMap = new Map<string, string>();

let cachedDb: PlatformDatabase | null = null;

async function hashStaticPassword(password: string, saltHex?: string): Promise<string> {
  const bytes = new Uint8Array(12);
  window.crypto.getRandomValues(bytes);
  const salt = saltHex || Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const encoded = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await window.crypto.subtle.digest('SHA-256', encoded);
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  return `${salt}:${hex}`;
}

function loadStaticHashes(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(HASHES_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function saveStaticHash(userId: string, storedHash: string): void {
  try {
    const current = loadStaticHashes();
    current[userId] = storedHash;
    window.localStorage.setItem(HASHES_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // ignore
  }
}

function loadStaticDb(): PlatformDatabase {
  if (cachedDb) return cachedDb;
  try {
    const raw = window.localStorage.getItem(DB_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PlatformDatabase;
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.videos) && parsed.videos.length >= 20) {
        cachedDb = parsed;
        return cachedDb;
      }
    }
  } catch {
    // ignore storage errors
  }
  cachedDb = createSeedDatabase('static-demo-hash');
  saveStaticDb();
  return cachedDb;
}

function saveStaticDb(): void {
  if (!cachedDb) return;
  try {
    window.localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(cachedDb));
  } catch {
    // ignore quota errors
  }
}

function getCurrentUser(db: PlatformDatabase, token: string | null): UserAccount {
  const tokenUserId = token?.startsWith('static_') ? token.slice('static_'.length) : null;
  const savedUserId = (() => {
    try {
      return window.localStorage.getItem(USER_STORAGE_KEY);
    } catch {
      return null;
    }
  })();
  const id = tokenUserId || savedUserId || 'u_demo_student';
  return (
    db.users.find((u) => u.id === id && u.accountStatus === 'active') ??
    db.users.find((u) => u.id === 'u_demo_student') ??
    db.users[0]
  );
}

function toPublicProfile(user: UserAccount): PublicProfile {
  return {
    id: user.id,
    displayName: user.displayName,
    age: user.age,
    gender: user.gender,
    universityId: user.universityId,
    universityName: user.universityName,
    campus: user.campus,
    degree: user.degree,
    yearOfStudy: user.yearOfStudy,
    bio: user.bio,
    interests: user.interests,
    hobbies: user.hobbies,
    lifestyle: user.lifestyle,
    visibleIntentions: user.visibleIntentions,
    preferredConnectionTypes: user.preferredConnectionTypes,
    approximateArea: user.approximateArea,
    approximateDistanceKm: user.approximateDistanceKm,
    photos: user.photos,
    avatarColor: user.avatarColor,
    ageVerified: user.ageVerified,
    universityVerified: user.universityVerified,
    participationScore: user.participationScore,
    isDemoFictional: user.isDemoFictional,
    followerCount: user.followerCount,
    followingCount: user.followingCount,
  };
}

function calcAge(dobIso: string): number {
  const dob = new Date(dobIso);
  if (Number.isNaN(dob.getTime())) return 0;
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) age -= 1;
  return age;
}

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function handleStaticApiFallback<T>(
  rawPath: string,
  options: RequestInit = {},
  token: string | null = null
): Promise<T> {
  const db = loadStaticDb();
  const method = (options.method || 'GET').toUpperCase();
  const url = new URL(rawPath, 'https://vibes.local');
  const pathname = url.pathname;
  const body =
    typeof options.body === 'string' && options.body.trim()
      ? (JSON.parse(options.body) as Record<string, unknown>)
      : {};
  const me = getCurrentUser(db, token);

  // Health & universities
  if (pathname === '/api/health') {
    return { status: 'ok', service: 'vibes-static' } as T;
  }
  if (pathname === '/api/universities') {
    return { universities: db.universities.filter((u) => u.active) } as T;
  }

  // Auth
  if (pathname === '/api/auth/request-otp' && method === 'POST') {
    const email = String(body.email || '').toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      throw new Error('Please provide a valid email address.');
    }
    const disposable = ['mailinator.com', 'tempmail.com', '10minutemail.com', 'guerrillamail.com', 'yopmail.com'];
    const domain = email.split('@')[1] || '';
    if (disposable.includes(domain)) {
      throw new Error('Disposable burner emails are not accepted on Vibes.');
    }
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      throw new Error('An account with this email already exists. Please sign in.');
    }
    const code = String(Math.floor(100000 + Math.random() * 900000));
    otpMap.set(email, code);
    return {
      sent: true,
      verificationMode: 'open_email',
      university: null,
      deliveryMode: 'preview',
      previewVerificationCode: code,
      notice: `Verification code generated for ${email}.`,
    } as T;
  }

  if (pathname === '/api/auth/register' && method === 'POST') {
    const email = String(body.email || '').toLowerCase().trim();
    const otpCode = String(body.otpCode || '').trim();
    const password = String(body.password || '');
    const displayName = String(body.displayName || '').trim();
    const dateOfBirth = String(body.dateOfBirth || '');

    if (!email || !otpCode || !password || !displayName || !dateOfBirth) {
      throw new Error('All required fields must be completed.');
    }
    if (!body.acceptedTerms || !body.acceptedPopia || !body.ageAttestation) {
      throw new Error('Please accept the Terms, POPIA privacy policy, and 18+ confirmation.');
    }
    if (password.length < 8) {
      throw new Error('Password must be at least 8 characters.');
    }
    if (otpMap.get(email) !== otpCode) {
      throw new Error('Invalid or expired email verification code.');
    }
    const age = calcAge(dateOfBirth);
    if (age < 18 || age > 99) {
      throw new Error('Vibes is strictly restricted to adults aged 18 and older.');
    }
    otpMap.delete(email);

    const cityArea = String(body.cityArea || 'Cape Town').trim().slice(0, 60);
    const affiliation = String(body.affiliation || 'Vibes Community').trim().slice(0, 100);
    const intentions = Array.isArray(body.intentions) && body.intentions.length > 0
      ? (body.intentions as RelationshipIntention[])
      : (['dating', 'social_connections'] as RelationshipIntention[]);

    const newUser: UserAccount = {
      id: makeId('u'),
      role: 'student',
      accountStatus: 'active',
      displayName: displayName.slice(0, 40),
      email,
      dateOfBirth,
      age,
      gender: String(body.gender || 'Woman'),
      universityId: 'open_community',
      universityName: affiliation,
      campus: cityArea,
      degree: 'Community Member',
      yearOfStudy: 'Member',
      bio: String(body.bio || 'Here for real connections, great coffee, and weekend adventures.').slice(0, 400),
      interests: Array.isArray(body.interests) && body.interests.length > 0
        ? (body.interests as string[]).slice(0, 8)
        : ['Music', 'Food', 'Travel'],
      hobbies: ['Coffee', 'Live music'],
      lifestyle: { socialEnergy: 'Balanced', weekends: 'Socials & exploring', smoking: 'Never', fitness: 'Active' },
      intentions,
      visibleIntentions: intentions.filter((i) => i !== 'friends_with_benefits'),
      preferredConnectionTypes: ['Coffee dates', 'Live events'],
      approximateArea: cityArea,
      approximateDistanceKm: 2,
      photos: [],
      avatarColor: '#E85D75',
      ageVerified: true,
      universityVerified: false,
      participationScore: 10,
      dailyDiscoveryUsed: 0,
      dailyDiscoveryBaseLimit: db.participationConfig.baseDailyDiscoveryLimit,
      dailyDiscoveryBonus: 2,
      isDemoFictional: false,
      followerCount: 0,
      followingCount: 0,
      preferences: {
        minAge: 18,
        maxAge: 35,
        maxDistanceKm: 40,
        discoverable: true,
        allowCrossUniversity: true,
        preferredGenders: ['Woman', 'Man', 'Non-binary'],
        preferredIntentions: intentions,
        visibleIntentions: intentions.filter((i) => i !== 'friends_with_benefits'),
        showSocialActivityOnProfile: true,
        incognitoMode: false,
      },
      popiaConsentAt: new Date().toISOString(),
      termsAcceptedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      blockedUserIds: [],
      followingUserIds: [],
      joinedCommunityIds: ['c_student_life'],
    };

    db.users.push(newUser);
    const pwHash = await hashStaticPassword(password);
    saveStaticHash(newUser.id, pwHash);
    saveStaticDb();
    try {
      window.localStorage.setItem(USER_STORAGE_KEY, newUser.id);
    } catch {
      // ignore
    }
    return { pendingVerification: false, token: `static_${newUser.id}`, user: newUser } as T;
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const email = String(body.email || '').toLowerCase().trim();
    const password = String(body.password || '');
    const user = db.users.find((u) => u.email.toLowerCase() === email);
    if (!user) throw new Error('Invalid credentials.');
    const hashes = loadStaticHashes();
    const savedHash = hashes[user.id];
    if (savedHash) {
      const [salt] = savedHash.split(':');
      const checkHash = await hashStaticPassword(password, salt);
      if (checkHash !== savedHash) throw new Error('Invalid credentials.');
    } else if (password !== 'VibesDemo2026!') {
      throw new Error('Invalid credentials.');
    }
    try {
      window.localStorage.setItem(USER_STORAGE_KEY, user.id);
    } catch {
      // ignore
    }
    return { token: `static_${user.id}`, user } as T;
  }

  if (pathname === '/api/auth/demo-switch' && method === 'POST') {
    const targetId = String(body.userId || 'u_demo_student');
    const target = db.users.find((u) => u.id === targetId && u.isDemoFictional) ?? db.users[0];
    try {
      window.localStorage.setItem(USER_STORAGE_KEY, target.id);
    } catch {
      // ignore
    }
    return { token: `static_${target.id}`, user: target } as T;
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    try {
      window.localStorage.removeItem(USER_STORAGE_KEY);
    } catch {
      // ignore
    }
    return { ok: true } as T;
  }

  // Current user
  if (pathname === '/api/me') {
    if (method === 'GET') return { user: me } as T;
    if (method === 'PATCH') {
      Object.assign(me, body);
      saveStaticDb();
      return { user: me } as T;
    }
    if (method === 'DELETE') {
      db.users = db.users.filter((u) => u.id !== me.id);
      saveStaticDb();
      return { deleted: true } as T;
    }
  }
  if (pathname === '/api/me/export') {
    return { exportedAt: new Date().toISOString(), account: me } as T;
  }

  // Video Feeds
  if (pathname === '/api/videos/feed') {
    const tab = url.searchParams.get('tab') === 'following' ? 'following' : 'for_you';
    const authorIdsParam = url.searchParams.get('authorIds')?.split(',').map((s) => s.trim()).filter(Boolean) || null;

    const visibleVideos = db.videos.filter((v) => {
      const author = db.users.find((u) => u.id === v.authorId);
      if (!author || author.accountStatus !== 'active' || !author.ageVerified || author.age < 18) return false;
      if (me.blockedUserIds.includes(author.id) || author.blockedUserIds.includes(me.id)) return false;
      if (author.id !== me.id && (!author.preferences.discoverable || author.preferences.incognitoMode)) return false;
      if (authorIdsParam && !authorIdsParam.includes(author.id)) return false;
      if (tab === 'following' && !me.followingUserIds.includes(author.id) && author.id !== me.id) return false;
      return true;
    });

    const userSignalPhrases = [...me.interests, ...me.hobbies]
      .map((s) => s.toLowerCase().trim())
      .filter(Boolean);
    const userSignalTokens = Array.from(
      new Set(
        userSignalPhrases
          .flatMap((phrase) => phrase.split(/[\s,&/]+/))
          .filter((token) => token.length > 2)
      )
    );
    const likedCommunities = new Set(
      db.videos
        .filter((vid) => vid.likeUserIds.includes(me.id))
        .map((vid) => vid.communityName.toLowerCase())
    );

    const scoreVideoForUser = (v: SocialVideo) => {
      const author = db.users.find((u) => u.id === v.authorId)!;
      const haystack = `${v.communityName} ${v.title} ${v.caption} ${author.interests.join(' ')} ${author.hobbies.join(' ')}`.toLowerCase();
      let score = 0;
      for (const phrase of userSignalPhrases) {
        if (haystack.includes(phrase)) score += 25;
      }
      for (const token of userSignalTokens) {
        if (haystack.includes(token)) score += 8;
      }
      if (likedCommunities.has(v.communityName.toLowerCase())) score += 22;
      if (me.followingUserIds.includes(author.id)) score += 12;
      if (v.isIntroProfileVideo) score += 6;
      score += Math.min(18, v.likeUserIds.length * 2 + Math.floor(v.viewCount / 150));
      return score;
    };

    const ordered = authorIdsParam
      ? [...visibleVideos].sort(
          (a, b) =>
            Number(b.isIntroProfileVideo) - Number(a.isIntroProfileVideo) ||
            scoreVideoForUser(b) - scoreVideoForUser(a)
        )
      : tab === 'following'
        ? [...visibleVideos].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        : [...visibleVideos].sort(
            (a, b) =>
              scoreVideoForUser(b) - scoreVideoForUser(a) ||
              b.createdAt.localeCompare(a.createdAt)
          );

    const items = ordered.map((video) => {
      const author = db.users.find((u) => u.id === video.authorId)!;
      return {
        video,
        author: toPublicProfile(author),
        authorVideoCount: db.videos.filter((v) => v.authorId === author.id).length,
        recentPosts: author.preferences.showSocialActivityOnProfile
          ? db.posts.filter((p) => p.authorId === author.id).slice(0, 2)
          : [],
      };
    });

    return {
      items,
      allowance: {
        used: me.dailyDiscoveryUsed,
        total: me.dailyDiscoveryBaseLimit + me.dailyDiscoveryBonus,
        bonus: me.dailyDiscoveryBonus,
        participationScore: me.participationScore,
      },
    } as T;
  }

  if (pathname === '/api/videos' && method === 'POST') {
    const newVideo: SocialVideo = {
      id: makeId('vid'),
      authorId: me.id,
      title: String(body.title || 'New Vibe').slice(0, 90),
      caption: String(body.caption || '').slice(0, 240),
      communityName: String(body.communityName || 'General'),
      durationSec: 15,
      coverImageUrl: typeof body.coverImageUrl === 'string' ? body.coverImageUrl : undefined,
      videoUrl: typeof body.videoUrl === 'string' ? body.videoUrl : undefined,
      accentColor: me.avatarColor || '#E85D75',
      isIntroProfileVideo: Boolean(body.isIntroProfileVideo),
      likeUserIds: [],
      viewCount: 1,
      createdAt: new Date().toISOString(),
    };
    db.videos.unshift(newVideo);
    me.participationScore += 10;
    saveStaticDb();
    return { video: newVideo, participationScore: me.participationScore, dailyDiscoveryBonus: me.dailyDiscoveryBonus } as T;
  }

  if (pathname.startsWith('/api/videos/') && pathname.endsWith('/like') && method === 'POST') {
    const videoId = pathname.split('/')[3];
    const video = db.videos.find((v) => v.id === videoId);
    if (!video) throw new Error('Video not found.');
    const idx = video.likeUserIds.indexOf(me.id);
    if (idx >= 0) video.likeUserIds.splice(idx, 1);
    else video.likeUserIds.push(me.id);
    saveStaticDb();
    return { likeUserIds: video.likeUserIds } as T;
  }

  // Profile detail
  if (pathname.startsWith('/api/profiles/')) {
    const profileId = pathname.split('/')[3];
    const target = db.users.find((u) => u.id === profileId && u.accountStatus === 'active');
    if (!target) throw new Error('Profile not found.');
    const match = db.matches.find((m) => m.status === 'active' && m.userIds.includes(me.id) && m.userIds.includes(target.id));
    return {
      profile: toPublicProfile(target),
      videos: db.videos.filter((v) => v.authorId === target.id),
      posts: db.posts.filter((p) => p.authorId === target.id),
      isMatched: Boolean(match),
      matchId: match?.id ?? null,
    } as T;
  }

  // Discover & Connect
  if (pathname === '/api/discover') {
    const candidates = db.users
      .filter((u) => u.id !== me.id && u.role === 'student' && u.accountStatus === 'active')
      .map((u) => ({
        profile: toPublicProfile(u),
        recentPosts: db.posts.filter((p) => p.authorId === u.id).slice(0, 2),
      }));
    return {
      candidates,
      allowance: {
        used: me.dailyDiscoveryUsed,
        total: me.dailyDiscoveryBaseLimit + me.dailyDiscoveryBonus,
        base: me.dailyDiscoveryBaseLimit,
        bonus: me.dailyDiscoveryBonus,
        participationScore: me.participationScore,
      },
      sponsoredDiscovery: null,
    } as T;
  }

  if (pathname === '/api/discover/action' && method === 'POST') {
    const targetUserId = String(body.targetUserId || '');
    const action = String(body.action || 'like');
    const target = db.users.find((u) => u.id === targetUserId);
    if (!target) throw new Error('Member not found.');
    if (action === 'skip') return { matched: false, skipped: true } as T;

    const existingMatch = db.matches.find((m) => m.status === 'active' && m.userIds.includes(me.id) && m.userIds.includes(target.id));
    if (existingMatch) {
      return { matched: true, match: existingMatch, partner: toPublicProfile(target) } as T;
    }

    const existingReverseLike = db.likes.find((l) => l.fromUserId === target.id && l.toUserId === me.id && l.status === 'pending');
    if (existingReverseLike) {
      existingReverseLike.status = 'matched';
      const match: MatchRecord = {
        id: makeId('m'),
        userIds: [me.id, target.id],
        createdAt: new Date().toISOString(),
        status: 'active',
        initiatedVia: 'discover',
      };
      db.matches.unshift(match);
      saveStaticDb();
      return { matched: true, match, partner: toPublicProfile(target) } as T;
    }

    db.likes.unshift({
      id: makeId('lk'),
      fromUserId: me.id,
      toUserId: target.id,
      intentionContext: 'dating',
      status: 'pending',
      discreetNotificationText: 'Someone new wants to connect with you.',
      createdAt: new Date().toISOString(),
    });
    me.dailyDiscoveryUsed += 1;
    saveStaticDb();
    return { matched: false, allowance: { used: me.dailyDiscoveryUsed, total: me.dailyDiscoveryBaseLimit + me.dailyDiscoveryBonus } } as T;
  }

  // Connections & Messages
  if (pathname === '/api/connections') {
    const incomingRequests = db.likes
      .filter((l) => l.toUserId === me.id && l.status === 'pending')
      .map((l) => {
        const sender = db.users.find((u) => u.id === l.fromUserId) ?? db.users[0];
        return {
          id: l.id,
          discreetNotificationText: l.discreetNotificationText,
          isSensitiveIntention: false,
          createdAt: l.createdAt,
          senderPreview: toPublicProfile(sender),
          note: l.note,
        };
      });
    const activeMatches = db.matches
      .filter((m) => m.status === 'active' && m.userIds.includes(me.id))
      .map((match) => {
        const partnerId = match.userIds.find((id) => id !== me.id) ?? me.id;
        const partner = db.users.find((u) => u.id === partnerId) ?? db.users[0];
        const msgs = db.messages.filter((msg) => msg.matchId === match.id);
        return {
          match,
          partner: toPublicProfile(partner),
          lastMessage: msgs[msgs.length - 1] ?? null,
          unreadCount: msgs.filter((msg) => msg.senderId !== me.id && !msg.read).length,
        };
      });
    return { incomingRequests, activeMatches } as T;
  }

  if (pathname === '/api/connections/respond' && method === 'POST') {
    const like = db.likes.find((l) => l.id === body.likeId && l.toUserId === me.id);
    if (!like) throw new Error('Connection request not found.');
    if (body.decision === 'decline') {
      like.status = 'declined';
      saveStaticDb();
      return { accepted: false } as T;
    }
    like.status = 'matched';
    const match: MatchRecord = {
      id: makeId('m'),
      userIds: [like.fromUserId, like.toUserId],
      createdAt: new Date().toISOString(),
      status: 'active',
      initiatedVia: 'discover',
    };
    db.matches.unshift(match);
    saveStaticDb();
    const partner = db.users.find((u) => u.id === like.fromUserId) ?? db.users[0];
    return { accepted: true, match, partner: toPublicProfile(partner) } as T;
  }

  if (pathname.startsWith('/api/messages/')) {
    const matchId = pathname.split('/')[3];
    if (method === 'GET') {
      return { messages: db.messages.filter((m) => m.matchId === matchId) } as T;
    }
    if (method === 'POST') {
      const msg: DirectMessage = {
        id: makeId('msg'),
        matchId,
        senderId: me.id,
        body: String(body.body || '').trim(),
        createdAt: new Date().toISOString(),
        read: false,
      };
      db.messages.push(msg);
      saveStaticDb();
      return { message: msg } as T;
    }
  }

  // Social Feed
  if (pathname === '/api/social/feed') {
    const tab = url.searchParams.get('tab') || 'main';
    const communityId = url.searchParams.get('communityId') || 'all';
    let posts = db.posts.filter((p) => !me.blockedUserIds.includes(p.authorId));
    if (tab === 'following') posts = posts.filter((p) => me.followingUserIds.includes(p.authorId) || p.authorId === me.id);
    if (tab === 'trending') posts = [...posts].sort((a, b) => b.likeUserIds.length - a.likeUserIds.length);
    if (communityId && communityId !== 'all') posts = posts.filter((p) => p.communityId === communityId);
    return { posts, communities: db.communities, events: db.events, sponsoredPost: null } as T;
  }

  if (pathname === '/api/social/posts' && method === 'POST') {
    const comm = db.communities.find((c) => c.id === body.communityId) ?? db.communities[0];
    const post: SocialPost = {
      id: makeId('p'),
      authorId: me.id,
      authorName: me.displayName,
      authorAge: me.age,
      authorUniversity: me.universityName,
      authorCampus: me.campus,
      authorPhoto: me.photos[0],
      authorAvatarColor: me.avatarColor,
      communityId: comm.id,
      communityName: comm.name,
      universityId: me.universityId,
      postType: (body.postType as SocialPost['postType']) || 'thought',
      content: String(body.content || '').trim(),
      likeUserIds: [],
      comments: [],
      createdAt: new Date().toISOString(),
    };
    db.posts.unshift(post);
    me.participationScore += 10;
    saveStaticDb();
    return { post, participationScore: me.participationScore, dailyDiscoveryBonus: me.dailyDiscoveryBonus } as T;
  }

  if (pathname.startsWith('/api/social/posts/') && pathname.endsWith('/like') && method === 'POST') {
    const postId = pathname.split('/')[4];
    const post = db.posts.find((p) => p.id === postId);
    if (!post) throw new Error('Post not found.');
    const idx = post.likeUserIds.indexOf(me.id);
    if (idx >= 0) post.likeUserIds.splice(idx, 1);
    else post.likeUserIds.push(me.id);
    saveStaticDb();
    return { likeUserIds: post.likeUserIds } as T;
  }

  if (pathname.startsWith('/api/social/posts/') && pathname.endsWith('/comments') && method === 'POST') {
    const postId = pathname.split('/')[4];
    const post = db.posts.find((p) => p.id === postId);
    if (!post) throw new Error('Post not found.');
    const comment = {
      id: makeId('cm'),
      postId,
      authorId: me.id,
      authorName: me.displayName,
      authorUniversity: me.universityName,
      body: String(body.body || '').trim(),
      createdAt: new Date().toISOString(),
    };
    post.comments.push(comment);
    me.participationScore += 4;
    saveStaticDb();
    return { comment, participationScore: me.participationScore, dailyDiscoveryBonus: me.dailyDiscoveryBonus } as T;
  }

  if (pathname.startsWith('/api/social/follow/') && method === 'POST') {
    const targetId = pathname.split('/')[4];
    const idx = me.followingUserIds.indexOf(targetId);
    if (idx >= 0) me.followingUserIds.splice(idx, 1);
    else me.followingUserIds.push(targetId);
    saveStaticDb();
    return { followingUserIds: me.followingUserIds } as T;
  }

  if (pathname.startsWith('/api/social/communities/') && pathname.endsWith('/join') && method === 'POST') {
    const commId = pathname.split('/')[4];
    const comm = db.communities.find((c) => c.id === commId);
    if (!comm) throw new Error('Community not found.');
    const idx = me.joinedCommunityIds.indexOf(commId);
    if (idx >= 0) {
      me.joinedCommunityIds.splice(idx, 1);
      comm.memberCount = Math.max(0, comm.memberCount - 1);
    } else {
      me.joinedCommunityIds.push(commId);
      comm.memberCount += 1;
    }
    saveStaticDb();
    return {
      joinedCommunityIds: me.joinedCommunityIds,
      community: comm,
      participationScore: me.participationScore,
      dailyDiscoveryBonus: me.dailyDiscoveryBonus,
    } as T;
  }

  // AI Discover (client keyword matching fallback)
  if (pathname === '/api/ai/discover' && method === 'POST') {
    const q = String(body.prompt || '').toLowerCase();
    const terms = q.split(/\s+/).filter((w) => w.length > 2);
    const candidates = db.users.filter((u) => u.id !== me.id && u.role === 'student' && u.accountStatus === 'active');
    const scored = candidates.map((u) => {
      const userVideosText = db.videos
        .filter((v) => v.authorId === u.id)
        .map((v) => `${v.title} ${v.caption} ${v.communityName}`)
        .join(' ');
      const hay = `${u.displayName} ${u.gender} ${u.bio} ${u.interests.join(' ')} ${u.hobbies.join(' ')} ${u.intentions.join(' ')} ${u.approximateArea} ${userVideosText}`.toLowerCase();
      let score = 0;
      for (const t of terms) {
        if (hay.includes(t)) score += 2;
      }
      if (q.includes('women') && u.gender === 'Woman') score += 3;
      if (q.includes('men') && u.gender === 'Man') score += 3;
      return { user: u, score };
    });
    scored.sort((a, b) => b.score - a.score);
    const matched = (scored.some((s) => s.score > 0) ? scored.filter((s) => s.score > 0) : scored).slice(0, 4);
    return {
      reply: `Found ${matched.length} creators whose video profiles and interests align with “${String(body.prompt || '')}”.`,
      matchedMembers: matched.map((m) => ({
        profile: toPublicProfile(m.user),
        reason: `Shares vibes in ${m.user.interests.slice(0, 3).join(', ')} around ${m.user.approximateArea}`,
      })),
      matchedCommunities: db.communities.slice(0, 2),
      matchedEvents: db.events.slice(0, 2),
      matchedListings: db.listings.slice(0, 2),
      dateIdeas: ['Golden-hour botanical picnic', 'Vinyl listening bar & gelato walk', 'Coastal sunrise coffee run'],
    } as T;
  }

  // Safety
  if (pathname === '/api/safety/unmatch' && method === 'POST') {
    const match = db.matches.find((m) => m.id === body.matchId);
    if (match) match.status = 'unmatched';
    saveStaticDb();
    return { unmatched: true } as T;
  }
  if (pathname === '/api/safety/block' && method === 'POST') {
    const tid = String(body.targetUserId || '');
    if (tid && !me.blockedUserIds.includes(tid)) me.blockedUserIds.push(tid);
    saveStaticDb();
    return { blockedUserIds: me.blockedUserIds } as T;
  }
  if (pathname === '/api/safety/report' && method === 'POST') {
    const report: SafetyReport = {
      id: makeId('rep'),
      reporterId: me.id,
      targetType: (body.targetType as SafetyReport['targetType']) || 'profile',
      targetId: String(body.targetId || ''),
      reason: String(body.reason || 'Safety report'),
      details: String(body.details || ''),
      status: 'open',
      createdAt: new Date().toISOString(),
    };
    db.reports.unshift(report);
    saveStaticDb();
    return { report } as T;
  }

  // Marketplace
  if (pathname === '/api/marketplace') {
    const category = url.searchParams.get('category') || 'all';
    const q = (url.searchParams.get('q') || '').toLowerCase();
    const listings = db.listings.filter((l) => {
      if (category !== 'all' && l.category !== category) return false;
      if (q && !`${l.title} ${l.description} ${l.businessName}`.toLowerCase().includes(q)) return false;
      return true;
    });
    return {
      listings,
      events: db.events,
      dateRequests: db.dateRequests,
      proposals: db.proposals,
      bookings: db.bookings,
      sponsoredListing: null,
    } as T;
  }

  if (pathname === '/api/marketplace/listings' && method === 'POST') {
    const listing: MarketplaceListing = {
      id: makeId('lst'),
      providerId: me.id,
      providerName: me.displayName,
      businessName: String(body.businessName || me.displayName),
      category: (body.category as MarketplaceCategory) || 'date_planners',
      title: String(body.title || 'Custom Experience'),
      description: String(body.description || ''),
      serviceAreas: Array.isArray(body.serviceAreas) ? (body.serviceAreas as string[]) : ['Cape Town'],
      priceZar: Number(body.priceZar || 500),
      pricingModel: String(body.pricingModel || 'Fixed package'),
      packages: [{ name: 'Standard Package', description: String(body.description || ''), priceZar: Number(body.priceZar || 500) }],
      rating: 5.0,
      reviewCount: 0,
      verifiedProvider: true,
      availability: ['Weekends'],
      cancellationPolicy: 'Free reschedule 48h prior',
      isDemoFictional: false,
    };
    db.listings.unshift(listing);
    saveStaticDb();
    return { listing } as T;
  }

  if (pathname === '/api/marketplace/date-requests' && method === 'POST') {
    const dr: DatePlanRequest = {
      id: makeId('dr'),
      matchId: String(body.matchId || ''),
      requesterId: me.id,
      partnerId: '',
      locationArea: String(body.locationArea || 'Cape Town'),
      budgetZar: Number(body.budgetZar || 900),
      preferredDate: String(body.preferredDate || ''),
      interests: Array.isArray(body.interests) ? (body.interests as string[]) : [],
      notes: String(body.notes || ''),
      status: 'proposals_received',
      createdAt: new Date().toISOString(),
    };
    db.dateRequests.unshift(dr);
    const total = Number(body.budgetZar || 900);
    const proposal: PlannerProposal = {
      id: makeId('prop'),
      requestId: dr.id,
      plannerId: 'u_planner_1',
      plannerName: 'Nadia J.',
      businessName: 'Cape Twilight Curators',
      packageTitle: `Curated ${dr.locationArea} Date Itinerary`,
      itinerarySummary: 'Golden-hour scenic setup, artisan platter, and reserved acoustic lounge table.',
      totalPriceZar: total,
      platformFeeZar: Math.round(total * 0.3),
      providerPayoutZar: Math.round(total * 0.7),
      verified: true,
      rating: 4.9,
      status: 'submitted',
    };
    db.proposals.unshift(proposal);
    saveStaticDb();
    return { dateRequest: dr, proposals: [proposal] } as T;
  }

  if (pathname === '/api/marketplace/bookings' && method === 'POST') {
    const listing = db.listings.find((l) => l.id === body.listingId);
    const proposal = db.proposals.find((p) => p.id === body.proposalId);
    const price = proposal?.totalPriceZar ?? listing?.priceZar ?? 650;
    const booking: BookingRecord = {
      id: makeId('bk'),
      listingId: listing?.id,
      proposalId: proposal?.id,
      customerId: me.id,
      providerId: proposal?.plannerId ?? listing?.providerId ?? 'u_planner_1',
      providerName: proposal?.businessName ?? listing?.businessName ?? 'Vibes Partner',
      title: proposal?.packageTitle ?? listing?.title ?? 'Curated Experience',
      scheduledDate: String(body.scheduledDate || new Date().toISOString().slice(0, 10)),
      totalPriceZar: price,
      platformCommissionZar: Math.round(price * 0.3),
      providerPayoutZar: Math.round(price * 0.7),
      paymentGateway: (body.paymentGateway as BookingRecord['paymentGateway']) || 'paystack_za',
      paymentStatus: 'paid_escrow',
      bookingStatus: 'confirmed',
      createdAt: new Date().toISOString(),
    };
    db.bookings.unshift(booking);
    saveStaticDb();
    return { booking } as T;
  }

  if (pathname.startsWith('/api/marketplace/bookings/') && pathname.endsWith('/action') && method === 'POST') {
    const bookingId = pathname.split('/')[4];
    const booking = db.bookings.find((b) => b.id === bookingId);
    if (!booking) throw new Error('Booking not found.');
    if (body.action === 'complete') {
      booking.bookingStatus = 'completed';
      booking.paymentStatus = 'released_to_provider';
    } else if (body.action === 'cancel_refund') {
      booking.bookingStatus = 'cancelled';
      booking.paymentStatus = 'refunded';
    } else if (body.action === 'review') {
      booking.review = { rating: Number(body.rating || 5), comment: String(body.comment || ''), createdAt: new Date().toISOString() };
    }
    saveStaticDb();
    return { booking } as T;
  }

  // Ads & Admin
  if (pathname === '/api/ads/dashboard') {
    return {
      campaigns: db.campaigns,
      universities: db.universities,
      contractOptions: [{ id: 'four_month', label: '4-Month Partner Contract', priceZar: 14500, notes: 'Fixed upfront rate' }],
    } as T;
  }

  if (pathname === '/api/ads/campaigns' && method === 'POST') {
    const campaign: AdCampaign = {
      id: makeId('ad'),
      advertiserId: me.id,
      businessName: String(body.businessName || me.displayName),
      headline: String(body.headline || ''),
      bodyCopy: String(body.bodyCopy || ''),
      ctaLabel: String(body.ctaLabel || 'Learn More'),
      destinationUrl: 'https://vibes.app',
      placement: (body.placement as AdCampaign['placement']) || 'social_feed',
      targetUniversityIds: [],
      targetInterests: Array.isArray(body.targetInterests) ? (body.targetInterests as string[]) : [],
      planType: 'seven_day_trial',
      contractPriceZar: 0,
      status: 'pending_approval',
      impressions: 0,
      uniqueReach: 0,
      clicks: 0,
      engagements: 0,
      verifiedEnquiries: 0,
      attributablePurchases: 0,
      frequencyCapPerUserDaily: 2,
      createdAt: new Date().toISOString(),
      trialEndsAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
    };
    db.campaigns.unshift(campaign);
    saveStaticDb();
    return { campaign } as T;
  }

  if (pathname === '/api/admin/overview') {
    return {
      universities: db.universities,
      users: db.users.map((u) => ({
        id: u.id,
        displayName: u.displayName,
        role: u.role,
        universityName: u.universityName,
        age: u.age,
        ageVerified: u.ageVerified,
        universityVerified: u.universityVerified,
        accountStatus: u.accountStatus,
        participationScore: u.participationScore,
        isDemoFictional: u.isDemoFictional,
      })),
      reports: db.reports,
      campaigns: db.campaigns,
      listings: db.listings,
      auditLogs: db.auditLogs,
      verificationRequests: db.verificationRequests,
      participationConfig: db.participationConfig,
      metrics: {
        totalStudents: db.users.filter((u) => u.role === 'student' && u.accountStatus === 'active').length,
        pendingVerifications: db.verificationRequests.filter((v) => v.status === 'pending').length,
        activeMatches: db.matches.filter((m) => m.status === 'active').length,
        openReports: db.reports.filter((r) => r.status === 'open').length,
        totalBookings: db.bookings.length,
        totalBookingVolumeZar: db.bookings.reduce((sum, b) => sum + b.totalPriceZar, 0),
        platformCommissionZar: db.bookings.reduce((sum, b) => sum + b.platformCommissionZar, 0),
      },
    } as T;
  }

  if (pathname === '/api/admin/participation' && method === 'PATCH') {
    db.participationConfig = { ...db.participationConfig, ...(body as Partial<ParticipationConfig>) };
    saveStaticDb();
    return { participationConfig: db.participationConfig } as T;
  }

  return { ok: true } as T;
}
