import type { AdPlacement, MarketplaceCategory, RelationshipIntention } from '../types/vibes';

export const INTENTION_LABELS: Record<RelationshipIntention, string> = {
  long_term: 'Long-term relationship',
  dating: 'Dating',
  friendships: 'Friendships',
  casual_dating: 'Casual dating',
  friends_with_benefits: 'Friends with benefits',
  social_connections: 'Social connections',
};

export const MARKETPLACE_CATEGORY_LABELS: Record<MarketplaceCategory, string> = {
  date_planners: 'Date Planners',
  event_organisers: 'Event Organisers',
  photographers: 'Photographers',
  restaurants_venues: 'Restaurants & Venues',
  entertainment: 'Entertainment',
  activity_organisers: 'Activity Organisers',
  student_services: 'Student Services',
  local_businesses: 'Local Businesses',
};

export const AD_PLACEMENT_LABELS: Record<AdPlacement, string> = {
  social_feed: 'Sponsored Social Feed Post',
  discovery_card: 'Sponsored Discovery Placement',
  marketplace_featured: 'Sponsored Marketplace Listing',
  event_recommendation: 'Sponsored Event Recommendation',
  ai_recommendation: 'Sponsored AI Recommendation',
};

export const ALL_INTERESTS = [
  'Fitness',
  'Fashion',
  'Music',
  'Gaming',
  'Entrepreneurship',
  'Travel',
  'Food',
  'Nightlife',
  'Christian Communities',
  'Sports',
  'Photography',
  'Student Life',
];

export const DEMO_PERSONAS = [
  {
    id: 'u_demo_student',
    label: 'Thabo M. (Student)',
    subtitle: 'UCT Honours · Dating & Social',
  },
  {
    id: 'u_zandi',
    label: 'Zandi N. (Student)',
    subtitle: 'UCT Fine Art · Active Creator',
  },
  {
    id: 'u_planner_1',
    label: 'Nadia J. (Date Planner)',
    subtitle: 'Verified Experience Provider',
  },
  {
    id: 'u_advertiser_1',
    label: 'Kloof Roasters (Advertiser)',
    subtitle: 'Proof-to-Commit Brand Portal',
  },
  {
    id: 'u_admin_1',
    label: 'Trust & Safety (Admin)',
    subtitle: 'Domains, Moderation & Audit',
  },
];
