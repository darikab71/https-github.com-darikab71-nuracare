export type VerificationState =
  | 'created'
  | 'ready'
  | 'live'
  | 'paused'
  | 'submitted'
  | 'pending_review'
  | 'approved'
  | 'rejected'
  | 'needs_more_evidence'
  | 'failed'
  | 'cancelled';

export type VerificationMethod =
  | 'evidence'
  | 'camera_pose'
  | 'device_health'
  | 'location_checkin'
  | 'self_reported';

export type VerificationActor = 'client' | 'reviewer' | 'backend_system';

export interface VerificationCapability {
  method: VerificationMethod;
  label: string;
  available: boolean;
  eligibleForFinancialReward: boolean;
  unavailableReason?: string;
}

export const VERIFICATION_CAPABILITIES: Record<VerificationMethod, VerificationCapability> = {
  evidence: {
    method: 'evidence',
    label: 'Photo / Video Evidence',
    available: true,
    eligibleForFinancialReward: true,
  },
  location_checkin: {
    method: 'location_checkin',
    label: 'One-Time Location Check-In',
    available: true,
    eligibleForFinancialReward: true,
  },
  self_reported: {
    method: 'self_reported',
    label: 'Self-Reported (Free Challenges)',
    available: true,
    eligibleForFinancialReward: false,
  },
  camera_pose: {
    method: 'camera_pose',
    label: 'Camera Pose Detection',
    available: false,
    eligibleForFinancialReward: true,
    unavailableReason: 'Camera pose model is unavailable in this build. Use Photo/Video Evidence.',
  },
  device_health: {
    method: 'device_health',
    label: 'Device Health Sync',
    available: false,
    eligibleForFinancialReward: true,
    unavailableReason: 'Health Connect / HealthKit sync is not yet connected on this device.',
  },
};

const CLIENT_TRANSITIONS: Record<VerificationState, VerificationState[]> = {
  created: ['ready', 'cancelled'],
  ready: ['live', 'cancelled'],
  live: ['paused', 'submitted', 'cancelled'],
  paused: ['live', 'submitted', 'cancelled'],
  submitted: [],
  pending_review: [],
  approved: [],
  rejected: [],
  needs_more_evidence: ['submitted', 'cancelled'],
  failed: [],
  cancelled: [],
};

const SERVER_TRANSITIONS: Record<VerificationState, VerificationState[]> = {
  created: ['ready', 'failed', 'cancelled'],
  ready: ['live', 'failed', 'cancelled'],
  live: ['paused', 'submitted', 'failed', 'cancelled'],
  paused: ['live', 'submitted', 'failed', 'cancelled'],
  submitted: ['pending_review', 'approved', 'rejected', 'needs_more_evidence', 'failed'],
  pending_review: ['approved', 'rejected', 'needs_more_evidence', 'failed'],
  approved: [],
  rejected: [],
  needs_more_evidence: ['submitted', 'rejected', 'failed', 'cancelled'],
  failed: [],
  cancelled: [],
};

export function canTransitionVerificationState(
  from: VerificationState,
  to: VerificationState,
  actor: VerificationActor
): boolean {
  if (actor === 'client') {
    // Clients can never self-approve or mark a session rejected/failed.
    if (to === 'approved' || to === 'rejected' || to === 'pending_review' || to === 'failed') {
      return false;
    }
    return CLIENT_TRANSITIONS[from]?.includes(to) ?? false;
  }
  return SERVER_TRANSITIONS[from]?.includes(to) ?? false;
}

export interface PrizeSplit {
  grossCents: number;
  platformFeeCents: number; // 10%
  creatorFeeCents: number;  // 2%
  prizePoolCents: number;   // 88%
}

export function calculateChallengePrizeSplit(grossCents: number): PrizeSplit {
  if (!Number.isInteger(grossCents) || grossCents < 0) {
    throw new Error('grossCents must be a non-negative integer.');
  }
  const platformFeeCents = Math.floor(grossCents * 0.10);
  const creatorFeeCents = Math.floor(grossCents * 0.02);
  const prizePoolCents = grossCents - platformFeeCents - creatorFeeCents;
  return {
    grossCents,
    platformFeeCents,
    creatorFeeCents,
    prizePoolCents,
  };
}

export function isMethodAllowedForChallenge(params: {
  method: VerificationMethod;
  allowedMethods: VerificationMethod[];
  hasFinancialReward: boolean;
}): { ok: boolean; reason?: string } {
  const { method, allowedMethods, hasFinancialReward } = params;
  const capability = VERIFICATION_CAPABILITIES[method];

  if (!capability) {
    return { ok: false, reason: 'Unknown verification method.' };
  }
  if (!capability.available) {
    return { ok: false, reason: capability.unavailableReason || 'Verification method is unavailable.' };
  }
  if (!allowedMethods.includes(method)) {
    return { ok: false, reason: `${capability.label} is not enabled for this challenge.` };
  }
  if (hasFinancialReward && !capability.eligibleForFinancialReward) {
    return { ok: false, reason: 'Self-reported verification cannot unlock financial rewards.' };
  }
  return { ok: true };
}
