export type RelationshipIntention =
  | 'long_term'
  | 'dating'
  | 'friendships'
  | 'casual_dating'
  | 'friends_with_benefits'
  | 'social_connections';

export type UserRole = 'student' | 'provider' | 'advertiser' | 'admin';

export type AccountStatus = 'active' | 'pending_verification' | 'suspended' | 'banned';

export interface UniversityDomain {
  id: string;
  name: string;
  shortName: string;
  domain: string;
  country: string;
  campuses: string[];
  active: boolean;
  addedAt: string;
  launchTier?: 'launch_campus' | 'global_catalog';
}

export interface DiscoveryPreferences {
  minAge: number;
  maxAge: number;
  maxDistanceKm: number;
  discoverable: boolean;
  allowCrossUniversity: boolean;
  preferredGenders: string[];
  preferredIntentions: RelationshipIntention[];
  visibleIntentions: RelationshipIntention[];
  showSocialActivityOnProfile: boolean;
  incognitoMode: boolean;
}

export interface PublicProfile {
  id: string;
  displayName: string;
  age: number;
  gender: string;
  universityId: string;
  universityName: string;
  campus: string;
  degree: string;
  yearOfStudy: string;
  bio: string;
  interests: string[];
  hobbies: string[];
  lifestyle: {
    socialEnergy: string;
    weekends: string;
    smoking: string;
    fitness: string;
  };
  visibleIntentions: RelationshipIntention[];
  preferredConnectionTypes: string[];
  approximateArea: string;
  approximateDistanceKm: number;
  photos: string[];
  avatarColor: string;
  ageVerified: boolean;
  universityVerified: boolean;
  participationScore: number;
  isDemoFictional: boolean;
  followerCount: number;
  followingCount: number;
}

export interface UserAccount extends PublicProfile {
  role: UserRole;
  accountStatus: AccountStatus;
  email: string; // Private: never returned in public profile payloads
  dateOfBirth: string; // Private: used only for 18+ eligibility
  intentions: RelationshipIntention[];
  preferences: DiscoveryPreferences;
  dailyDiscoveryUsed: number;
  dailyDiscoveryBaseLimit: number;
  dailyDiscoveryBonus: number;
  popiaConsentAt: string;
  termsAcceptedAt: string;
  createdAt: string;
  blockedUserIds: string[];
  followingUserIds: string[];
  joinedCommunityIds: string[];
  verificationMethod?: 'allowlist_otp' | 'student_card_manual';
}

export interface StudentVerificationRequest {
  id: string;
  userId: string;
  email: string;
  displayName: string;
  age: number;
  institutionName: string;
  country: string;
  requestedDomain?: string;
  campus: string;
  documentType: 'student_id_card' | 'proof_of_registration';
  studentCardImageDataUrl: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  reviewedBy?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface LikeRecord {
  id: string;
  fromUserId: string;
  toUserId: string;
  intentionContext: RelationshipIntention;
  note?: string;
  status: 'pending' | 'matched' | 'declined';
  discreetNotificationText: string;
  createdAt: string;
}

export interface MatchRecord {
  id: string;
  userIds: [string, string];
  createdAt: string;
  lastMessageAt?: string;
  status: 'active' | 'unmatched';
  initiatedVia: 'discover' | 'social' | 'ai_assistant';
}

export interface DirectMessage {
  id: string;
  matchId: string;
  senderId: string;
  body: string;
  createdAt: string;
  read: boolean;
}

export interface Community {
  id: string;
  slug: string;
  name: string;
  description: string;
  category: string;
  universityId?: string;
  memberCount: number;
  accentHex: string;
}

export interface SocialComment {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorUniversity: string;
  body: string;
  createdAt: string;
}

export interface SocialPost {
  id: string;
  authorId: string;
  authorName: string;
  authorAge: number;
  authorUniversity: string;
  authorCampus: string;
  authorPhoto?: string;
  authorAvatarColor: string;
  communityId: string;
  communityName: string;
  universityId: string;
  postType: 'thought' | 'question' | 'experience' | 'discussion';
  content: string;
  imageUrl?: string;
  likeUserIds: string[];
  comments: SocialComment[];
  createdAt: string;
  isTrending?: boolean;
}

export interface SocialVideo {
  id: string;
  authorId: string;
  title: string;
  caption: string;
  communityName: string;
  durationSec: number;
  coverImageUrl?: string;
  videoUrl?: string;
  accentColor: string;
  isIntroProfileVideo: boolean;
  likeUserIds: string[];
  viewCount: number;
  createdAt: string;
}

export interface CampusEvent {
  id: string;
  title: string;
  description: string;
  universityId: string;
  universityName: string;
  locationArea: string;
  dateISO: string;
  category: string;
  organizerName: string;
  attendeeCount: number;
  priceLabel: string;
  imageUrl?: string;
  isDemoFictional: boolean;
}

export type MarketplaceCategory =
  | 'date_planners'
  | 'event_organisers'
  | 'photographers'
  | 'restaurants_venues'
  | 'entertainment'
  | 'activity_organisers'
  | 'student_services'
  | 'local_businesses';

export interface MarketplaceListing {
  id: string;
  providerId: string;
  providerName: string;
  businessName: string;
  category: MarketplaceCategory;
  title: string;
  description: string;
  serviceAreas: string[];
  priceZar: number;
  pricingModel: string;
  packages: {
    name: string;
    description: string;
    priceZar: number;
  }[];
  rating: number;
  reviewCount: number;
  verifiedProvider: boolean;
  imageUrl?: string;
  availability: string[];
  cancellationPolicy: string;
  isDemoFictional: boolean;
}

export interface DatePlanRequest {
  id: string;
  matchId: string;
  requesterId: string;
  partnerId: string;
  locationArea: string;
  budgetZar: number;
  preferredDate: string;
  interests: string[];
  notes: string;
  status: 'open' | 'proposals_received' | 'booked' | 'completed' | 'cancelled' | 'disputed';
  createdAt: string;
}

export interface PlannerProposal {
  id: string;
  requestId: string;
  plannerId: string;
  plannerName: string;
  businessName: string;
  packageTitle: string;
  itinerarySummary: string;
  totalPriceZar: number;
  platformFeeZar: number; // 30%
  providerPayoutZar: number; // 70%
  verified: boolean;
  rating: number;
  status: 'submitted' | 'selected' | 'declined';
}

export interface BookingRecord {
  id: string;
  listingId?: string;
  requestId?: string;
  proposalId?: string;
  customerId: string;
  partnerId?: string;
  providerId: string;
  providerName: string;
  title: string;
  scheduledDate: string;
  totalPriceZar: number;
  platformCommissionZar: number; // 30%
  providerPayoutZar: number; // 70%
  paymentGateway: 'paystack_za' | 'peach_payments' | 'ozow_eft' | 'card_configurable';
  paymentStatus: 'paid_escrow' | 'released_to_provider' | 'refund_requested' | 'refunded';
  bookingStatus: 'confirmed' | 'completed' | 'cancelled' | 'disputed';
  review?: {
    rating: number;
    comment: string;
    createdAt: string;
  };
  disputeReason?: string;
  createdAt: string;
}

export type AdPlacement =
  | 'social_feed'
  | 'discovery_card'
  | 'marketplace_featured'
  | 'event_recommendation'
  | 'ai_recommendation';

export interface AdCampaign {
  id: string;
  advertiserId: string;
  businessName: string;
  headline: string;
  bodyCopy: string;
  ctaLabel: string;
  destinationUrl: string;
  placement: AdPlacement;
  targetUniversityIds: string[];
  targetInterests: string[];
  planType: 'seven_day_trial' | 'four_month_contract';
  contractPriceZar: number;
  status: 'pending_approval' | 'active_trial' | 'trial_completed' | 'active_contract' | 'paused';
  impressions: number;
  uniqueReach: number;
  clicks: number;
  engagements: number;
  verifiedEnquiries: number;
  attributablePurchases: number;
  frequencyCapPerUserDaily: number;
  createdAt: string;
  trialEndsAt: string;
  contractEndsAt?: string;
}

export interface SafetyReport {
  id: string;
  reporterId: string;
  targetType: 'profile' | 'post' | 'message' | 'listing';
  targetId: string;
  reason: string;
  details: string;
  status: 'open' | 'reviewed_action_taken' | 'dismissed';
  createdAt: string;
  resolvedBy?: string;
  resolutionNote?: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  targetType: string;
  targetId: string;
  reason: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  kind: 'connection' | 'match' | 'message' | 'marketplace' | 'participation' | 'safety';
  message: string;
  read: boolean;
  createdAt: string;
}

export interface ParticipationConfig {
  baseDailyDiscoveryLimit: number;
  pointsPerPost: number;
  pointsPerComment: number;
  pointsPerCommunityJoin: number;
  bonusDiscoveryPer10Points: number;
  maxBonusDiscoveryPerDay: number;
  antiSpamMinPostSeconds: number;
}
