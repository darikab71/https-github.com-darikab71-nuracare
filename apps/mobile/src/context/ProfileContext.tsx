import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase, isSupabaseConfigured } from '../services/supabase/client';
import { useAuth } from './AuthContext';
import { storage } from '../storage/mmkv';
import { useAuthStore } from '../store';
import { clearProfile as clearStoredProfile, getProfile, saveProfile } from '../storage/profileStorage';
import { ALLOWED_AVATAR_MIMES, MAX_AVATAR_BYTES } from '@nuracare/shared';

export interface ProfileData {
  id: string;
  name: string;
  username?: string | null;
  phoneNumber?: string | null;
  dateOfBirth?: string | null;
  avatarUrl?: string | null;
  country?: string | null;
  city?: string | null;
  age?: number | string | null;
  gender?: string | null;
  culturalHeritage?: string;
  langPref?: string;
  fastingMode?: string;
  conditions?: string[];
  medications?: string | string[];
  medicalNotes?: string;
  records?: any[];
  onboardingCompleted?: boolean;
  _fallback?: boolean;
  _fetchError?: boolean;
  _pendingSync?: boolean;
}

type ProfileContextType = {
  profile: ProfileData | null;
  loading: boolean;
  saving: boolean;
  saveError: string | null;
  clearSaveError: () => void;
  setProfile: (updates: Partial<ProfileData>) => Promise<ProfileData | null>;
  refreshProfile: () => Promise<void>;
  checkUsernameAvailable: (username: string) => Promise<boolean>;
  uploadAvatar: (asset: { uri: string; mimeType?: string; fileName?: string; fileSize?: number }) => Promise<string>;
  removeAvatar: () => Promise<void>;
  clearProfile: () => void;
};

const ProfileContext = createContext<ProfileContextType>({} as ProfileContextType);

function mapRowToProfile(row: any, userId: string, authUser?: any): ProfileData {
  const fastingMode = storage.getString(`fastingMode_${userId}`) || 'None';
  const culturalHeritage = storage.getString(`culturalHeritage_${userId}`) || 'Global';
  const langPref = storage.getString(`langPref_${userId}`) || 'English';
  const gender = storage.getString(`gender_${userId}`) || row.gender || null;
  const loc = row.location && typeof row.location === 'object' ? row.location : {};
  const metaName = authUser?.user_metadata?.full_name || authUser?.user_metadata?.name || '';

  return {
    ...row,
    name: row.name || metaName || '',
    username: row.username ?? null,
    phoneNumber: row.phone_number ?? null,
    dateOfBirth: row.date_of_birth ?? null,
    avatarUrl: row.avatar_url ?? authUser?.user_metadata?.avatar_url ?? null,
    country: loc.country ?? null,
    city: loc.city ?? null,
    medicalNotes: row.medical_notes ?? '',
    fastingMode,
    culturalHeritage,
    langPref,
    gender,
    onboardingCompleted: Boolean(row.name || row.age || (Array.isArray(row.conditions) && row.conditions.length > 0)),
  };
}

export function ProfileProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { user: storeUser } = useAuthStore();
  const currentUser = user || storeUser;
  const [profile, setProfileState] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const clearSaveError = useCallback(() => setSaveError(null), []);

  const fetchProfile = useCallback(async () => {
    if (!currentUser?.id) {
      setProfileState(null);
      setLoading(false);
      return;
    }

    const userId = String(currentUser.id);
    if (userId.startsWith('guest_')) {
      const stored = getProfile(userId) || {};
      const guestProfile: ProfileData = {
        id: userId,
        name: stored.name || currentUser.name || 'Guest Explorer',
        username: null,
        phoneNumber: null,
        dateOfBirth: null,
        avatarUrl: null,
        country: stored.country || null,
        city: stored.city || null,
        age: stored.age ?? null,
        gender: stored.gender ?? null,
        culturalHeritage: stored.culturalHeritage || 'Global',
        langPref: stored.langPref || 'English',
        conditions: Array.isArray(stored.conditions) ? stored.conditions : [],
        medications: stored.medications ?? [],
        fastingMode: stored.fastingMode || currentUser.fastingMode || 'None',
        medicalNotes: stored.medicalNotes || '',
        records: Array.isArray(stored.records) ? stored.records : [],
        onboardingCompleted: Boolean(stored.onboardingCompleted),
      };
      setProfileState(guestProfile);
      setLoading(false);
      return;
    }

    const cached = getProfile(userId);
    if (cached && !profile) {
      setProfileState(cached);
    }

    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();

      if (data) {
        const full = mapRowToProfile(data, userId, currentUser);
        setProfileState(full);
        saveProfile(full, userId);
      } else if (error && error.code === 'PGRST116') {
        const metaName =
          currentUser.user_metadata?.full_name ||
          currentUser.user_metadata?.name ||
          currentUser.name ||
          '';
        const fallback: ProfileData = {
          ...(cached || {}),
          id: userId,
          name: cached?.name || metaName,
          avatarUrl: cached?.avatarUrl ?? currentUser.user_metadata?.avatar_url ?? null,
          conditions: cached?.conditions || [],
          medications: cached?.medications || [],
          onboardingCompleted: Boolean(cached?.onboardingCompleted),
          _fallback: true,
        };
        setProfileState(fallback);
        saveProfile(fallback, userId);
      } else if (error) {
        console.warn('[ProfileContext] Fetch error, preserving cached profile:', error.message);
        if (cached) {
          setProfileState({ ...cached, _fetchError: true });
        } else {
          const metaName = currentUser.user_metadata?.full_name || currentUser.user_metadata?.name || '';
          setProfileState({ id: userId, name: metaName, _fetchError: true });
        }
      }
    } catch (err: any) {
      console.warn('[ProfileContext] Network error fetching profile:', err?.message);
      if (cached) {
        setProfileState({ ...cached, _fetchError: true });
      }
    } finally {
      setLoading(false);
    }
  }, [currentUser?.id]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  const setProfile = async (updates: Partial<ProfileData>): Promise<ProfileData | null> => {
    if (!currentUser?.id) {
      throw new Error('No active user session.');
    }
    const userId = String(currentUser.id);
    setSaveError(null);

    if (userId.startsWith('guest_')) {
      const stored = getProfile(userId) || {};
      const merged: ProfileData = { ...(profile || stored), ...updates, id: userId };
      saveProfile(merged, userId);
      setProfileState(merged);
      return merged;
    }

    setSaving(true);
    try {
      const dbPayload: Record<string, any> = {};

      if ('name' in updates) dbPayload.name = updates.name?.trim() || null;
      if ('username' in updates) dbPayload.username = updates.username?.trim() || null;
      if ('phoneNumber' in updates) dbPayload.phone_number = updates.phoneNumber?.trim() || null;
      if ('dateOfBirth' in updates) dbPayload.date_of_birth = updates.dateOfBirth?.trim() || null;
      if ('avatarUrl' in updates) dbPayload.avatar_url = updates.avatarUrl || null;
      if ('age' in updates) dbPayload.age = updates.age !== undefined && updates.age !== '' ? String(updates.age) : null;
      if ('conditions' in updates) dbPayload.conditions = updates.conditions ?? [];
      if ('medications' in updates) dbPayload.medications = updates.medications ?? [];
      if ('records' in updates) dbPayload.records = updates.records ?? [];
      if ('medicalNotes' in updates) dbPayload.medical_notes = updates.medicalNotes ?? '';

      if ('country' in updates || 'city' in updates) {
        const existingLoc = (profile?.country || profile?.city)
          ? { country: profile?.country || null, city: profile?.city || null }
          : {};
        dbPayload.location = {
          ...existingLoc,
          ...('country' in updates ? { country: updates.country?.trim() || null } : {}),
          ...('city' in updates ? { city: updates.city?.trim() || null } : {}),
        };
      }

      if ('fastingMode' in updates && updates.fastingMode !== undefined) {
        storage.set(`fastingMode_${userId}`, updates.fastingMode);
      }
      if ('culturalHeritage' in updates && updates.culturalHeritage !== undefined) {
        storage.set(`culturalHeritage_${userId}`, updates.culturalHeritage);
      }
      if ('langPref' in updates && updates.langPref !== undefined) {
        storage.set(`langPref_${userId}`, updates.langPref);
      }
      if ('gender' in updates && updates.gender !== undefined && updates.gender !== null) {
        storage.set(`gender_${userId}`, updates.gender);
      }

      if (!isSupabaseConfigured) {
        throw new Error('Offline or unconfigured: profile changes could not be saved to the server.');
      }

      const { data, error } = await supabase
        .from('profiles')
        .upsert({ id: userId, ...dbPayload, updated_at: new Date().toISOString() })
        .select()
        .single();

      if (error || !data) {
        const msg =
          error?.code === '23505'
            ? 'This username is already taken. Please choose another.'
            : error?.message || 'Failed to save profile to server.';
        setSaveError(msg);
        throw new Error(msg);
      }

      const merged = mapRowToProfile(data, userId, currentUser);
      if (updates.onboardingCompleted !== undefined) {
        merged.onboardingCompleted = updates.onboardingCompleted;
      }
      setProfileState(merged);
      saveProfile(merged, userId);
      return merged;
    } finally {
      setSaving(false);
    }
  };

  const checkUsernameAvailable = async (username: string): Promise<boolean> => {
    const clean = username.trim();
    if (!clean || !isSupabaseConfigured || !currentUser?.id || String(currentUser.id).startsWith('guest_')) {
      return false;
    }
    const { data, error } = await supabase.rpc('is_username_available', { p_username: clean });
    if (error) {
      throw new Error(error.message);
    }
    return Boolean(data);
  };

  const uploadAvatar = async (asset: {
    uri: string;
    mimeType?: string;
    fileName?: string;
    fileSize?: number;
  }): Promise<string> => {
    if (!currentUser?.id || String(currentUser.id).startsWith('guest_')) {
      throw new Error('Sign in with an account to upload a profile picture.');
    }
    if (!isSupabaseConfigured) {
      throw new Error('Supabase storage is not configured.');
    }
    const mime = (asset.mimeType || 'image/jpeg').toLowerCase();
    if (!ALLOWED_AVATAR_MIMES.has(mime)) {
      throw new Error('Unsupported avatar image format. Use JPEG, PNG, WebP, or HEIC.');
    }
    if (typeof asset.fileSize === 'number' && asset.fileSize > MAX_AVATAR_BYTES) {
      throw new Error('Profile picture must be 5 MB or smaller.');
    }

    const userId = String(currentUser.id);
    const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
    const storagePath = `users/${userId}/avatar_${Date.now()}.${ext}`;

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (!token) {
      throw new Error('Your session expired. Please sign in again.');
    }

    const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
    const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!;
    const uploadUrl = `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/profile-avatars/${storagePath}`;

    const formData = new FormData();
    formData.append('file', {
      uri: asset.uri,
      name: asset.fileName || `avatar.${ext}`,
      type: mime,
    } as any);

    const res = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: anonKey,
        'x-upsert': 'true',
      },
      body: formData,
    });

    if (!res.ok) {
      throw new Error(`Avatar upload failed (${res.status}).`);
    }

    const { data: pub } = supabase.storage.from('profile-avatars').getPublicUrl(storagePath);
    if (!pub?.publicUrl) {
      throw new Error('Unable to resolve uploaded avatar URL.');
    }

    await setProfile({ avatarUrl: pub.publicUrl });
    return pub.publicUrl;
  };

  const removeAvatar = async () => {
    await setProfile({ avatarUrl: null });
  };

  const clearProfile = () => {
    const uid = currentUser?.id ? String(currentUser.id) : null;
    setProfileState(null);
    setSaveError(null);
    clearStoredProfile(uid);
    setLoading(false);
  };

  return (
    <ProfileContext.Provider
      value={{
        profile,
        loading,
        saving,
        saveError,
        clearSaveError,
        setProfile,
        refreshProfile: fetchProfile,
        checkUsernameAvailable,
        uploadAvatar,
        removeAvatar,
        clearProfile,
      }}
    >
      {children}
    </ProfileContext.Provider>
  );
}

export function useProfile() {
  return useContext(ProfileContext);
}
