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

const PUBLIC_OR_NON_ACADEMIC_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.uk',
  'yahoo.co.za',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'gmx.com',
  'yandex.com',
  'mail.com',
]);

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  '10minutemail.com',
  'guerrillamail.com',
  'yopmail.com',
  'trashmail.com',
  'sharklasers.com',
  'getnada.com',
]);

export function extractEmailDomain(email: string): string {
  const parts = email.toLowerCase().trim().split('@');
  if (parts.length !== 2) return '';
  return parts[1].trim();
}

export function isValidEmailSyntax(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

export function isAlumniDomain(domain: string): boolean {
  const clean = domain.toLowerCase().trim();
  return (
    clean.startsWith('alumni.') ||
    clean.includes('.alumni.') ||
    clean.startsWith('alum.') ||
    clean.includes('.alum.')
  );
}

export function isBlockedAlumniOrPublicDomain(domain: string): { blocked: boolean; reason?: string } {
  const clean = domain.toLowerCase().trim();
  if (!clean) return { blocked: true, reason: 'Invalid email domain.' };
  if (DISPOSABLE_EMAIL_DOMAINS.has(clean)) {
    return { blocked: true, reason: 'Disposable burner emails are not accepted on Vibes.' };
  }
  if (isAlumniDomain(clean)) {
    return {
      blocked: true,
      reason: 'Alumni domains (@alumni.*) are blocked because Vibes is exclusively for currently enrolled 18+ students.',
    };
  }
  if (PUBLIC_OR_NON_ACADEMIC_DOMAINS.has(clean)) {
    return {
      blocked: true,
      reason: `Personal email domains (@${clean}) cannot auto-verify. Use your university email or switch to "Verify with Student Card".`,
    };
  }
  return { blocked: false };
}

export function isDisposableEmail(email: string): boolean {
  const domain = extractEmailDomain(email);
  return DISPOSABLE_EMAIL_DOMAINS.has(domain);
}

export function isValidUniversityHostname(domain: string): boolean {
  const clean = domain.toLowerCase().trim().replace(/^@/, '');
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(clean)) return false;
  if (PUBLIC_OR_NON_ACADEMIC_DOMAINS.has(clean) || DISPOSABLE_EMAIL_DOMAINS.has(clean) || isAlumniDomain(clean)) {
    return false;
  }
  return true;
}

export function validateSafeDocumentImageDataUrl(value: string | undefined): { valid: boolean; reason?: string } {
  if (!value || typeof value !== 'string') {
    return { valid: false, reason: 'Please upload a photo or scan of your student ID card or proof of registration.' };
  }
  const trimmed = value.trim();
  if (trimmed.length > 1_600_000) {
    return { valid: false, reason: 'Uploaded document image is too large (max ~1.2 MB).' };
  }
  if (trimmed.startsWith('/src/assets/images/')) {
    return { valid: true };
  }
  const safeDataUrlPattern = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;
  if (!safeDataUrlPattern.test(trimmed)) {
    return {
      valid: false,
      reason: 'Only PNG, JPEG, or WebP images are permitted for student card verification.',
    };
  }
  return { valid: true };
}

