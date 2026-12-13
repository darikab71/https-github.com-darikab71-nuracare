export interface PersonalInfoInput {
  name?: string;
  username?: string;
  phoneNumber?: string;
  dateOfBirth?: string;
  country?: string;
  city?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_AVATAR_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
]);

export function validatePersonalInfo(input: PersonalInfoInput): ValidationResult {
  const errors: Record<string, string> = {};

  if (input.name !== undefined) {
    const trimmed = input.name.trim();
    if (trimmed.length === 0) {
      errors.name = 'Full name is required.';
    } else if (trimmed.length < 2 || trimmed.length > 80) {
      errors.name = 'Full name must be between 2 and 80 characters.';
    }
  }

  if (input.username !== undefined && input.username.trim() !== '') {
    const u = input.username.trim();
    if (!/^[a-zA-Z0-9_]{3,30}$/.test(u)) {
      errors.username = 'Username must be 3-30 characters using letters, numbers, or underscores.';
    }
  }

  if (input.phoneNumber !== undefined && input.phoneNumber.trim() !== '') {
    const p = input.phoneNumber.trim();
    if (!/^\+?[0-9\s\-()]{7,20}$/.test(p)) {
      errors.phoneNumber = 'Enter a valid phone number (7-20 digits).';
    }
  }

  if (input.dateOfBirth !== undefined && input.dateOfBirth.trim() !== '') {
    const dob = input.dateOfBirth.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
      errors.dateOfBirth = 'Use YYYY-MM-DD format for date of birth.';
    } else {
      const parsed = new Date(dob + 'T00:00:00Z');
      const now = new Date();
      if (Number.isNaN(parsed.getTime()) || parsed > now || parsed.getUTCFullYear() < 1900) {
        errors.dateOfBirth = 'Enter a valid past date of birth.';
      }
    }
  }

  if (input.country !== undefined && input.country.trim().length > 80) {
    errors.country = 'Country name is too long.';
  }

  if (input.city !== undefined && input.city.trim().length > 80) {
    errors.city = 'City name is too long.';
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function validateEmailAddress(email: string): string | null {
  const trimmed = (email || '').trim();
  if (!trimmed) return 'Email address is required.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return 'Enter a valid email address.';
  }
  return null;
}

export function validatePasswordChange(password: string, confirmPassword: string): string | null {
  if (!password || password.length < 8) {
    return 'New password must be at least 8 characters.';
  }
  if (password !== confirmPassword) {
    return 'Passwords do not match.';
  }
  return null;
}

export function getAuthAccountSummary(authUser: any) {
  if (!authUser || (authUser.id && String(authUser.id).startsWith('guest_'))) {
    return {
      isGuest: true,
      email: null,
      emailVerified: false,
      provider: 'guest',
      canChangePassword: false,
      canChangeEmail: false,
      createdAt: null,
      fallbackName: authUser?.name || 'Guest Explorer',
    };
  }

  const provider =
    authUser.app_metadata?.provider ||
    authUser.identities?.[0]?.provider ||
    'email';

  const providersList: string[] = Array.isArray(authUser.app_metadata?.providers)
    ? authUser.app_metadata.providers
    : [provider];

  const hasEmailIdentity = providersList.includes('email');

  return {
    isGuest: false,
    email: authUser.email || null,
    emailVerified: Boolean(authUser.email_confirmed_at || authUser.confirmed_at),
    provider,
    canChangePassword: hasEmailIdentity,
    canChangeEmail: true,
    createdAt: authUser.created_at || null,
    fallbackName:
      authUser.user_metadata?.full_name ||
      authUser.user_metadata?.name ||
      (authUser.email ? authUser.email.split('@')[0] : '') ||
      '',
  };
}
