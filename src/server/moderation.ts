const PROHIBITED_TERMS = [
  'nude',
  'nudes',
  'explicit',
  'porn',
  'xxx',
  'onlyfans',
  'escort',
  'send pics',
  'sex tape',
  'nsfw',
  'wire money',
  'crypto transfer',
];

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
}

export function moderateTextContent(text: string): ModerationResult {
  const normalized = text.toLowerCase().trim();
  if (!normalized) {
    return { allowed: false, reason: 'Content cannot be empty.' };
  }
  if (normalized.length > 2000) {
    return { allowed: false, reason: 'Content exceeds 2,000 character limit.' };
  }
  for (const term of PROHIBITED_TERMS) {
    const regex = new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
    if (regex.test(normalized)) {
      return {
        allowed: false,
        reason:
          'This message or post violates Vibes community safety rules against explicit sexual content or financial solicitation.',
      };
    }
  }
  return { allowed: true };
}

export function validateSafeImageUrl(url: string | undefined): boolean {
  if (!url) return true;
  if (url.startsWith('/src/assets/images/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isEligibleAdult(dateOfBirthIso: string): { valid: boolean; age: number } {
  const dob = new Date(dateOfBirthIso);
  if (Number.isNaN(dob.getTime())) {
    return { valid: false, age: 0 };
  }
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - dob.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  return { valid: age >= 18 && age <= 99, age };
}
