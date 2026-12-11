import type {
  AdCampaign,
  AuditLogEntry,
  BookingRecord,
  CampusEvent,
  Community,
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
  StudentVerificationRequest,
  UniversityDomain,
  UserAccount,
} from '../types/vibes';
import { handleStaticApiFallback } from './staticFallback';

let memoryToken: string | null = null;
let staticFallbackMode = false;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (staticFallbackMode) {
    return handleStaticApiFallback<T>(path, options, memoryToken);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }

  try {
    const res = await fetch(path, { ...options, headers });
    const contentType = res.headers.get('content-type') || '';

    // Static hosts (e.g., Cloudflare Pages) return 404/405 or text/html SPA fallback for /api/* routes
    if (res.status === 404 || res.status === 405 || !contentType.includes('application/json')) {
      staticFallbackMode = true;
      return handleStaticApiFallback<T>(path, options, memoryToken);
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
    }
    return data as T;
  } catch (err) {
    // Network / offline fallback when backend is unreachable
    if (err instanceof TypeError) {
      staticFallbackMode = true;
      return handleStaticApiFallback<T>(path, options, memoryToken);
    }
    throw err;
  }
}

export interface DiscoverCandidate {
  profile: PublicProfile;
  recentPosts: SocialPost[];
}

export interface DiscoverPayload {
  candidates: DiscoverCandidate[];
  allowance: {
    used: number;
    total: number;
    base: number;
    bonus: number;
    participationScore: number;
  };
  sponsoredDiscovery: AdCampaign | null;
}

export interface ConnectionsPayload {
  incomingRequests: Array<{
    id: string;
    discreetNotificationText: string;
    isSensitiveIntention: boolean;
    createdAt: string;
    senderPreview: PublicProfile;
    note?: string;
  }>;
  activeMatches: Array<{
    match: MatchRecord;
    partner: PublicProfile;
    lastMessage: DirectMessage | null;
    unreadCount: number;
  }>;
}

export interface AiDiscoverResult {
  reply: string;
  matchedMembers: Array<{ profile: PublicProfile; reason: string }>;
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

export interface VideoFeedItem {
  video: SocialVideo;
  author: PublicProfile;
  authorVideoCount: number;
  recentPosts: SocialPost[];
}

export interface ProfileDetailPayload {
  profile: PublicProfile;
  videos: SocialVideo[];
  posts: SocialPost[];
  isMatched: boolean;
  matchId: string | null;
}

export const api = {
  getUniversities: () => request<{ universities: UniversityDomain[] }>('/api/universities'),

  requestOtp: (email: string) =>
    request<{
      sent: boolean;
      verificationMode: string;
      university: UniversityDomain | null;
      deliveryMode: 'resend' | 'brevo' | 'preview';
      previewVerificationCode?: string;
      notice: string;
    }>('/api/auth/request-otp', { method: 'POST', body: JSON.stringify({ email }) }),

  register: (payload: Record<string, unknown>) =>
    request<{
      pendingVerification?: boolean;
      token?: string;
      user?: UserAccount;
      request?: { id: string; status: string; institutionName: string; email: string };
      message?: string;
    }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (email: string, password: string) =>
    request<{ token: string; user: UserAccount }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  demoSwitch: (userId: string) =>
    request<{ token: string; user: UserAccount }>('/api/auth/demo-switch', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  getMe: () => request<{ user: UserAccount }>('/api/me'),

  updateMe: (updates: Partial<UserAccount>) =>
    request<{ user: UserAccount }>('/api/me', { method: 'PATCH', body: JSON.stringify(updates) }),

  exportMyData: () => request<Record<string, unknown>>('/api/me/export'),

  deleteMyAccount: () => request<{ deleted: boolean }>('/api/me', { method: 'DELETE' }),

  getVideoFeed: (tab: string, authorIds?: string[]) => {
    const qs = new URLSearchParams({ tab });
    if (authorIds && authorIds.length > 0) {
      qs.set('authorIds', authorIds.join(','));
    }
    return request<{
      items: VideoFeedItem[];
      allowance: { used: number; total: number; bonus: number; participationScore: number };
    }>(`/api/videos/feed?${qs.toString()}`);
  },

  createVideo: (payload: {
    title: string;
    caption: string;
    communityName: string;
    coverImageUrl?: string;
    videoUrl?: string;
    isIntroProfileVideo?: boolean;
  }) =>
    request<{ video: SocialVideo; participationScore: number; dailyDiscoveryBonus: number }>('/api/videos', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  toggleVideoLike: (videoId: string) =>
    request<{ likeUserIds: string[] }>(`/api/videos/${videoId}/like`, { method: 'POST' }),

  getProfileDetail: (profileId: string) => request<ProfileDetailPayload>(`/api/profiles/${profileId}`),

  getDiscover: (params: Record<string, string | number | boolean>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      qs.set(k, String(v));
    }
    return request<DiscoverPayload>(`/api/discover?${qs.toString()}`);
  },

  discoverAction: (payload: {
    targetUserId: string;
    action: 'like' | 'skip' | 'connect';
    intentionContext?: RelationshipIntention;
    note?: string;
    source?: 'discover' | 'social' | 'ai_assistant';
  }) =>
    request<{
      matched: boolean;
      match?: MatchRecord;
      partner?: PublicProfile;
      skipped?: boolean;
      allowance?: { used: number; total: number };
    }>('/api/discover/action', { method: 'POST', body: JSON.stringify(payload) }),

  getConnections: () => request<ConnectionsPayload>('/api/connections'),

  respondConnection: (likeId: string, decision: 'accept' | 'decline') =>
    request<{ accepted: boolean; match?: MatchRecord; partner?: PublicProfile }>('/api/connections/respond', {
      method: 'POST',
      body: JSON.stringify({ likeId, decision }),
    }),

  getSocialFeed: (tab: string, communityId = 'all') =>
    request<{
      posts: SocialPost[];
      communities: Community[];
      events: CampusEvent[];
      sponsoredPost: AdCampaign | null;
    }>(`/api/social/feed?tab=${encodeURIComponent(tab)}&communityId=${encodeURIComponent(communityId)}`),

  createPost: (payload: { content: string; communityId: string; postType: string; imageUrl?: string }) =>
    request<{ post: SocialPost; participationScore: number; dailyDiscoveryBonus: number }>('/api/social/posts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  togglePostLike: (postId: string) =>
    request<{ likeUserIds: string[] }>(`/api/social/posts/${postId}/like`, { method: 'POST' }),

  addComment: (postId: string, body: string) =>
    request<{ comment: SocialPost['comments'][0]; participationScore: number; dailyDiscoveryBonus: number }>(
      `/api/social/posts/${postId}/comments`,
      { method: 'POST', body: JSON.stringify({ body }) }
    ),

  toggleFollow: (targetId: string) =>
    request<{ followingUserIds: string[] }>(`/api/social/follow/${targetId}`, { method: 'POST' }),

  toggleCommunityJoin: (communityId: string) =>
    request<{
      joinedCommunityIds: string[];
      community: Community;
      participationScore: number;
      dailyDiscoveryBonus: number;
    }>(`/api/social/communities/${communityId}/join`, { method: 'POST' }),

  aiDiscover: (prompt: string) =>
    request<AiDiscoverResult>('/api/ai/discover', { method: 'POST', body: JSON.stringify({ prompt }) }),

  getMessages: (matchId: string) => request<{ messages: DirectMessage[] }>(`/api/messages/${matchId}`),

  sendMessage: (matchId: string, body: string) =>
    request<{ message: DirectMessage }>(`/api/messages/${matchId}`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    }),

  unmatch: (matchId: string, deleteConversation: boolean) =>
    request<{ unmatched: boolean }>('/api/safety/unmatch', {
      method: 'POST',
      body: JSON.stringify({ matchId, deleteConversation }),
    }),

  blockUser: (targetUserId: string) =>
    request<{ blockedUserIds: string[] }>('/api/safety/block', {
      method: 'POST',
      body: JSON.stringify({ targetUserId }),
    }),

  reportContent: (payload: {
    targetType: 'profile' | 'post' | 'message' | 'listing';
    targetId: string;
    reason: string;
    details?: string;
  }) => request<{ report: SafetyReport }>('/api/safety/report', { method: 'POST', body: JSON.stringify(payload) }),

  getMarketplace: (category = 'all', q = '') =>
    request<{
      listings: MarketplaceListing[];
      events: CampusEvent[];
      dateRequests: DatePlanRequest[];
      proposals: PlannerProposal[];
      bookings: BookingRecord[];
      sponsoredListing: AdCampaign | null;
    }>(`/api/marketplace?category=${encodeURIComponent(category)}&q=${encodeURIComponent(q)}`),

  createListing: (payload: {
    businessName: string;
    category: MarketplaceCategory;
    title: string;
    description: string;
    serviceAreas: string[];
    priceZar: number;
    pricingModel?: string;
    cancellationPolicy?: string;
  }) => request<{ listing: MarketplaceListing }>('/api/marketplace/listings', { method: 'POST', body: JSON.stringify(payload) }),

  createDateRequest: (payload: {
    matchId: string;
    locationArea: string;
    budgetZar: number;
    preferredDate: string;
    interests: string[];
    notes: string;
  }) =>
    request<{ dateRequest: DatePlanRequest; proposals: PlannerProposal[] }>('/api/marketplace/date-requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createProposal: (payload: {
    requestId: string;
    businessName: string;
    packageTitle: string;
    itinerarySummary: string;
    totalPriceZar: number;
  }) => request<{ proposal: PlannerProposal }>('/api/marketplace/proposals', { method: 'POST', body: JSON.stringify(payload) }),

  createBooking: (payload: {
    proposalId?: string;
    listingId?: string;
    scheduledDate?: string;
    paymentGateway: BookingRecord['paymentGateway'];
  }) => request<{ booking: BookingRecord }>('/api/marketplace/bookings', { method: 'POST', body: JSON.stringify(payload) }),

  bookingAction: (
    bookingId: string,
    payload: { action: 'complete' | 'review' | 'cancel_refund' | 'dispute'; rating?: number; comment?: string; disputeReason?: string }
  ) => request<{ booking: BookingRecord }>(`/api/marketplace/bookings/${bookingId}/action`, { method: 'POST', body: JSON.stringify(payload) }),

  getAdsDashboard: () =>
    request<{
      campaigns: AdCampaign[];
      universities: UniversityDomain[];
      contractOptions: Array<{ id: string; label: string; priceZar: number; notes: string }>;
    }>('/api/ads/dashboard'),

  createCampaign: (payload: Record<string, unknown>) =>
    request<{ campaign: AdCampaign }>('/api/ads/campaigns', { method: 'POST', body: JSON.stringify(payload) }),

  upgradeCampaign: (campaignId: string) =>
    request<{ campaign: AdCampaign }>(`/api/ads/campaigns/${campaignId}/upgrade`, { method: 'POST' }),

  trackAd: (campaignId: string, eventType: 'click' | 'enquiry') =>
    request<{ ok: boolean }>('/api/ads/track', { method: 'POST', body: JSON.stringify({ campaignId, eventType }) }),

  getAdminOverview: () =>
    request<{
      universities: UniversityDomain[];
      users: Array<{
        id: string;
        displayName: string;
        role: string;
        universityName: string;
        age: number;
        ageVerified: boolean;
        universityVerified: boolean;
        accountStatus: string;
        participationScore: number;
        isDemoFictional: boolean;
      }>;
      reports: SafetyReport[];
      campaigns: AdCampaign[];
      listings: MarketplaceListing[];
      auditLogs: AuditLogEntry[];
      verificationRequests: StudentVerificationRequest[];
      participationConfig: ParticipationConfig;
      metrics: {
        totalStudents: number;
        pendingVerifications: number;
        activeMatches: number;
        openReports: number;
        totalBookings: number;
        totalBookingVolumeZar: number;
        platformCommissionZar: number;
      };
    }>('/api/admin/overview'),

  reviewVerification: (
    id: string,
    payload: { decision: 'approve' | 'reject'; addDomainToAllowlist?: boolean; rejectionReason?: string }
  ) =>
    request<{ verificationRequest: StudentVerificationRequest; universities: UniversityDomain[] }>(
      `/api/admin/verifications/${id}/review`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  addUniversity: (payload: { name: string; shortName: string; domain: string; country: string; campuses: string[] }) =>
    request<{ university: UniversityDomain }>('/api/admin/universities', { method: 'POST', body: JSON.stringify(payload) }),

  toggleUniversity: (id: string) =>
    request<{ university: UniversityDomain }>(`/api/admin/universities/${id}`, { method: 'PATCH' }),

  moderateUser: (userId: string, status: string, reason: string) =>
    request<{ ok: boolean }>(`/api/admin/users/${userId}/moderate`, { method: 'POST', body: JSON.stringify({ status, reason }) }),

  resolveReport: (reportId: string, resolution: 'reviewed_action_taken' | 'dismissed', note: string) =>
    request<{ report: SafetyReport }>(`/api/admin/reports/${reportId}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ resolution, note }),
    }),

  approveCampaign: (campaignId: string, status: AdCampaign['status']) =>
    request<{ campaign: AdCampaign }>(`/api/admin/campaigns/${campaignId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    }),

  updateParticipationConfig: (updates: Partial<ParticipationConfig>) =>
    request<{ participationConfig: ParticipationConfig }>('/api/admin/participation', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }),
};
