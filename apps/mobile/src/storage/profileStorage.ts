import { storage } from './mmkv';

const LEGACY_PROFILE_KEY = 'user_profile';

function getProfileKey(userId?: string | null): string {
  return userId ? `user_profile_${userId}` : LEGACY_PROFILE_KEY;
}

export function saveProfile(profile: any, userId?: string | null) {
  try {
    const key = getProfileKey(userId ?? profile?.id);
    if (!profile) {
      storage.delete(key);
      return;
    }
    storage.set(key, JSON.stringify(profile));
  } catch (e) {
    console.warn('[ProfileStorage] Failed to save profile:', e);
  }
}

export function getProfile(userId?: string | null): any | null {
  try {
    const key = getProfileKey(userId);
    const data = storage.getString(key);
    if (!data || data === 'undefined' || data === 'null') return null;
    return JSON.parse(data);
  } catch (e) {
    console.warn('[ProfileStorage] Corrupted profile in storage, resetting:', e);
    try {
      storage.delete(getProfileKey(userId));
    } catch {}
    return null;
  }
}

export function clearProfile(userId?: string | null) {
  try {
    if (userId) {
      storage.delete(getProfileKey(userId));
    }
    storage.delete(LEGACY_PROFILE_KEY);
  } catch (e) {
    console.warn('[ProfileStorage] Failed to clear profile:', e);
  }
}
