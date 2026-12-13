import { supabase, isSupabaseConfigured } from '../supabase/client';
import {
  buildEvidenceStoragePath,
  uploadMediaToStorage,
  validateMediaAsset,
} from '../community/mediaUpload';
import { SelectedMediaAsset } from '../../types/communityTypes';

export interface ChallengeRecord {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  objective_type: string;
  target_value: number;
  target_unit: string;
  allowed_verification_methods: string[];
  requires_financial_stake: boolean;
  entry_fee_cents: number;
  prize_pool_cents: number;
  xp_reward: number;
  nura_points_reward: number;
  status: string;
}

export interface ChallengeSessionRecord {
  id: string;
  challenge_id: string;
  user_id: string;
  verification_method: 'evidence' | 'location_checkin' | 'self_reported' | 'camera_pose' | 'device_health';
  status: string;
  measurement_value: number;
  measurement_unit: string | null;
  started_at: string | null;
  submitted_at: string | null;
  reviewed_at: string | null;
  review_reason: string | null;
  reward_settled: boolean;
}

export async function fetchActiveChallenges(): Promise<ChallengeRecord[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('challenges')
    .select('*')
    .eq('status', 'active')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as ChallengeRecord[];
}

export async function fetchMyChallengeSessions(userId: string): Promise<ChallengeSessionRecord[]> {
  if (!isSupabaseConfigured || !userId || userId.startsWith('guest_')) return [];
  const { data, error } = await supabase
    .from('challenge_sessions')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as ChallengeSessionRecord[];
}

export async function startServerChallengeSession(params: {
  challengeId: string;
  verificationMethod: 'evidence' | 'location_checkin' | 'self_reported';
  idempotencyKey?: string;
}): Promise<ChallengeSessionRecord> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Challenge verification requires an online connection.');
  }
  const key = params.idempotencyKey || `start_${params.challengeId}_${Date.now()}`;
  const { data, error } = await supabase.rpc('start_challenge_session', {
    p_challenge_id: params.challengeId,
    p_verification_method: params.verificationMethod,
    p_idempotency_key: key,
  });
  if (error) throw new Error(error.message);
  return data as ChallengeSessionRecord;
}

export async function submitEvidenceForSession(params: {
  sessionId: string;
  userId: string;
  measurementValue: number;
  asset: SelectedMediaAsset;
  signal?: AbortSignal;
  onProgress?: (p: number) => void;
}): Promise<ChallengeSessionRecord> {
  validateMediaAsset(params.asset);
  const storagePath = buildEvidenceStoragePath({
    userId: params.userId,
    sessionId: params.sessionId,
    fileName: params.asset.fileName,
    mimeType: params.asset.mimeType,
  });

  const uploaded = await uploadMediaToStorage({
    bucket: 'challenge-evidence',
    storagePath,
    asset: params.asset,
    userId: params.userId,
    signal: params.signal,
    onProgress: params.onProgress,
  });

  const { data, error } = await supabase.rpc('submit_challenge_session', {
    p_session_id: params.sessionId,
    p_measurement_value: params.measurementValue,
    p_evidence_path: uploaded.storagePath,
    p_evidence_mime: uploaded.mimeType,
    p_evidence_size: uploaded.fileSize,
  });
  if (error) throw new Error(error.message);
  return data as ChallengeSessionRecord;
}

export async function submitLocationCheckinSession(params: {
  sessionId: string;
  measurementValue: number;
  latitude: number;
  longitude: number;
  accuracy: number;
}): Promise<ChallengeSessionRecord> {
  const { data, error } = await supabase.rpc('submit_challenge_session', {
    p_session_id: params.sessionId,
    p_measurement_value: params.measurementValue,
    p_location_lat: params.latitude,
    p_location_lng: params.longitude,
    p_location_accuracy: params.accuracy,
  });
  if (error) throw new Error(error.message);
  return data as ChallengeSessionRecord;
}

export async function submitSelfReportedSession(params: {
  sessionId: string;
  measurementValue: number;
}): Promise<ChallengeSessionRecord> {
  const { data, error } = await supabase.rpc('submit_challenge_session', {
    p_session_id: params.sessionId,
    p_measurement_value: params.measurementValue,
  });
  if (error) throw new Error(error.message);
  return data as ChallengeSessionRecord;
}

export async function reviewSubmittedSession(params: {
  sessionId: string;
  decision: 'approved' | 'rejected' | 'needs_more_evidence';
  reason?: string;
}): Promise<ChallengeSessionRecord> {
  const { data, error } = await supabase.rpc('review_challenge_session', {
    p_session_id: params.sessionId,
    p_decision: params.decision,
    p_reason: params.reason || null,
  });
  if (error) throw new Error(error.message);
  return data as ChallengeSessionRecord;
}

export async function fetchPendingReviewSessions(): Promise<any[]> {
  if (!isSupabaseConfigured) return [];
  const { data, error } = await supabase
    .from('challenge_sessions')
    .select('*, challenge_evidence(*), challenges(title)')
    .eq('status', 'pending_review')
    .order('submitted_at', { ascending: true });
  if (error) throw error;
  return data || [];
}
