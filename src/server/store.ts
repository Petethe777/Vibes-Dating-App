import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { PublicProfile, UserAccount } from '../types/vibes.ts';
import { createSeedDatabase, type PlatformDatabase } from './seed.ts';

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'vibes-state.json');

export function hashPassword(password: string, saltHex?: string): string {
  const salt = saltHex ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

let dbInstance: PlatformDatabase | null = null;

export function getDb(): PlatformDatabase {
  if (dbInstance) return dbInstance;

  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as PlatformDatabase;
      if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.universities)) {
        const seeded = createSeedDatabase(hashPassword('VibesDemo2026!'));
        if (!Array.isArray(parsed.videos)) {
          parsed.videos = seeded.videos;
        } else if (parsed.videos.length < 20) {
          const existingIds = new Set(parsed.videos.map((v) => v.id));
          for (const sv of seeded.videos) {
            if (!existingIds.has(sv.id)) parsed.videos.push(sv);
          }
        }
        // Backfill expanded 5 target launch campuses & global allowlist domains
        const existingUniDomains = new Set(parsed.universities.map((u) => u.domain.toLowerCase()));
        for (const su of seeded.universities) {
          if (!existingUniDomains.has(su.domain.toLowerCase())) {
            parsed.universities.push(su);
          } else {
            const existingUni = parsed.universities.find((u) => u.domain.toLowerCase() === su.domain.toLowerCase());
            if (existingUni && !existingUni.launchTier && su.launchTier) {
              existingUni.launchTier = su.launchTier;
            }
          }
        }
        // Backfill student card verification queue & sample pending user
        if (!Array.isArray(parsed.verificationRequests)) {
          parsed.verificationRequests = seeded.verificationRequests;
        }
        const pendingUserSeed = seeded.users.find((u) => u.id === 'u_pending_demo');
        if (pendingUserSeed && !parsed.users.some((u) => u.id === 'u_pending_demo')) {
          parsed.users.push(pendingUserSeed);
          parsed.passwordHashes[pendingUserSeed.id] = seeded.passwordHashes[pendingUserSeed.id];
        }
        dbInstance = parsed;
        return dbInstance;
      }
    } catch (err) {
      console.warn('Could not read persisted Vibes state, re-seeding:', err);
    }
  }

  const demoHash = hashPassword('VibesDemo2026!');
  dbInstance = createSeedDatabase(demoHash);
  saveDb();
  return dbInstance;
}

export function saveDb(): void {
  if (!dbInstance) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(dbInstance, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist Vibes state:', err);
  }
}

// POPIA Projection: Never expose email, DOB, private intentions, or blocklists in public profile payloads
export function toPublicProfile(user: UserAccount): PublicProfile {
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

// In-memory session store (Bearer tokens) + short-lived OTP verification store
interface SessionRecord {
  token: string;
  userId: string;
  createdAt: number;
}

interface OtpChallenge {
  email: string;
  code: string;
  expiresAt: number;
}

const sessions = new Map<string, SessionRecord>();
const otpChallenges = new Map<string, OtpChallenge>();
const lastPostTimestamp = new Map<string, number>();

export function createSession(userId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { token, userId, createdAt: Date.now() });
  return token;
}

export function getUserIdFromToken(token: string | undefined): string | null {
  if (!token) return null;
  const session = sessions.get(token);
  if (!session) return null;
  // 24h session expiry
  if (Date.now() - session.createdAt > 24 * 60 * 60 * 1000) {
    sessions.delete(token);
    return null;
  }
  return session.userId;
}

export function revokeSession(token: string): void {
  sessions.delete(token);
}

export function createOtpChallenge(email: string): string {
  const code = String(crypto.randomInt(100000, 999999));
  otpChallenges.set(email.toLowerCase(), {
    email: email.toLowerCase(),
    code,
    expiresAt: Date.now() + 10 * 60 * 1000,
  });
  return code;
}

export function verifyOtpChallenge(email: string, code: string): boolean {
  const key = email.toLowerCase();
  const challenge = otpChallenges.get(key);
  if (!challenge) return false;
  if (Date.now() > challenge.expiresAt) {
    otpChallenges.delete(key);
    return false;
  }
  const expected = Buffer.from(challenge.code);
  const actual = Buffer.from(code.trim());
  if (expected.length !== actual.length) return false;
  const match = crypto.timingSafeEqual(expected, actual);
  if (match) {
    otpChallenges.delete(key);
  }
  return match;
}

export function checkAndRecordPostCooldown(userId: string, minSeconds: number): { allowed: boolean; waitSeconds: number } {
  const prev = lastPostTimestamp.get(userId) ?? 0;
  const elapsedSec = Math.floor((Date.now() - prev) / 1000);
  if (elapsedSec < minSeconds) {
    return { allowed: false, waitSeconds: minSeconds - elapsedSec };
  }
  lastPostTimestamp.set(userId, Date.now());
  return { allowed: true, waitSeconds: 0 };
}

export function awardParticipationPoints(user: UserAccount, points: number, db: PlatformDatabase): void {
  user.participationScore += points;
  const computedBonus = Math.floor(user.participationScore / 10) * db.participationConfig.bonusDiscoveryPer10Points;
  user.dailyDiscoveryBonus = Math.min(computedBonus, db.participationConfig.maxBonusDiscoveryPerDay);
}
