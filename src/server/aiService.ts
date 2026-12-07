import { GoogleGenAI, Type } from '@google/genai';
import type {
  AdCampaign,
  CampusEvent,
  Community,
  MarketplaceListing,
  PublicProfile,
  UserAccount,
} from '../types/vibes.ts';
import type { PlatformDatabase } from './seed.ts';
import { toPublicProfile } from './store.ts';

export interface AiDiscoveryResponse {
  reply: string;
  matchedMembers: Array<{
    profile: PublicProfile;
    reason: string;
  }>;
  matchedCommunities: Community[];
  matchedEvents: CampusEvent[];
  matchedListings: MarketplaceListing[];
  dateIdeas: string[];
  sponsoredRecommendation?: {
    campaignId: string;
    businessName: string;
    headline: string;
    bodyCopy: string;
    ctaLabel: string;
    destinationUrl: string;
  };
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

// Permission-controlled candidate pool: strictly enforces opt-in, 18+, blocks, visibility, and approximate distance only
function getSafeCandidatePool(currentUser: UserAccount, db: PlatformDatabase): Array<{
  id: string;
  displayName: string;
  age: number;
  gender: string;
  university: string;
  campus: string;
  bio: string;
  interests: string[];
  hobbies: string[];
  visibleIntentions: string[];
  discoverableIntentions: string[];
  approximateArea: string;
  approximateDistanceKm: number;
}> {
  return db.users
    .filter((u) => {
      if (u.id === currentUser.id) return false;
      if (u.role !== 'student') return false;
      if (u.accountStatus !== 'active') return false;
      if (!u.ageVerified || u.age < 18) return false;
      if (!u.preferences.discoverable || u.preferences.incognitoMode) return false;
      if (currentUser.blockedUserIds.includes(u.id)) return false;
      if (u.blockedUserIds.includes(currentUser.id)) return false;
      if (!currentUser.preferences.allowCrossUniversity && u.universityId !== currentUser.universityId) {
        return false;
      }
      return true;
    })
    .map((u) => ({
      id: u.id,
      displayName: u.displayName,
      age: u.age,
      gender: u.gender,
      university: u.universityName,
      campus: u.campus,
      bio: u.bio,
      interests: u.interests,
      hobbies: u.hobbies,
      visibleIntentions: u.visibleIntentions,
      discoverableIntentions: u.intentions,
      approximateArea: u.approximateArea,
      approximateDistanceKm: u.approximateDistanceKm,
    }));
}

export async function runAiDiscovery(
  prompt: string,
  currentUser: UserAccount,
  db: PlatformDatabase
): Promise<AiDiscoveryResponse> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error(
      'GEMINI_API_KEY is not configured in the server environment. Please add it in Settings > Secrets to use the Vibes AI Assistant.'
    );
  }

  const safeMembers = getSafeCandidatePool(currentUser, db);
  const safeCommunities = db.communities.map((c) => ({
    id: c.id,
    name: c.name,
    category: c.category,
    description: c.description,
  }));
  const safeEvents = db.events.map((e) => ({
    id: e.id,
    title: e.title,
    university: e.universityName,
    locationArea: e.locationArea,
    dateISO: e.dateISO,
    category: e.category,
    priceLabel: e.priceLabel,
  }));
  const safeListings = db.listings.map((l) => ({
    id: l.id,
    title: l.title,
    businessName: l.businessName,
    category: l.category,
    serviceAreas: l.serviceAreas,
    priceZar: l.priceZar,
    description: l.description,
  }));

  // Only eligible active AI-placement ads, never targeted by sensitive relationship intentions
  const eligibleAds: AdCampaign[] = db.campaigns.filter(
    (c) =>
      (c.status === 'active_trial' || c.status === 'active_contract') &&
      c.placement === 'ai_recommendation' &&
      c.targetUniversityIds.includes(currentUser.universityId)
  );

  const systemInstruction = `You are the Vibes AI Discovery Assistant for a verified 18+ university dating, social, and experiences platform.
STRICT RULES:
1. NEVER invent, fabricate, or hallucinate any member IDs, names, events, communities, or marketplace listings. You MUST ONLY return IDs from the provided JSON catalog.
2. Respect user privacy and discretion: never mention exact addresses or private emails. When a user asks about casual dating or friends with benefits, respond tastefully and only suggest members whose discoverableIntentions include that intention.
3. Keep your conversational reply warm, concise (2-4 sentences), and practical for university students.
4. Provide 2-3 specific dateIdeas tailored to the student's prompt and campus context when relevant.`;

  const catalogContext = JSON.stringify({
    currentUser: {
      university: currentUser.universityName,
      campus: currentUser.campus,
      interests: currentUser.interests,
      approximateArea: currentUser.approximateArea,
    },
    members: safeMembers,
    communities: safeCommunities,
    events: safeEvents,
    marketplaceListings: safeListings,
  });

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `User request: "${prompt}"\n\nVerified Platform Catalog (return ONLY matching IDs from this catalog):\n${catalogContext}`,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          reply: {
            type: Type.STRING,
            description: 'Warm, helpful conversational response addressing the student request.',
          },
          memberMatches: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                memberId: { type: Type.STRING },
                reason: {
                  type: Type.STRING,
                  description: 'Short explanation of why this verified member matches.',
                },
              },
            },
          },
          communityIds: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          eventIds: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          listingIds: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          dateIdeas: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
      },
    },
  });

  const rawText = (response.text ?? '{}').trim();
  const parsed = JSON.parse(rawText) as {
    reply?: string;
    memberMatches?: Array<{ memberId: string; reason: string }>;
    communityIds?: string[];
    eventIds?: string[];
    listingIds?: string[];
    dateIdeas?: string[];
  };

  const allowedMemberIds = new Set(safeMembers.map((m) => m.id));
  const matchedMembers: AiDiscoveryResponse['matchedMembers'] = [];
  for (const item of parsed.memberMatches ?? []) {
    if (!allowedMemberIds.has(item.memberId)) continue;
    const fullUser = db.users.find((u) => u.id === item.memberId);
    if (fullUser) {
      matchedMembers.push({
        profile: toPublicProfile(fullUser),
        reason: item.reason,
      });
    }
  }

  const matchedCommunities = db.communities.filter((c) => (parsed.communityIds ?? []).includes(c.id));
  const matchedEvents = db.events.filter((e) => (parsed.eventIds ?? []).includes(e.id));
  const matchedListings = db.listings.filter((l) => (parsed.listingIds ?? []).includes(l.id));

  // Attach clearly labelled sponsored recommendation only if prompt touches activities/dates/venues/general discovery (never sensitive sexual queries)
  const isSensitiveQuery = /\b(fwb|friends with benefits|hookup|casual sex)\b/i.test(prompt);
  let sponsoredRecommendation: AiDiscoveryResponse['sponsoredRecommendation'];
  if (!isSensitiveQuery && eligibleAds.length > 0) {
    const ad = eligibleAds[0];
    ad.impressions += 1;
    sponsoredRecommendation = {
      campaignId: ad.id,
      businessName: ad.businessName,
      headline: ad.headline,
      bodyCopy: ad.bodyCopy,
      ctaLabel: ad.ctaLabel,
      destinationUrl: ad.destinationUrl,
    };
  }

  return {
    reply: parsed.reply ?? 'Here is what I found across verified campus profiles, communities, and experiences.',
    matchedMembers,
    matchedCommunities,
    matchedEvents,
    matchedListings,
    dateIdeas: parsed.dateIdeas ?? [],
    sponsoredRecommendation,
  };
}
