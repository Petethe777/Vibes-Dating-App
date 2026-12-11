import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { runAiDiscovery } from './src/server/aiService.ts';
import { sendOtpEmail } from './src/server/emailService.ts';
import {
  extractEmailDomain,
  isBlockedAlumniOrPublicDomain,
  isDisposableEmail,
  isEligibleAdult,
  isValidEmailSyntax,
  isValidUniversityHostname,
  moderateTextContent,
  validateSafeDocumentImageDataUrl,
  validateSafeImageUrl,
} from './src/server/moderation.ts';
import {
  awardParticipationPoints,
  checkAndRecordPostCooldown,
  createOtpChallenge,
  createSession,
  getDb,
  getUserIdFromToken,
  hashPassword,
  revokeSession,
  saveDb,
  toPublicProfile,
  verifyOtpChallenge,
  verifyPassword,
} from './src/server/store.ts';
import type {
  AdCampaign,
  BookingRecord,
  MarketplaceCategory,
  RelationshipIntention,
  StudentVerificationRequest,
  UserAccount,
  UserRole,
} from './src/types/vibes.ts';

dotenv.config();

interface AuthedRequest extends Request {
  currentUser?: UserAccount;
  bearerToken?: string;
}

const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip ?? 'local'}:${req.path}`;
    const now = Date.now();
    const record = rateLimitMap.get(key);
    if (!record || now > record.resetAt) {
      rateLimitMap.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (record.count >= maxRequests) {
      return res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
    }
    record.count += 1;
    return next();
  };
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  const token = header.slice('Bearer '.length).trim();
  const userId = getUserIdFromToken(token);
  if (!userId) {
    return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
  const db = getDb();
  const user = db.users.find((u) => u.id === userId);
  if (!user) {
    return res.status(401).json({ error: 'Account not found.' });
  }
  if (user.accountStatus === 'pending_verification') {
    return res.status(403).json({
      error: 'Your student verification is still pending Trust & Safety review.',
    });
  }
  if (user.accountStatus === 'banned' || user.accountStatus === 'suspended') {
    return res.status(403).json({ error: `Account is currently ${user.accountStatus}. Contact trust@vibescampus.app.` });
  }
  req.currentUser = user;
  req.bearerToken = token;
  return next();
}

function requireRole(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.currentUser || !roles.includes(req.currentUser.role)) {
      return res.status(403).json({ error: 'Insufficient permissions for this workspace.' });
    }
    return next();
  };
}

function addAudit(actor: UserAccount, action: string, targetType: string, targetId: string, reason: string) {
  const db = getDb();
  db.auditLogs.unshift({
    id: `aud_${crypto.randomUUID().slice(0, 8)}`,
    actorId: actor.id,
    actorName: actor.displayName,
    action,
    targetType,
    targetId,
    reason,
    createdAt: new Date().toISOString(),
  });
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const PORT = Number(process.env.PORT ?? 3000);

  app.use(express.json({ limit: '2mb' }));

  // Health
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'vibes-platform' });
  });

  // Public university list (for onboarding & filtering)
  app.get('/api/universities', (_req, res) => {
    const db = getDb();
    res.json({ universities: db.universities.filter((u) => u.active) });
  });

  // Request one-time email verification code (open to everyone 18+ — no university domain required)
  app.post('/api/auth/request-otp', rateLimit(10, 60_000), async (req, res) => {
    const { email } = req.body as { email?: string };
    if (!email || typeof email !== 'string' || !isValidEmailSyntax(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    const cleanEmail = email.toLowerCase().trim();
    if (isDisposableEmail(cleanEmail)) {
      return res.status(400).json({ error: 'Disposable burner emails are not accepted on Vibes.' });
    }

    const db = getDb();
    const existing = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
    }

    const domain = extractEmailDomain(cleanEmail);
    const matchedUniversity = db.universities.find((u) => u.active && u.domain.toLowerCase() === domain) ?? null;

    const code = createOtpChallenge(cleanEmail);
    try {
      const delivery = await sendOtpEmail(cleanEmail, code, matchedUniversity?.name || 'Vibes Community');
      return res.json({
        sent: true,
        verificationMode: 'open_email',
        university: matchedUniversity,
        deliveryMode: delivery.deliveryMode,
        previewVerificationCode: delivery.previewVerificationCode,
        notice: delivery.notice,
      });
    } catch (err) {
      return res.status(502).json({
        error: err instanceof Error ? `Could not deliver OTP email: ${err.message}` : 'Email delivery failed.',
      });
    }
  });

  // Open registration for everyone aged 18+ with email OTP + POPIA consent
  app.post('/api/auth/register', rateLimit(10, 60_000), (req, res) => {
    const body = req.body as {
      email?: string;
      otpCode?: string;
      password?: string;
      displayName?: string;
      dateOfBirth?: string;
      gender?: string;
      cityArea?: string;
      affiliation?: string;
      degree?: string;
      yearOfStudy?: string;
      universityId?: string;
      campus?: string;
      bio?: string;
      intentions?: RelationshipIntention[];
      interests?: string[];
      acceptedTerms?: boolean;
      acceptedPopia?: boolean;
      ageAttestation?: boolean;
    };

    if (!body.email || !body.otpCode || !body.password || !body.displayName || !body.dateOfBirth) {
      return res.status(400).json({ error: 'All required verification fields must be completed.' });
    }
    if (!body.acceptedTerms || !body.acceptedPopia || !body.ageAttestation) {
      return res.status(400).json({ error: 'You must accept the Terms, Community Guidelines, POPIA privacy policy, and 18+ attestation.' });
    }
    if (body.password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }

    const cleanEmail = body.email.toLowerCase().trim();
    if (!isValidEmailSyntax(cleanEmail) || isDisposableEmail(cleanEmail)) {
      return res.status(400).json({ error: 'Please provide a valid non-disposable email address.' });
    }

    const db = getDb();
    if (db.users.some((u) => u.email.toLowerCase() === cleanEmail)) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const ageCheck = isEligibleAdult(body.dateOfBirth);
    if (!ageCheck.valid) {
      return res.status(403).json({
        error: 'Independent age verification failed: Vibes is strictly restricted to adults aged 18 and older.',
      });
    }

    const bioMod = moderateTextContent(body.bio || 'Here for real connections, great conversations, and memorable plans.');
    if (!bioMod.allowed) {
      return res.status(400).json({ error: bioMod.reason });
    }

    const otpOk = verifyOtpChallenge(cleanEmail, body.otpCode);
    if (!otpOk) {
      return res.status(400).json({ error: 'Invalid or expired email verification code.' });
    }

    const domain = extractEmailDomain(cleanEmail);
    const matchedUni = db.universities.find((u) => u.active && u.domain.toLowerCase() === domain);
    const cityArea = (body.cityArea || body.campus || matchedUni?.campuses[0] || 'Cape Town').trim().slice(0, 60);
    const affiliation = (body.affiliation || matchedUni?.name || 'Vibes Community').trim().slice(0, 100);

    const intentions: RelationshipIntention[] =
      Array.isArray(body.intentions) && body.intentions.length > 0 ? body.intentions : ['dating', 'social_connections'];

    const newUser: UserAccount = {
      id: `u_${crypto.randomUUID().slice(0, 8)}`,
      role: 'student',
      accountStatus: 'active',
      displayName: body.displayName.trim().slice(0, 40),
      email: cleanEmail,
      dateOfBirth: body.dateOfBirth,
      age: ageCheck.age,
      gender: body.gender || 'Woman',
      universityId: matchedUni?.id || 'open_community',
      universityName: affiliation,
      campus: cityArea,
      degree: (body.degree || 'Community Member').slice(0, 80),
      yearOfStudy: body.yearOfStudy || 'Member',
      bio: (body.bio || 'Here for genuine connections, good coffee, and memorable weekend plans.').slice(0, 400),
      interests: Array.isArray(body.interests) && body.interests.length > 0 ? body.interests.slice(0, 8) : ['Music', 'Food', 'Travel'],
      hobbies: ['Coffee', 'Live music'],
      lifestyle: {
        socialEnergy: 'Balanced',
        weekends: 'Socials, food spots & exploring',
        smoking: 'Never',
        fitness: 'Active',
      },
      intentions,
      visibleIntentions: intentions.filter((i) => i !== 'friends_with_benefits'),
      preferredConnectionTypes: ['Coffee dates', 'Live events'],
      approximateArea: cityArea,
      approximateDistanceKm: 2,
      photos: [],
      avatarColor: '#E85D75',
      ageVerified: true,
      universityVerified: Boolean(matchedUni),
      participationScore: 10,
      dailyDiscoveryUsed: 0,
      dailyDiscoveryBaseLimit: db.participationConfig.baseDailyDiscoveryLimit,
      dailyDiscoveryBonus: 2,
      isDemoFictional: false,
      followerCount: 0,
      followingCount: 0,
      preferences: {
        minAge: 18,
        maxAge: 28,
        maxDistanceKm: 35,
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
      verificationMethod: 'allowlist_otp',
    };

    db.users.push(newUser);
    db.passwordHashes[newUser.id] = hashPassword(body.password);
    saveDb();

    const token = createSession(newUser.id);
    return res.status(201).json({ pendingVerification: false, token, user: newUser });
  });

  // Email & password login
  app.post('/api/auth/login', rateLimit(20, 60_000), (req, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }
    const db = getDb();
    const user = db.users.find((u) => u.email.toLowerCase() === email.toLowerCase().trim());
    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }
    const storedHash = db.passwordHashes[user.id];
    if (!storedHash || !verifyPassword(password, storedHash)) {
      return res.status(401).json({ error: 'Invalid credentials.' });
    }
    if (user.accountStatus === 'pending_verification') {
      const latestReq = db.verificationRequests.find((r) => r.userId === user.id);
      if (latestReq?.status === 'rejected') {
        return res.status(403).json({
          error: `Student card verification was declined: ${latestReq.rejectionReason || 'Please re-apply with clearer proof of enrolment.'}`,
        });
      }
      return res.status(403).json({
        error: 'Your student ID card is currently awaiting Trust & Safety review. Once approved, you can sign in immediately.',
      });
    }
    if (user.accountStatus === 'banned' || user.accountStatus === 'suspended') {
      return res.status(403).json({ error: `Account is currently ${user.accountStatus}.` });
    }
    const token = createSession(user.id);
    return res.json({ token, user });
  });

  // Sandbox demo persona switcher (explicitly labelled fictional demo profiles)
  app.post('/api/auth/demo-switch', (req, res) => {
    const { userId } = req.body as { userId?: string };
    const db = getDb();
    const target = db.users.find((u) => u.id === (userId || 'u_demo_student') && u.isDemoFictional);
    if (!target) {
      return res.status(404).json({ error: 'Fictional demo account not found.' });
    }
    const token = createSession(target.id);
    return res.json({ token, user: target });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    if (req.bearerToken) revokeSession(req.bearerToken);
    res.json({ ok: true });
  });

  // Current user profile, preferences, POPIA export & account deletion
  app.get('/api/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ user: req.currentUser });
  });

  app.patch('/api/me', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const updates = req.body as Partial<UserAccount>;

    if (typeof updates.bio === 'string') {
      const mod = moderateTextContent(updates.bio);
      if (!mod.allowed) return res.status(400).json({ error: mod.reason });
      user.bio = updates.bio.trim().slice(0, 400);
    }
    if (typeof updates.displayName === 'string' && updates.displayName.trim().length >= 2) {
      user.displayName = updates.displayName.trim().slice(0, 40);
    }
    if (typeof updates.degree === 'string') user.degree = updates.degree.trim().slice(0, 80);
    if (typeof updates.campus === 'string') user.campus = updates.campus.trim().slice(0, 60);
    if (Array.isArray(updates.interests)) user.interests = updates.interests.slice(0, 10);
    if (Array.isArray(updates.hobbies)) user.hobbies = updates.hobbies.slice(0, 10);
    if (Array.isArray(updates.intentions) && updates.intentions.length > 0) {
      user.intentions = updates.intentions;
    }
    if (Array.isArray(updates.visibleIntentions)) {
      user.visibleIntentions = updates.visibleIntentions;
    }
    if (updates.preferences && typeof updates.preferences === 'object') {
      user.preferences = {
        ...user.preferences,
        ...updates.preferences,
        minAge: Math.max(18, Number(updates.preferences.minAge ?? user.preferences.minAge)),
        maxAge: Math.min(99, Number(updates.preferences.maxAge ?? user.preferences.maxAge)),
        maxDistanceKm: Math.min(200, Math.max(1, Number(updates.preferences.maxDistanceKm ?? user.preferences.maxDistanceKm))),
      };
      if (Array.isArray(updates.preferences.visibleIntentions)) {
        user.visibleIntentions = updates.preferences.visibleIntentions;
      }
    }

    saveDb();
    return res.json({ user });
  });

  app.get('/api/me/export', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const db = getDb();
    const myPosts = db.posts.filter((p) => p.authorId === user.id);
    const myMatches = db.matches.filter((m) => m.userIds.includes(user.id));
    const myBookings = db.bookings.filter((b) => b.customerId === user.id || b.providerId === user.id);
    res.json({
      exportedAt: new Date().toISOString(),
      popiaNotice: 'Personal data export under POPIA Section 23.',
      account: user,
      posts: myPosts,
      matches: myMatches,
      bookings: myBookings,
    });
  });

  app.delete('/api/me', requireAuth, (req: AuthedRequest, res) => {
    const user = req.currentUser!;
    const db = getDb();
    db.users = db.users.filter((u) => u.id !== user.id);
    delete db.passwordHashes[user.id];
    db.posts = db.posts.filter((p) => p.authorId !== user.id);
    db.videos = db.videos.filter((v) => v.authorId !== user.id);
    db.likes = db.likes.filter((l) => l.fromUserId !== user.id && l.toUserId !== user.id);
    db.matches = db.matches.filter((m) => !m.userIds.includes(user.id));
    db.messages = db.messages.filter((m) => m.senderId !== user.id);
    if (req.bearerToken) revokeSession(req.bearerToken);
    saveDb();
    return res.json({ deleted: true });
  });

  // VIDEO FEED — TikTok / YouTube Shorts style vertical profile & social video reel
  app.get('/api/videos/feed', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const tab = req.query.tab === 'following' ? 'following' : 'for_you';
    const authorIdsParam = typeof req.query.authorIds === 'string' && req.query.authorIds.trim()
      ? req.query.authorIds.split(',').map((id) => id.trim()).filter(Boolean)
      : null;

    const visibleVideos = db.videos.filter((v) => {
      const author = db.users.find((u) => u.id === v.authorId);
      if (!author) return false;
      if (author.accountStatus !== 'active') return false;
      if (!author.ageVerified || author.age < 18) return false;
      if (me.blockedUserIds.includes(author.id) || author.blockedUserIds.includes(me.id)) return false;
      if (author.id !== me.id && (!author.preferences.discoverable || author.preferences.incognitoMode)) {
        return false;
      }
      if (authorIdsParam && !authorIdsParam.includes(author.id)) {
        return false;
      }
      if (tab === 'following' && !me.followingUserIds.includes(author.id) && author.id !== me.id) {
        return false;
      }
      return true;
    });

    // For You algorithm: rank by user interests/hobbies, communities from liked videos, followed creators, and engagement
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

    const scoreVideoForUser = (v: (typeof db.videos)[number]) => {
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
      const authorVideos = db.videos.filter((v) => v.authorId === author.id);
      return {
        video,
        author: toPublicProfile(author),
        authorVideoCount: authorVideos.length,
        recentPosts: author.preferences.showSocialActivityOnProfile
          ? db.posts.filter((p) => p.authorId === author.id).slice(0, 2)
          : [],
      };
    });

    res.json({
      items,
      allowance: {
        used: me.dailyDiscoveryUsed,
        total: me.dailyDiscoveryBaseLimit + me.dailyDiscoveryBonus,
        bonus: me.dailyDiscoveryBonus,
        participationScore: me.participationScore,
      },
    });
  });

  app.post('/api/videos', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const { title, caption, communityName, coverImageUrl, videoUrl, isIntroProfileVideo } = req.body as {
      title?: string;
      caption?: string;
      communityName?: string;
      coverImageUrl?: string;
      videoUrl?: string;
      isIntroProfileVideo?: boolean;
    };

    if (!title || !caption) {
      return res.status(400).json({ error: 'Video title and caption are required.' });
    }
    const mod = moderateTextContent(`${title} ${caption}`);
    if (!mod.allowed) return res.status(400).json({ error: mod.reason });

    if (coverImageUrl && !validateSafeImageUrl(coverImageUrl)) {
      return res.status(400).json({ error: 'Invalid cover image URL.' });
    }
    if (videoUrl && !validateSafeImageUrl(videoUrl)) {
      return res.status(400).json({ error: 'Video URL must use HTTPS.' });
    }

    const cooldown = checkAndRecordPostCooldown(me.id, db.participationConfig.antiSpamMinPostSeconds);
    if (!cooldown.allowed) {
      return res.status(429).json({
        error: `Please wait ${cooldown.waitSeconds}s before posting another video.`,
      });
    }

    const newVideo = {
      id: `vid_${crypto.randomUUID().slice(0, 8)}`,
      authorId: me.id,
      title: title.trim().slice(0, 100),
      caption: caption.trim().slice(0, 300),
      communityName: communityName || 'Student Life',
      durationSec: 15,
      coverImageUrl: coverImageUrl || me.photos[0],
      videoUrl: videoUrl?.trim() || undefined,
      accentColor: me.avatarColor,
      isIntroProfileVideo: Boolean(isIntroProfileVideo),
      likeUserIds: [],
      viewCount: 1,
      createdAt: new Date().toISOString(),
    };

    db.videos.unshift(newVideo);
    awardParticipationPoints(me, db.participationConfig.pointsPerPost, db);
    saveDb();
    return res.status(201).json({
      video: newVideo,
      participationScore: me.participationScore,
      dailyDiscoveryBonus: me.dailyDiscoveryBonus,
    });
  });

  app.post('/api/videos/:id/like', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const video = db.videos.find((v) => v.id === req.params.id);
    if (!video) return res.status(404).json({ error: 'Video not found.' });
    const idx = video.likeUserIds.indexOf(me.id);
    if (idx >= 0) {
      video.likeUserIds.splice(idx, 1);
    } else {
      video.likeUserIds.push(me.id);
    }
    saveDb();
    return res.json({ likeUserIds: video.likeUserIds });
  });

  // FULL MEMBER VIDEO PROFILE (Bio, Hobbies, Interests, University, All Social Videos & Posts)
  app.get('/api/profiles/:id', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const target = db.users.find((u) => u.id === req.params.id && u.accountStatus === 'active');
    if (!target) return res.status(404).json({ error: 'Profile not found.' });
    if (me.blockedUserIds.includes(target.id) || target.blockedUserIds.includes(me.id)) {
      return res.status(403).json({ error: 'Profile unavailable.' });
    }

    const videos = db.videos.filter((v) => v.authorId === target.id);
    const posts = target.preferences.showSocialActivityOnProfile
      ? db.posts.filter((p) => p.authorId === target.id)
      : [];

    const isMatched = db.matches.some(
      (m) => m.status === 'active' && m.userIds.includes(me.id) && m.userIds.includes(target.id)
    );
    const matchId = db.matches.find(
      (m) => m.status === 'active' && m.userIds.includes(me.id) && m.userIds.includes(target.id)
    )?.id;

    return res.json({
      profile: toPublicProfile(target),
      videos,
      posts,
      isMatched,
      matchId: matchId ?? null,
    });
  });

  // DISCOVER — Dating discovery deck with preference filtering & social preview
  app.get('/api/discover', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();

    const maxDistance = Number(req.query.maxDistance ?? me.preferences.maxDistanceKm);
    const minAge = Math.max(18, Number(req.query.minAge ?? me.preferences.minAge));
    const maxAge = Math.min(99, Number(req.query.maxAge ?? me.preferences.maxAge));
    const crossUni = req.query.crossUniversity !== undefined ? req.query.crossUniversity === 'true' : me.preferences.allowCrossUniversity;
    const filterIntention = typeof req.query.intention === 'string' && req.query.intention !== 'all' ? (req.query.intention as RelationshipIntention) : null;
    const filterInterest = typeof req.query.interest === 'string' && req.query.interest !== 'all' ? req.query.interest : null;

    const alreadyLikedIds = new Set(db.likes.filter((l) => l.fromUserId === me.id).map((l) => l.toUserId));

    const candidates = db.users
      .filter((u) => {
        if (u.id === me.id) return false;
        if (u.role !== 'student') return false;
        if (u.accountStatus !== 'active') return false;
        if (!u.ageVerified || u.age < 18) return false;
        if (!u.preferences.discoverable || u.preferences.incognitoMode) return false;
        if (me.blockedUserIds.includes(u.id) || u.blockedUserIds.includes(me.id)) return false;
        if (alreadyLikedIds.has(u.id)) return false;
        if (u.age < minAge || u.age > maxAge) return false;
        if (u.approximateDistanceKm > maxDistance) return false;
        if (!crossUni && me.universityId !== 'open_community' && u.universityId !== me.universityId) return false;
        if (filterIntention && !u.intentions.includes(filterIntention)) return false;
        if (filterInterest && !u.interests.some((i) => i.toLowerCase() === filterInterest.toLowerCase())) return false;
        return true;
      })
      .map((u) => {
        const recentPosts = u.preferences.showSocialActivityOnProfile
          ? db.posts.filter((p) => p.authorId === u.id).slice(0, 2)
          : [];
        return {
          profile: toPublicProfile(u),
          recentPosts,
        };
      });

    const sponsoredDiscovery = db.campaigns.find(
      (c) =>
        (c.status === 'active_trial' || c.status === 'active_contract') &&
        c.placement === 'discovery_card' &&
        (c.targetUniversityIds.length === 0 ||
          me.universityId === 'open_community' ||
          c.targetUniversityIds.includes(me.universityId))
    );

    res.json({
      candidates,
      allowance: {
        used: me.dailyDiscoveryUsed,
        total: me.dailyDiscoveryBaseLimit + me.dailyDiscoveryBonus,
        base: me.dailyDiscoveryBaseLimit,
        bonus: me.dailyDiscoveryBonus,
        participationScore: me.participationScore,
      },
      sponsoredDiscovery: sponsoredDiscovery ?? null,
    });
  });

  // Like / Skip / Connect with discreet notifications for sensitive intentions
  app.post('/api/discover/action', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const { targetUserId, action, intentionContext, note, source } = req.body as {
      targetUserId?: string;
      action?: 'like' | 'skip' | 'connect';
      intentionContext?: RelationshipIntention;
      note?: string;
      source?: 'discover' | 'social' | 'ai_assistant';
    };

    if (!targetUserId || !action) {
      return res.status(400).json({ error: 'targetUserId and action are required.' });
    }

    const target = db.users.find((u) => u.id === targetUserId && u.accountStatus === 'active');
    if (!target) {
      return res.status(404).json({ error: 'Member not found.' });
    }
    if (me.blockedUserIds.includes(target.id) || target.blockedUserIds.includes(me.id)) {
      return res.status(403).json({ error: 'Action unavailable.' });
    }

    const totalAllowance = me.dailyDiscoveryBaseLimit + me.dailyDiscoveryBonus;
    if (action !== 'skip' && me.dailyDiscoveryUsed >= totalAllowance) {
      return res.status(429).json({
        error: 'Daily discovery allowance reached. Share a thoughtful post or reply in Social communities to unlock bonus discovery credits!',
      });
    }

    if (note) {
      const mod = moderateTextContent(note);
      if (!mod.allowed) return res.status(400).json({ error: mod.reason });
    }

    if (action === 'skip') {
      return res.json({ skipped: true, matched: false });
    }

    me.dailyDiscoveryUsed += 1;

    const chosenIntention: RelationshipIntention = intentionContext ?? me.intentions[0] ?? 'dating';
    // Discreet notification wording — never expose sensitive connection intentions in notification text
    const discreetNotificationText =
      chosenIntention === 'friends_with_benefits' || chosenIntention === 'casual_dating'
        ? 'Someone nearby is interested in connecting with you.'
        : `${me.displayName} from ${me.universityName} is interested in connecting with you.`;

    const existingReverse = db.likes.find(
      (l) => l.fromUserId === target.id && l.toUserId === me.id && l.status === 'pending'
    );

    const newLike = {
      id: `lk_${crypto.randomUUID().slice(0, 8)}`,
      fromUserId: me.id,
      toUserId: target.id,
      intentionContext: chosenIntention,
      note: note?.trim().slice(0, 200),
      status: existingReverse ? ('matched' as const) : ('pending' as const),
      discreetNotificationText,
      createdAt: new Date().toISOString(),
    };
    db.likes.push(newLike);

    let matchRecord = null;
    if (existingReverse) {
      existingReverse.status = 'matched';
      const existingMatch = db.matches.find(
        (m) => m.status === 'active' && m.userIds.includes(me.id) && m.userIds.includes(target.id)
      );
      if (!existingMatch) {
        matchRecord = {
          id: `m_${crypto.randomUUID().slice(0, 8)}`,
          userIds: [me.id, target.id] as [string, string],
          createdAt: new Date().toISOString(),
          status: 'active' as const,
          initiatedVia: source ?? 'discover',
        };
        db.matches.unshift(matchRecord);
      } else {
        matchRecord = existingMatch;
      }
    }

    saveDb();
    return res.json({
      matched: Boolean(matchRecord),
      match: matchRecord,
      partner: matchRecord ? toPublicProfile(target) : null,
      allowance: {
        used: me.dailyDiscoveryUsed,
        total: me.dailyDiscoveryBaseLimit + me.dailyDiscoveryBonus,
      },
    });
  });

  // Incoming discreet connection requests + active matches
  app.get('/api/connections', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();

    const incomingRequests = db.likes
      .filter((l) => l.toUserId === me.id && l.status === 'pending')
      .map((l) => {
        const sender = db.users.find((u) => u.id === l.fromUserId);
        const isSensitive = l.intentionContext === 'friends_with_benefits' || l.intentionContext === 'casual_dating';
        return {
          id: l.id,
          discreetNotificationText: l.discreetNotificationText,
          isSensitiveIntention: isSensitive,
          createdAt: l.createdAt,
          senderPreview: sender ? toPublicProfile(sender) : null,
          note: l.note,
        };
      })
      .filter((r) => r.senderPreview !== null);

    const activeMatches = db.matches
      .filter((m) => m.status === 'active' && m.userIds.includes(me.id))
      .map((m) => {
        const partnerId = m.userIds.find((id) => id !== me.id)!;
        const partner = db.users.find((u) => u.id === partnerId);
        if (!partner || me.blockedUserIds.includes(partner.id)) return null;
        const matchMessages = db.messages.filter((msg) => msg.matchId === m.id);
        const lastMessage = matchMessages[matchMessages.length - 1] ?? null;
        const unreadCount = matchMessages.filter((msg) => msg.senderId !== me.id && !msg.read).length;
        return {
          match: m,
          partner: toPublicProfile(partner),
          lastMessage,
          unreadCount,
        };
      })
      .filter(Boolean);

    res.json({ incomingRequests, activeMatches });
  });

  app.post('/api/connections/respond', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const { likeId, decision } = req.body as { likeId?: string; decision?: 'accept' | 'decline' };
    const reqLike = db.likes.find((l) => l.id === likeId && l.toUserId === me.id && l.status === 'pending');
    if (!reqLike) {
      return res.status(404).json({ error: 'Connection request not found.' });
    }
    if (decision === 'decline') {
      reqLike.status = 'declined';
      saveDb();
      return res.json({ accepted: false });
    }

    reqLike.status = 'matched';
    const match = {
      id: `m_${crypto.randomUUID().slice(0, 8)}`,
      userIds: [reqLike.fromUserId, me.id] as [string, string],
      createdAt: new Date().toISOString(),
      status: 'active' as const,
      initiatedVia: 'discover' as const,
    };
    db.matches.unshift(match);
    const partner = db.users.find((u) => u.id === reqLike.fromUserId);
    saveDb();
    return res.json({
      accepted: true,
      match,
      partner: partner ? toPublicProfile(partner) : null,
    });
  });

  // SOCIAL FEED, COMMUNITIES & PARTICIPATION REWARDS
  app.get('/api/social/feed', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const tab = String(req.query.tab ?? 'main');
    const communityId = typeof req.query.communityId === 'string' && req.query.communityId !== 'all' ? req.query.communityId : null;

    let posts = db.posts.filter((p) => !me.blockedUserIds.includes(p.authorId));

    if (tab === 'university' || tab === 'local') {
      posts = posts.filter((p) => me.universityId === 'open_community' || p.universityId === me.universityId);
    } else if (tab === 'following') {
      posts = posts.filter((p) => me.followingUserIds.includes(p.authorId) || p.authorId === me.id);
    } else if (tab === 'trending') {
      posts = [...posts].sort((a, b) => b.likeUserIds.length + b.comments.length - (a.likeUserIds.length + a.comments.length));
    }

    if (communityId) {
      posts = posts.filter((p) => p.communityId === communityId);
    }

    const sponsoredPost = db.campaigns.find(
      (c) =>
        (c.status === 'active_trial' || c.status === 'active_contract') &&
        c.placement === 'social_feed' &&
        (c.targetUniversityIds.length === 0 ||
          me.universityId === 'open_community' ||
          c.targetUniversityIds.includes(me.universityId))
    );
    if (sponsoredPost) {
      sponsoredPost.impressions += 1;
    }

    res.json({
      posts,
      communities: db.communities,
      events: db.events,
      sponsoredPost: sponsoredPost ?? null,
    });
  });

  app.post('/api/social/posts', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const { content, communityId, postType, imageUrl } = req.body as {
      content?: string;
      communityId?: string;
      postType?: 'thought' | 'question' | 'experience' | 'discussion';
      imageUrl?: string;
    };

    if (!content || typeof content !== 'string') {
      return res.status(400).json({ error: 'Post content is required.' });
    }
    const mod = moderateTextContent(content);
    if (!mod.allowed) return res.status(400).json({ error: mod.reason });

    if (imageUrl && !validateSafeImageUrl(imageUrl)) {
      return res.status(400).json({ error: 'Only verified HTTPS or curated platform images are permitted.' });
    }

    const cooldown = checkAndRecordPostCooldown(me.id, db.participationConfig.antiSpamMinPostSeconds);
    if (!cooldown.allowed) {
      return res.status(429).json({
        error: `Anti-spam protection: please wait ${cooldown.waitSeconds}s before publishing another post.`,
      });
    }

    const duplicate = db.posts.find(
      (p) => p.authorId === me.id && p.content.trim().toLowerCase() === content.trim().toLowerCase()
    );
    if (duplicate) {
      return res.status(400).json({ error: 'Duplicate posts do not qualify for participation rewards.' });
    }

    const community = db.communities.find((c) => c.id === communityId) ?? db.communities[db.communities.length - 1];
    const newPost = {
      id: `p_${crypto.randomUUID().slice(0, 8)}`,
      authorId: me.id,
      authorName: me.displayName,
      authorAge: me.age,
      authorUniversity: me.universityName,
      authorCampus: me.campus,
      authorPhoto: me.photos[0],
      authorAvatarColor: me.avatarColor,
      communityId: community.id,
      communityName: community.name,
      universityId: me.universityId,
      postType: postType ?? 'thought',
      content: content.trim(),
      imageUrl: imageUrl?.trim() || undefined,
      likeUserIds: [],
      comments: [],
      createdAt: new Date().toISOString(),
    };

    db.posts.unshift(newPost);
    awardParticipationPoints(me, db.participationConfig.pointsPerPost, db);
    saveDb();

    return res.status(201).json({
      post: newPost,
      participationScore: me.participationScore,
      dailyDiscoveryBonus: me.dailyDiscoveryBonus,
    });
  });

  app.post('/api/social/posts/:id/like', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const post = db.posts.find((p) => p.id === req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found.' });
    const idx = post.likeUserIds.indexOf(me.id);
    if (idx >= 0) {
      post.likeUserIds.splice(idx, 1);
    } else {
      post.likeUserIds.push(me.id);
    }
    saveDb();
    return res.json({ likeUserIds: post.likeUserIds });
  });

  app.post('/api/social/posts/:id/comments', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const post = db.posts.find((p) => p.id === req.params.id);
    if (!post) return res.status(404).json({ error: 'Post not found.' });
    const { body } = req.body as { body?: string };
    if (!body) return res.status(400).json({ error: 'Comment cannot be empty.' });
    const mod = moderateTextContent(body);
    if (!mod.allowed) return res.status(400).json({ error: mod.reason });

    const comment = {
      id: `cm_${crypto.randomUUID().slice(0, 8)}`,
      postId: post.id,
      authorId: me.id,
      authorName: me.displayName,
      authorUniversity: me.universityName,
      body: body.trim().slice(0, 600),
      createdAt: new Date().toISOString(),
    };
    post.comments.push(comment);
    awardParticipationPoints(me, db.participationConfig.pointsPerComment, db);
    saveDb();
    return res.status(201).json({
      comment,
      participationScore: me.participationScore,
      dailyDiscoveryBonus: me.dailyDiscoveryBonus,
    });
  });

  app.post('/api/social/follow/:targetId', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const target = db.users.find((u) => u.id === req.params.targetId);
    if (!target || target.id === me.id) return res.status(404).json({ error: 'User not found.' });

    const idx = me.followingUserIds.indexOf(target.id);
    if (idx >= 0) {
      me.followingUserIds.splice(idx, 1);
      target.followerCount = Math.max(0, target.followerCount - 1);
      me.followingCount = Math.max(0, me.followingCount - 1);
    } else {
      me.followingUserIds.push(target.id);
      target.followerCount += 1;
      me.followingCount += 1;
    }
    saveDb();
    return res.json({ followingUserIds: me.followingUserIds });
  });

  app.post('/api/social/communities/:id/join', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const community = db.communities.find((c) => c.id === req.params.id);
    if (!community) return res.status(404).json({ error: 'Community not found.' });

    const idx = me.joinedCommunityIds.indexOf(community.id);
    if (idx >= 0) {
      me.joinedCommunityIds.splice(idx, 1);
      community.memberCount = Math.max(0, community.memberCount - 1);
    } else {
      me.joinedCommunityIds.push(community.id);
      community.memberCount += 1;
      awardParticipationPoints(me, db.participationConfig.pointsPerCommunityJoin, db);
    }
    saveDb();
    return res.json({
      joinedCommunityIds: me.joinedCommunityIds,
      community,
      participationScore: me.participationScore,
      dailyDiscoveryBonus: me.dailyDiscoveryBonus,
    });
  });

  // AI DISCOVERY ASSISTANT (Server-side Gemini 4 Hydrogen)
  app.post('/api/ai/discover', requireAuth, rateLimit(15, 60_000), async (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const { prompt } = req.body as { prompt?: string };
    if (!prompt || typeof prompt !== 'string' || prompt.trim().length < 2) {
      return res.status(400).json({ error: 'Please describe who or what you would like to discover.' });
    }
    const mod = moderateTextContent(prompt);
    if (!mod.allowed) return res.status(400).json({ error: mod.reason });

    try {
      const db = getDb();
      const result = await runAiDiscovery(prompt.trim(), me, db);
      saveDb();
      return res.json(result);
    } catch (error) {
      console.error('AI Discovery error:', error);
      return res.status(502).json({
        error: error instanceof Error ? error.message : 'Unable to reach AI discovery service right now.',
      });
    }
  });

  // MESSAGING — Strict text-only, mutual match required, moderated
  app.get('/api/messages/:matchId', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const match = db.matches.find((m) => m.id === req.params.matchId && m.status === 'active' && m.userIds.includes(me.id));
    if (!match) return res.status(404).json({ error: 'Active conversation not found.' });

    const msgs = db.messages.filter((m) => m.matchId === match.id);
    for (const msg of msgs) {
      if (msg.senderId !== me.id) msg.read = true;
    }
    saveDb();
    return res.json({ messages: msgs });
  });

  app.post('/api/messages/:matchId', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const match = db.matches.find((m) => m.id === req.params.matchId && m.status === 'active' && m.userIds.includes(me.id));
    if (!match) return res.status(404).json({ error: 'Messaging is only available for active matches.' });

    const bodyPayload = req.body as { body?: string; imageUrl?: unknown; attachment?: unknown };
    if (bodyPayload.imageUrl || bodyPayload.attachment) {
      return res.status(400).json({
        error: 'Private photo sharing and attachments are strictly disabled in Vibes messages for student safety.',
      });
    }
    if (!bodyPayload.body || typeof bodyPayload.body !== 'string') {
      return res.status(400).json({ error: 'Message text is required.' });
    }

    const mod = moderateTextContent(bodyPayload.body);
    if (!mod.allowed) return res.status(400).json({ error: mod.reason });

    const msg = {
      id: `msg_${crypto.randomUUID().slice(0, 8)}`,
      matchId: match.id,
      senderId: me.id,
      body: bodyPayload.body.trim().slice(0, 1000),
      createdAt: new Date().toISOString(),
      read: false,
    };
    db.messages.push(msg);
    match.lastMessageAt = msg.createdAt;
    saveDb();
    return res.status(201).json({ message: msg });
  });

  // SAFETY CONTROLS: Unmatch, Block, Report, Delete Conversation
  app.post('/api/safety/unmatch', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const { matchId, deleteConversation } = req.body as { matchId?: string; deleteConversation?: boolean };
    const match = db.matches.find((m) => m.id === matchId && m.userIds.includes(me.id));
    if (!match) return res.status(404).json({ error: 'Match not found.' });
    match.status = 'unmatched';
    if (deleteConversation) {
      db.messages = db.messages.filter((m) => m.matchId !== match.id);
    }
    saveDb();
    return res.json({ unmatched: true });
  });

  app.post('/api/safety/block', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const { targetUserId } = req.body as { targetUserId?: string };
    if (!targetUserId || targetUserId === me.id) return res.status(400).json({ error: 'Invalid user.' });
    if (!me.blockedUserIds.includes(targetUserId)) {
      me.blockedUserIds.push(targetUserId);
    }
    for (const m of db.matches) {
      if (m.userIds.includes(me.id) && m.userIds.includes(targetUserId)) {
        m.status = 'unmatched';
      }
    }
    saveDb();
    return res.json({ blockedUserIds: me.blockedUserIds });
  });

  app.post('/api/safety/report', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const { targetType, targetId, reason, details } = req.body as {
      targetType?: 'profile' | 'post' | 'message' | 'listing';
      targetId?: string;
      reason?: string;
      details?: string;
    };
    if (!targetType || !targetId || !reason) {
      return res.status(400).json({ error: 'Report target and reason are required.' });
    }
    const report = {
      id: `rep_${crypto.randomUUID().slice(0, 8)}`,
      reporterId: me.id,
      targetType,
      targetId,
      reason: reason.slice(0, 120),
      details: (details || '').slice(0, 500),
      status: 'open' as const,
      createdAt: new Date().toISOString(),
    };
    db.reports.unshift(report);
    saveDb();
    return res.status(201).json({ report });
  });

  // MARKETPLACE & DATE PLANNER WORKFLOW (70/30 commission split)
  app.get('/api/marketplace', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const category = typeof req.query.category === 'string' ? req.query.category : 'all';
    const q = typeof req.query.q === 'string' ? req.query.q.toLowerCase().trim() : '';

    let listings = db.listings;
    if (category !== 'all') {
      listings = listings.filter((l) => l.category === category);
    }
    if (q) {
      listings = listings.filter(
        (l) =>
          l.title.toLowerCase().includes(q) ||
          l.businessName.toLowerCase().includes(q) ||
          l.description.toLowerCase().includes(q) ||
          l.serviceAreas.some((a) => a.toLowerCase().includes(q))
      );
    }

    const myDateRequests =
      me.role === 'provider' || me.role === 'admin'
        ? db.dateRequests
        : db.dateRequests.filter((r) => r.requesterId === me.id || r.partnerId === me.id);

    const requestIds = new Set(myDateRequests.map((r) => r.id));
    const relevantProposals = db.proposals.filter((p) => requestIds.has(p.requestId) || p.plannerId === me.id);
    const myBookings =
      me.role === 'admin'
        ? db.bookings
        : db.bookings.filter((b) => b.customerId === me.id || b.partnerId === me.id || b.providerId === me.id);

    const sponsoredListing = db.campaigns.find(
      (c) => (c.status === 'active_trial' || c.status === 'active_contract') && c.placement === 'marketplace_featured'
    );

    res.json({
      listings,
      events: db.events,
      dateRequests: myDateRequests,
      proposals: relevantProposals,
      bookings: myBookings,
      sponsoredListing: sponsoredListing ?? null,
    });
  });

  app.post('/api/marketplace/listings', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const { businessName, category, title, description, serviceAreas, priceZar, pricingModel, cancellationPolicy } = req.body as {
      businessName?: string;
      category?: MarketplaceCategory;
      title?: string;
      description?: string;
      serviceAreas?: string[];
      priceZar?: number;
      pricingModel?: string;
      cancellationPolicy?: string;
    };

    if (!title || !description || !category || !priceZar) {
      return res.status(400).json({ error: 'Title, category, description, and price are required.' });
    }
    const mod = moderateTextContent(`${title} ${description}`);
    if (!mod.allowed) return res.status(400).json({ error: mod.reason });

    const listing = {
      id: `ml_${crypto.randomUUID().slice(0, 8)}`,
      providerId: me.id,
      providerName: me.displayName,
      businessName: (businessName || me.displayName).slice(0, 80),
      category,
      title: title.trim().slice(0, 100),
      description: description.trim().slice(0, 600),
      serviceAreas: Array.isArray(serviceAreas) && serviceAreas.length > 0 ? serviceAreas : [me.approximateArea],
      priceZar: Math.max(50, Number(priceZar)),
      pricingModel: pricingModel || 'Per booking',
      packages: [
        {
          name: 'Standard Package',
          description: description.trim().slice(0, 180),
          priceZar: Math.max(50, Number(priceZar)),
        },
      ],
      rating: 5.0,
      reviewCount: 1,
      verifiedProvider: me.role === 'provider' || me.universityVerified,
      availability: ['Fri–Sun Flexible'],
      cancellationPolicy: cancellationPolicy || 'Free reschedule up to 24 hours before.',
      isDemoFictional: false,
    };

    db.listings.unshift(listing);
    saveDb();
    return res.status(201).json({ listing });
  });

  app.post('/api/marketplace/date-requests', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const { matchId, locationArea, budgetZar, preferredDate, interests, notes } = req.body as {
      matchId?: string;
      locationArea?: string;
      budgetZar?: number;
      preferredDate?: string;
      interests?: string[];
      notes?: string;
    };

    const match = db.matches.find((m) => m.id === matchId && m.status === 'active' && m.userIds.includes(me.id));
    if (!match) return res.status(404).json({ error: 'Active match required to create a shared date plan request.' });

    const partnerId = match.userIds.find((id) => id !== me.id)!;
    const budget = Math.max(250, Number(budgetZar || 900));

    const request = {
      id: `dr_${crypto.randomUUID().slice(0, 8)}`,
      matchId: match.id,
      requesterId: me.id,
      partnerId,
      locationArea: (locationArea || me.approximateArea).slice(0, 80),
      budgetZar: budget,
      preferredDate: preferredDate || '2026-12-19',
      interests: Array.isArray(interests) && interests.length > 0 ? interests : me.interests.slice(0, 3),
      notes: (notes || '').slice(0, 300),
      status: 'proposals_received' as const,
      createdAt: new Date().toISOString(),
    };

    // Match verified date planners and generate initial structured proposals for immediate review
    const total1 = Math.min(budget, 950);
    const fee1 = Math.round(total1 * 0.3);
    const prop1 = {
      id: `pr_${crypto.randomUUID().slice(0, 8)}`,
      requestId: request.id,
      plannerId: 'u_planner_1',
      plannerName: 'Nadia Jacobs',
      businessName: 'Velvet & Lantern Date Curation',
      packageTitle: `Curated ${request.locationArea} Twilight Picnic & Grazing`,
      itinerarySummary: `Tailored around ${(request.interests || ['Music']).join(', ')}: styled sunset setup, artisan snacks, botanical drinks, and curated conversation prompts.`,
      totalPriceZar: total1,
      platformFeeZar: fee1,
      providerPayoutZar: total1 - fee1,
      verified: true,
      rating: 4.9,
      status: 'submitted' as const,
    };

    db.dateRequests.unshift(request);
    db.proposals.unshift(prop1);
    saveDb();
    return res.status(201).json({ dateRequest: request, proposals: [prop1] });
  });

  app.post('/api/marketplace/proposals', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const { requestId, businessName, packageTitle, itinerarySummary, totalPriceZar } = req.body as {
      requestId?: string;
      businessName?: string;
      packageTitle?: string;
      itinerarySummary?: string;
      totalPriceZar?: number;
    };

    const dateRequest = db.dateRequests.find((r) => r.id === requestId);
    if (!dateRequest) return res.status(404).json({ error: 'Date plan request not found.' });

    const total = Math.max(200, Number(totalPriceZar || 850));
    const fee = Math.round(total * 0.3);
    const proposal = {
      id: `pr_${crypto.randomUUID().slice(0, 8)}`,
      requestId: dateRequest.id,
      plannerId: me.id,
      plannerName: me.displayName,
      businessName: (businessName || `${me.displayName} Experiences`).slice(0, 80),
      packageTitle: (packageTitle || 'Custom Curated Date').slice(0, 100),
      itinerarySummary: (itinerarySummary || 'Full custom itinerary and venue reservations.').slice(0, 400),
      totalPriceZar: total,
      platformFeeZar: fee,
      providerPayoutZar: total - fee,
      verified: me.role === 'provider',
      rating: 4.9,
      status: 'submitted' as const,
    };
    dateRequest.status = 'proposals_received';
    db.proposals.unshift(proposal);
    saveDb();
    return res.status(201).json({ proposal });
  });

  app.post('/api/marketplace/bookings', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const { proposalId, listingId, scheduledDate, paymentGateway } = req.body as {
      proposalId?: string;
      listingId?: string;
      scheduledDate?: string;
      paymentGateway?: BookingRecord['paymentGateway'];
    };

    let booking: BookingRecord | null = null;

    if (proposalId) {
      const proposal = db.proposals.find((p) => p.id === proposalId);
      const dateRequest = proposal ? db.dateRequests.find((r) => r.id === proposal.requestId) : null;
      if (!proposal || !dateRequest) {
        return res.status(404).json({ error: 'Planner proposal not found.' });
      }
      proposal.status = 'selected';
      dateRequest.status = 'booked';
      const commission = Math.round(proposal.totalPriceZar * 0.3);
      booking = {
        id: `bk_${crypto.randomUUID().slice(0, 8)}`,
        requestId: dateRequest.id,
        proposalId: proposal.id,
        customerId: me.id,
        partnerId: dateRequest.partnerId,
        providerId: proposal.plannerId,
        providerName: proposal.businessName,
        title: proposal.packageTitle,
        scheduledDate: scheduledDate || dateRequest.preferredDate,
        totalPriceZar: proposal.totalPriceZar,
        platformCommissionZar: commission,
        providerPayoutZar: proposal.totalPriceZar - commission,
        paymentGateway: paymentGateway ?? 'paystack_za',
        paymentStatus: 'paid_escrow',
        bookingStatus: 'confirmed',
        createdAt: new Date().toISOString(),
      };
    } else if (listingId) {
      const listing = db.listings.find((l) => l.id === listingId);
      if (!listing) return res.status(404).json({ error: 'Marketplace listing not found.' });
      const commission = Math.round(listing.priceZar * 0.3);
      booking = {
        id: `bk_${crypto.randomUUID().slice(0, 8)}`,
        listingId: listing.id,
        customerId: me.id,
        providerId: listing.providerId,
        providerName: listing.businessName,
        title: listing.title,
        scheduledDate: scheduledDate || '2026-12-19',
        totalPriceZar: listing.priceZar,
        platformCommissionZar: commission,
        providerPayoutZar: listing.priceZar - commission,
        paymentGateway: paymentGateway ?? 'paystack_za',
        paymentStatus: 'paid_escrow',
        bookingStatus: 'confirmed',
        createdAt: new Date().toISOString(),
      };
    }

    if (!booking) return res.status(400).json({ error: 'Specify a proposalId or listingId to book.' });
    db.bookings.unshift(booking);
    saveDb();
    return res.status(201).json({ booking });
  });

  app.post('/api/marketplace/bookings/:id/action', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const booking = db.bookings.find(
      (b) => b.id === req.params.id && (b.customerId === me.id || b.partnerId === me.id || b.providerId === me.id || me.role === 'admin')
    );
    if (!booking) return res.status(404).json({ error: 'Booking not found.' });

    const { action, rating, comment, disputeReason } = req.body as {
      action?: 'complete' | 'review' | 'cancel_refund' | 'dispute';
      rating?: number;
      comment?: string;
      disputeReason?: string;
    };

    if (action === 'complete') {
      booking.bookingStatus = 'completed';
      booking.paymentStatus = 'released_to_provider';
    } else if (action === 'review') {
      booking.bookingStatus = 'completed';
      booking.paymentStatus = 'released_to_provider';
      booking.review = {
        rating: Math.min(5, Math.max(1, Number(rating || 5))),
        comment: (comment || 'Memorable experience!').slice(0, 300),
        createdAt: new Date().toISOString(),
      };
    } else if (action === 'cancel_refund') {
      booking.bookingStatus = 'cancelled';
      booking.paymentStatus = 'refunded';
    } else if (action === 'dispute') {
      booking.bookingStatus = 'disputed';
      booking.paymentStatus = 'refund_requested';
      booking.disputeReason = (disputeReason || 'Service delivery discrepancy').slice(0, 300);
    }

    saveDb();
    return res.json({ booking });
  });

  // ADVERTISING PLATFORM — Proof-to-Commit (7-day trial -> 4-month fixed partnership)
  app.get('/api/ads/dashboard', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const campaigns =
      me.role === 'admin' ? db.campaigns : db.campaigns.filter((c) => c.advertiserId === me.id || me.role === 'advertiser');

    res.json({
      campaigns,
      universities: db.universities.filter((u) => u.active),
      contractOptions: [
        {
          id: 'four_month_campus',
          label: '4-Month Campus Partnership',
          priceZar: 14500,
          notes: 'Upfront fixed fee. Zero CPC/CPM fees. Subject to placement inventory, frequency caps (max 2/day/user), and fair-use policies.',
        },
      ],
    });
  });

  app.post('/api/ads/campaigns', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const { businessName, headline, bodyCopy, ctaLabel, placement, targetUniversityIds, targetInterests } = req.body as {
      businessName?: string;
      headline?: string;
      bodyCopy?: string;
      ctaLabel?: string;
      placement?: AdCampaign['placement'];
      targetUniversityIds?: string[];
      targetInterests?: string[];
    };

    if (!headline || !bodyCopy || !placement) {
      return res.status(400).json({ error: 'Headline, copy, and placement are required.' });
    }
    const mod = moderateTextContent(`${headline} ${bodyCopy}`);
    if (!mod.allowed) return res.status(400).json({ error: mod.reason });

    const now = new Date();
    const trialEnds = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const campaign: AdCampaign = {
      id: `ad_${crypto.randomUUID().slice(0, 8)}`,
      advertiserId: me.id,
      businessName: (businessName || me.displayName).slice(0, 80),
      headline: headline.trim().slice(0, 120),
      bodyCopy: bodyCopy.trim().slice(0, 300),
      ctaLabel: (ctaLabel || 'Learn More').slice(0, 32),
      destinationUrl: '#marketplace',
      placement,
      targetUniversityIds: Array.isArray(targetUniversityIds) && targetUniversityIds.length > 0 ? targetUniversityIds : ['uct'],
      targetInterests: Array.isArray(targetInterests) && targetInterests.length > 0 ? targetInterests : ['Student Life'],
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
      createdAt: now.toISOString(),
      trialEndsAt: trialEnds.toISOString(),
    };

    db.campaigns.unshift(campaign);
    saveDb();
    return res.status(201).json({ campaign });
  });

  app.post('/api/ads/campaigns/:id/upgrade', requireAuth, (req: AuthedRequest, res) => {
    const me = req.currentUser!;
    const db = getDb();
    const campaign = db.campaigns.find((c) => c.id === req.params.id && (c.advertiserId === me.id || me.role === 'admin'));
    if (!campaign) return res.status(404).json({ error: 'Campaign not found.' });

    const now = new Date();
    const fourMonths = new Date(now.getTime() + 120 * 24 * 60 * 60 * 1000);
    campaign.planType = 'four_month_contract';
    campaign.contractPriceZar = 14500;
    campaign.status = 'active_contract';
    campaign.contractEndsAt = fourMonths.toISOString();
    saveDb();
    return res.json({ campaign });
  });

  app.post('/api/ads/track', requireAuth, (req, res) => {
    const { campaignId, eventType } = req.body as { campaignId?: string; eventType?: 'click' | 'enquiry' };
    const db = getDb();
    const campaign = db.campaigns.find((c) => c.id === campaignId);
    if (!campaign) return res.status(404).json({ error: 'Campaign not found.' });
    if (eventType === 'click') {
      campaign.clicks += 1;
      campaign.engagements += 1;
    } else if (eventType === 'enquiry') {
      campaign.verifiedEnquiries += 1;
    }
    saveDb();
    return res.json({ ok: true });
  });

  // ADMINISTRATION, DOMAIN REGISTRY & MODERATION
  app.get('/api/admin/overview', requireAuth, requireRole('admin'), (_req, res) => {
    const db = getDb();
    res.json({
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
    });
  });

  app.post('/api/admin/verifications/:id/review', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const requestRecord = db.verificationRequests.find((r) => r.id === req.params.id);
    if (!requestRecord) {
      return res.status(404).json({ error: 'Verification request not found.' });
    }
    const { decision, addDomainToAllowlist, rejectionReason } = req.body as {
      decision?: 'approve' | 'reject';
      addDomainToAllowlist?: boolean;
      rejectionReason?: string;
    };
    if (decision !== 'approve' && decision !== 'reject') {
      return res.status(400).json({ error: 'Decision must be approve or reject.' });
    }

    const nowIso = new Date().toISOString();
    requestRecord.reviewedBy = req.currentUser!.id;
    requestRecord.reviewedAt = nowIso;

    const targetUser = db.users.find((u) => u.id === requestRecord.userId);

    if (decision === 'approve') {
      requestRecord.status = 'approved';
      if (targetUser) {
        targetUser.accountStatus = 'active';
        targetUser.universityVerified = true;
        targetUser.participationScore = Math.max(targetUser.participationScore, 10);
        targetUser.dailyDiscoveryBonus = Math.max(targetUser.dailyDiscoveryBonus, 2);
      }

      if (addDomainToAllowlist && requestRecord.requestedDomain) {
        const cleanDomain = requestRecord.requestedDomain.toLowerCase().trim().replace(/^@/, '');
        if (isValidUniversityHostname(cleanDomain)) {
          let existingUni = db.universities.find((u) => u.domain.toLowerCase() === cleanDomain);
          if (!existingUni) {
            existingUni = {
              id: `uni_${crypto.randomUUID().slice(0, 6)}`,
              name: requestRecord.institutionName,
              shortName: requestRecord.institutionName
                .split(/\s+/)
                .map((w) => w[0])
                .join('')
                .toUpperCase()
                .slice(0, 10) || 'UNI',
              domain: cleanDomain,
              country: requestRecord.country || 'South Africa',
              campuses: [requestRecord.campus || 'Main Campus'],
              active: true,
              launchTier: 'global_catalog',
              addedAt: nowIso,
            };
            db.universities.push(existingUni);
            addAudit(
              req.currentUser!,
              'ADD_UNIVERSITY_DOMAIN',
              'university',
              existingUni.id,
              `Auto-added @${cleanDomain} from approved student card`
            );
          }
          if (targetUser) {
            targetUser.universityId = existingUni.id;
          }
        }
      }

      addAudit(
        req.currentUser!,
        'APPROVE_STUDENT_CARD',
        'verification',
        requestRecord.id,
        `Approved ${requestRecord.displayName} (${requestRecord.institutionName})`
      );
    } else {
      requestRecord.status = 'rejected';
      requestRecord.rejectionReason =
        rejectionReason?.trim() || 'Document could not confirm active 18+ student enrolment.';
      addAudit(
        req.currentUser!,
        'REJECT_STUDENT_CARD',
        'verification',
        requestRecord.id,
        requestRecord.rejectionReason
      );
    }

    saveDb();
    return res.json({ verificationRequest: requestRecord, universities: db.universities });
  });

  app.post('/api/admin/universities', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const { name, shortName, domain, country, campuses } = req.body as {
      name?: string;
      shortName?: string;
      domain?: string;
      country?: string;
      campuses?: string[];
    };
    if (!name || !domain) return res.status(400).json({ error: 'University name and email domain are required.' });
    const cleanDomain = domain.toLowerCase().trim().replace(/^@/, '');
    if (!isValidUniversityHostname(cleanDomain)) {
      return res.status(400).json({ error: 'Please provide an official university hostname (no Gmail or alumni domains).' });
    }
    if (db.universities.some((u) => u.domain === cleanDomain)) {
      return res.status(409).json({ error: 'Domain already registered.' });
    }
    const uni = {
      id: `uni_${crypto.randomUUID().slice(0, 6)}`,
      name: name.trim(),
      shortName: (shortName || name).trim().slice(0, 16),
      domain: cleanDomain,
      country: (country || 'South Africa').trim(),
      campuses: Array.isArray(campuses) && campuses.length > 0 ? campuses : ['Main Campus'],
      active: true,
      launchTier: 'global_catalog' as const,
      addedAt: new Date().toISOString(),
    };
    db.universities.push(uni);
    addAudit(req.currentUser!, 'ADD_UNIVERSITY_DOMAIN', 'university', uni.id, `Added @${uni.domain}`);
    saveDb();
    return res.status(201).json({ university: uni });
  });

  app.patch('/api/admin/universities/:id', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const uni = db.universities.find((u) => u.id === req.params.id);
    if (!uni) return res.status(404).json({ error: 'University not found.' });
    uni.active = !uni.active;
    addAudit(req.currentUser!, uni.active ? 'ENABLE_UNIVERSITY' : 'DISABLE_UNIVERSITY', 'university', uni.id, `Toggled @${uni.domain}`);
    saveDb();
    return res.json({ university: uni });
  });

  app.post('/api/admin/users/:id/moderate', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const target = db.users.find((u) => u.id === req.params.id);
    if (!target) return res.status(404).json({ error: 'User not found.' });
    const { status, reason } = req.body as { status?: UserAccount['accountStatus']; reason?: string };
    if (!status) return res.status(400).json({ error: 'Status is required.' });
    target.accountStatus = status;
    addAudit(req.currentUser!, `SET_USER_STATUS_${status.toUpperCase()}`, 'user', target.id, reason || 'Admin moderation review');
    saveDb();
    return res.json({ ok: true });
  });

  app.post('/api/admin/reports/:id/resolve', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const report = db.reports.find((r) => r.id === req.params.id);
    if (!report) return res.status(404).json({ error: 'Report not found.' });
    const { resolution, note } = req.body as { resolution?: 'reviewed_action_taken' | 'dismissed'; note?: string };
    report.status = resolution ?? 'reviewed_action_taken';
    report.resolvedBy = req.currentUser!.id;
    report.resolutionNote = note || 'Reviewed by Trust & Safety.';
    addAudit(req.currentUser!, 'RESOLVE_REPORT', report.targetType, report.targetId, report.resolutionNote);
    saveDb();
    return res.json({ report });
  });

  app.post('/api/admin/campaigns/:id/approve', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const campaign = db.campaigns.find((c) => c.id === req.params.id);
    if (!campaign) return res.status(404).json({ error: 'Campaign not found.' });
    const { status } = req.body as { status?: AdCampaign['status'] };
    campaign.status = status ?? 'active_trial';
    addAudit(req.currentUser!, 'UPDATE_CAMPAIGN_STATUS', 'campaign', campaign.id, `Set status to ${campaign.status}`);
    saveDb();
    return res.json({ campaign });
  });

  app.patch('/api/admin/participation', requireAuth, requireRole('admin'), (req: AuthedRequest, res) => {
    const db = getDb();
    const updates = req.body as Partial<typeof db.participationConfig>;
    db.participationConfig = {
      ...db.participationConfig,
      ...updates,
    };
    addAudit(req.currentUser!, 'UPDATE_PARTICIPATION_RULES', 'config', 'participation', 'Updated daily discovery allowances & anti-spam rules');
    saveDb();
    return res.json({ participationConfig: db.participationConfig });
  });

  // Vite dev middleware or static dist serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Vibes server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Vibes server:', err);
  process.exit(1);
});
