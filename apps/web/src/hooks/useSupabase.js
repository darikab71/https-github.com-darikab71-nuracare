import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/context/AuthContext';

const GUEST_PROFILE_KEY = 'nuracare_guest_profile';

function mapWebRowToProfile(data, user, subRow) {
  const hasActiveSub = Boolean(
    subRow &&
      subRow.status === 'active' &&
      (!subRow.current_period_end || new Date(subRow.current_period_end) > new Date())
  );
  const fastingMode = localStorage.getItem(`fastingMode_${user.id}`) || 'None';
  const culturalHeritage = localStorage.getItem(`culturalHeritage_${user.id}`) || 'Global';
  const langPref = localStorage.getItem(`langPref_${user.id}`) || 'English';
  const loc = data.location && typeof data.location === 'object' ? data.location : {};
  const metaName = user.user_metadata?.full_name || user.user_metadata?.name || '';

  return {
    ...data,
    name: data.name || metaName || '',
    username: data.username ?? null,
    phoneNumber: data.phone_number ?? null,
    dateOfBirth: data.date_of_birth ?? null,
    avatarUrl: data.avatar_url ?? user.user_metadata?.avatar_url ?? null,
    country: loc.country ?? null,
    city: loc.city ?? null,
    is_premium: hasActiveSub || Boolean(data.is_premium),
    subscription_plan: subRow?.plan_id || 'basic',
    subscription_status: subRow?.status || 'none',
    medicalNotes: data.medical_notes ?? '',
    fastingMode,
    culturalHeritage,
    langPref,
  };
}

export function useSupabaseProfile() {
  const { user } = useAuth();
  const [profile, setProfileState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const fetchProfile = async () => {
    if (!user) {
      try {
        const saved = localStorage.getItem(GUEST_PROFILE_KEY);
        setProfileState(saved ? JSON.parse(saved) : null);
      } catch {
        setProfileState(null);
      }
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();

      if (data) {
        const { data: subRow } = await supabase
          .from('user_subscriptions')
          .select('plan_id, status, current_period_end')
          .eq('user_id', user.id)
          .maybeSingle();
        setProfileState(mapWebRowToProfile(data, user, subRow));
      } else if (error && error.code === 'PGRST116') {
        const metaName = user.user_metadata?.full_name || user.user_metadata?.name || '';
        const { data: newProfile } = await supabase
          .from('profiles')
          .upsert({ id: user.id, name: metaName, updated_at: new Date() })
          .select()
          .single();
        if (newProfile) {
          setProfileState(mapWebRowToProfile(newProfile, user, null));
        } else {
          setProfileState({ id: user.id, name: metaName, _fallback: true });
        }
      } else {
        console.error('Error fetching profile', error);
        setProfileState((prev) => prev || { id: user.id, name: user.user_metadata?.full_name || '', _fetchError: true });
      }
    } catch (e) {
      console.error('Profile fetch failed', e);
      setProfileState((prev) => prev || { id: user.id, name: user.user_metadata?.full_name || '', _fetchError: true });
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchProfile();
  }, [user?.id]);

  const updateProfile = async (updates) => {
    if (!user) {
      const merged = { ...(profile || {}), ...updates };
      try {
        localStorage.setItem(GUEST_PROFILE_KEY, JSON.stringify(merged));
      } catch (e) {}
      setProfileState(merged);
      return merged;
    }

    const dbPayload = {};
    if ('name' in updates) dbPayload.name = updates.name?.trim() || null;
    if ('username' in updates) dbPayload.username = updates.username?.trim() || null;
    if ('phoneNumber' in updates) dbPayload.phone_number = updates.phoneNumber?.trim() || null;
    if ('dateOfBirth' in updates) dbPayload.date_of_birth = updates.dateOfBirth?.trim() || null;
    if ('avatarUrl' in updates) dbPayload.avatar_url = updates.avatarUrl || null;
    if ('age' in updates) dbPayload.age = updates.age;
    if ('conditions' in updates) dbPayload.conditions = updates.conditions;
    if ('medications' in updates) dbPayload.medications = updates.medications;
    if ('records' in updates) dbPayload.records = updates.records;
    if ('medicalNotes' in updates) dbPayload.medical_notes = updates.medicalNotes;

    if ('country' in updates || 'city' in updates) {
      dbPayload.location = {
        country: 'country' in updates ? (updates.country?.trim() || null) : (profile?.country || null),
        city: 'city' in updates ? (updates.city?.trim() || null) : (profile?.city || null),
      };
    }

    if ('fastingMode' in updates) localStorage.setItem(`fastingMode_${user.id}`, updates.fastingMode);
    if ('culturalHeritage' in updates) localStorage.setItem(`culturalHeritage_${user.id}`, updates.culturalHeritage);
    if ('langPref' in updates) localStorage.setItem(`langPref_${user.id}`, updates.langPref);

    setSaving(true);
    try {
      const { data, error } = await supabase
        .from('profiles')
        .upsert({ id: user.id, ...dbPayload, updated_at: new Date().toISOString() })
        .select()
        .single();

      if (error || !data) {
        const msg =
          error?.code === '23505'
            ? 'This username is already taken. Please choose another.'
            : error?.message || 'Failed to save profile to server.';
        throw new Error(msg);
      }

      const mapped = mapWebRowToProfile(data, user, null);
      setProfileState((prev) => ({
        ...mapped,
        is_premium: prev?.is_premium ?? mapped.is_premium,
        subscription_plan: prev?.subscription_plan ?? mapped.subscription_plan,
        subscription_status: prev?.subscription_status ?? mapped.subscription_status,
      }));
      return mapped;
    } finally {
      setSaving(false);
    }
  };

  const uploadAvatar = async (file) => {
    if (!user) throw new Error('Sign in to upload a profile picture.');
    if (!file) throw new Error('No file selected.');
    if (file.size > 5 * 1024 * 1024) throw new Error('Profile picture must be 5 MB or smaller.');
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic'];
    if (!allowed.includes((file.type || '').toLowerCase())) {
      throw new Error('Unsupported image format. Use JPEG, PNG, WebP, or HEIC.');
    }
    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
    const path = `users/${user.id}/avatar_${Date.now()}.${ext}`;
    const { error: upErr } = await supabase.storage
      .from('profile-avatars')
      .upload(path, file, { contentType: file.type, upsert: true });
    if (upErr) throw new Error(upErr.message);

    const { data: pub } = supabase.storage.from('profile-avatars').getPublicUrl(path);
    if (!pub?.publicUrl) throw new Error('Unable to resolve uploaded avatar URL.');
    await updateProfile({ avatarUrl: pub.publicUrl });
    return pub.publicUrl;
  };

  const removeAvatar = async () => {
    await updateProfile({ avatarUrl: null });
  };

  const clearProfile = () => {
    setProfileState(null);
    localStorage.removeItem(GUEST_PROFILE_KEY);
    setLoading(false);
  };

  return {
    profile,
    setProfile: updateProfile,
    clearProfile,
    refreshProfile: fetchProfile,
    uploadAvatar,
    removeAvatar,
    loading,
    saving,
  };
}

export function useSupabaseSessions() {
  const { user } = useAuth();
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) {
      setSessions([]);
      setLoading(false);
      return;
    }

    async function fetchSessions() {
      setLoading(true);
      const { data, error } = await supabase
        .from('sessions')
        .select('*')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false });
        
      if (!error && data) {
        setSessions(data);
      }
      setLoading(false);
    }

    fetchSessions();
  }, [user]);

  const saveSession = async (sessionData) => {
    if (!user) return;
    
    const isNew = !sessions.find(s => s.id === sessionData.id);
    
    const { data, error } = await supabase
      .from('sessions')
      .upsert({ 
        id: sessionData.id,
        user_id: user.id,
        name: sessionData.name || 'New Session',
        messages: sessionData.messages || [],
        updated_at: new Date()
      })
      .select()
      .single();

    if (!error && data) {
      if (isNew) {
        setSessions(prev => [data, ...prev]);
      } else {
        setSessions(prev => prev.map(s => s.id === data.id ? data : s));
      }
    } else {
      console.error('Error saving session', error);
    }
  };
  
  const deleteSession = async (sessionId) => {
    if (!user) return;
    const { error } = await supabase.from('sessions').delete().eq('id', sessionId);
    if (!error) {
      setSessions(prev => prev.filter(s => s.id !== sessionId));
    }
  };

  const clearSessions = () => setSessions([]);

  return { sessions, saveSession, deleteSession, clearSessions, loading };
}
