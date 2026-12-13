/**
 * NuraCare Challenge Engine
 * Single source of truth for all challenge state, business logic, and events.
 * All persistence is via localStorage with idempotent operations.
 * Architecture mirrors a real backend — the UI calls engine methods, never mutates state directly.
 */

// ─── CONSTANTS ───────────────────────────────────────────────────────────────

export const CHALLENGE_STATUS = {
  DRAFT: 'DRAFT',
  PUBLISHED: 'PUBLISHED',
  JOINING: 'JOINING',
  LOCKED: 'LOCKED',
  ACTIVE: 'ACTIVE',
  FINAL_VERIFICATION: 'FINAL_VERIFICATION',
  SETTLEMENT: 'SETTLEMENT',
  COMPLETED: 'COMPLETED',
  ARCHIVED: 'ARCHIVED',
};

export const PARTICIPANT_STATUS = {
  INVITED: 'INVITED',
  JOIN_REQUESTED: 'JOIN_REQUESTED',
  PAYMENT_PENDING: 'PAYMENT_PENDING',
  JOINED: 'JOINED',
  ACTIVE: 'ACTIVE',
  DISQUALIFIED: 'DISQUALIFIED',
  COMPLETED: 'COMPLETED',
  WINNER: 'WINNER',
  LOSER: 'LOSER',
  PAYOUT_PENDING: 'PAYOUT_PENDING',
  PAID_OUT: 'PAID_OUT',
  REFUNDED: 'REFUNDED',
};

export const VERIFICATION_TYPE = {
  DEVICE: 'device',
  CAMERA: 'camera',
  LOCATION: 'location',
  MUTUAL: 'mutual',
  INTEGRATION: 'integration',
  EVIDENCE: 'evidence',
  SELF_REPORTED: 'self_reported',
};

export const VERIFICATION_STRENGTH = {
  STRONG: 'strong',   // device, camera, location verified
  MEDIUM: 'medium',  // evidence submitted and reviewed
  WEAK: 'weak',      // self-reported only
};

export const SESSION_STATUS = {
  READY: 'READY',
  CALIBRATING: 'CALIBRATING',
  LIVE: 'LIVE',
  PAUSED: 'PAUSED',
  COMPLETED: 'COMPLETED',
  VERIFIED: 'VERIFIED',
  NEEDS_REVIEW: 'NEEDS_REVIEW',
  FAILED: 'FAILED',
};

export const TX_STATUS = {
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  REFUNDED: 'REFUNDED',
  REVERSED: 'REVERSED',
  DISPUTED: 'DISPUTED',
};

export const TX_TYPE = {
  DEPOSIT: 'deposit',
  WITHDRAWAL: 'withdrawal',
  ENTRY_FEE: 'entry_fee',
  STAKE_COMMIT: 'stake_commit',
  PRIZE_PAYOUT: 'prize_payout',
  CREATOR_REWARD: 'creator_reward',
  REFUND: 'refund',
  XP_REWARD: 'xp_reward',
  POINTS_REWARD: 'points_reward',
};

export const CHALLENGE_MODES = {
  SOLO: 'SOLO',
  HEAD_TO_HEAD: 'HEAD_TO_HEAD',
  FRIENDS: 'FRIENDS',
  GROUP: 'GROUP',
  TEAM_BATTLE: 'TEAM_BATTLE',
  RACE: 'RACE',
  SURVIVAL: 'SURVIVAL',
  COOP: 'CO_OP',
  LADDER: 'LADDER',
  STREAK_BATTLE: 'STREAK_BATTLE',
};

export const CHALLENGE_CATEGORIES = {
  PHYSICAL: 'physical',
  SLEEP: 'sleep',
  DIGITAL_WELLBEING: 'digital_wellbeing',
  HYDRATION: 'hydration',
  HABITS: 'habits',
  SOCIAL: 'social',
  NURA_360: 'nura_360',
};

export const PLATFORM_FEE_RATE = 0.10; // 10%
export const CREATOR_REWARD_RATE = 0.02; // 2%
export const MIN_PRIZE_POOL_RATE = 1 - PLATFORM_FEE_RATE - CREATOR_REWARD_RATE; // 88%

// ─── UNIQUE ID GENERATION ────────────────────────────────────────────────────

export function generateId(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

// ─── STORAGE LAYER ───────────────────────────────────────────────────────────

const STORAGE_KEYS = {
  CHALLENGES: 'nc_challenges',
  PARTICIPANTS: 'nc_participants',
  SESSIONS: 'nc_sessions',
  PROGRESS: 'nc_progress',
  EVENTS: 'nc_events',
  WALLET: 'nc_wallet',
  TRANSACTIONS: 'nc_transactions',
  INVITES: 'nc_invites',
  DISPUTES: 'nc_disputes',
  AUDIT_LOG: 'nc_audit_log',
  PROCESSED_IDEMPOTENCY: 'nc_idempotency',
};

function store(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (e) {
    console.error('[ChallengeEngine] Storage write failed:', key, e);
  }
}

function load(key, defaultVal = null) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : defaultVal;
  } catch (e) {
    return defaultVal;
  }
}

// ─── IDEMPOTENCY ─────────────────────────────────────────────────────────────

function isAlreadyProcessed(idempotencyKey) {
  const processed = load(STORAGE_KEYS.PROCESSED_IDEMPOTENCY, {});
  return !!processed[idempotencyKey];
}

function markProcessed(idempotencyKey, result) {
  const processed = load(STORAGE_KEYS.PROCESSED_IDEMPOTENCY, {});
  processed[idempotencyKey] = { result, processedAt: new Date().toISOString() };
  store(STORAGE_KEYS.PROCESSED_IDEMPOTENCY, processed);
}

// ─── AUDIT LOG ───────────────────────────────────────────────────────────────

export function auditLog(action, details) {
  const log = load(STORAGE_KEYS.AUDIT_LOG, []);
  log.push({
    id: generateId('audit'),
    action,
    details,
    timestamp: new Date().toISOString(),
  });
  // Keep last 500 audit events
  if (log.length > 500) log.splice(0, log.length - 500);
  store(STORAGE_KEYS.AUDIT_LOG, log);
}

// ─── WALLET ENGINE ───────────────────────────────────────────────────────────

export function getWallet(userId) {
  const wallets = load(STORAGE_KEYS.WALLET, {});
  if (!wallets[userId]) {
    wallets[userId] = {
      userId,
      withdrawableBalance: 0,
      challengeWinnings: 0,
      creatorRewards: 0,
      pendingRewards: 0,
      committedStakes: 0,
      nuraPoints: 0,
      xp: 0,
      currency: 'ETB',
      createdAt: new Date().toISOString(),
    };
    store(STORAGE_KEYS.WALLET, wallets);
  }
  return wallets[userId];
}

export function getTransactions(userId) {
  const txns = load(STORAGE_KEYS.TRANSACTIONS, {});
  return (txns[userId] || []).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
}

/**
 * Core ledger operation — all money movements go through here.
 * Never trust client-side balance changes; this is the authoritative record.
 */
export function createTransaction(userId, { idempotencyKey, type, amount, description, status = TX_STATUS.COMPLETED, metadata = {} }) {
  if (isAlreadyProcessed(idempotencyKey)) {
    console.warn('[ChallengeEngine] Duplicate transaction blocked:', idempotencyKey);
    return { success: false, error: 'DUPLICATE_TRANSACTION' };
  }

  const txns = load(STORAGE_KEYS.TRANSACTIONS, {});
  if (!txns[userId]) txns[userId] = [];

  const tx = {
    id: generateId('tx'),
    idempotencyKey,
    userId,
    type,
    amount,
    description,
    status,
    metadata,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  txns[userId].unshift(tx);
  store(STORAGE_KEYS.TRANSACTIONS, txns);

  // Update wallet balances based on transaction type
  if (status === TX_STATUS.COMPLETED) {
    applyTransactionToWallet(userId, tx);
  }

  markProcessed(idempotencyKey, { txId: tx.id });
  auditLog('TRANSACTION_CREATED', { userId, txId: tx.id, type, amount });

  return { success: true, transaction: tx };
}

function applyTransactionToWallet(userId, tx) {
  const wallets = load(STORAGE_KEYS.WALLET, {});
  const wallet = wallets[userId] || getWallet(userId);

  switch (tx.type) {
    case TX_TYPE.DEPOSIT:
      wallet.withdrawableBalance += tx.amount;
      break;
    case TX_TYPE.WITHDRAWAL:
      wallet.withdrawableBalance -= tx.amount;
      break;
    case TX_TYPE.ENTRY_FEE:
    case TX_TYPE.STAKE_COMMIT:
      wallet.withdrawableBalance -= tx.amount;
      wallet.committedStakes += tx.amount;
      break;
    case TX_TYPE.PRIZE_PAYOUT:
      wallet.committedStakes -= (tx.metadata.originalStake || 0);
      wallet.challengeWinnings += tx.amount;
      wallet.withdrawableBalance += tx.amount;
      break;
    case TX_TYPE.CREATOR_REWARD:
      wallet.creatorRewards += tx.amount;
      wallet.withdrawableBalance += tx.amount;
      break;
    case TX_TYPE.REFUND:
      wallet.committedStakes -= tx.amount;
      wallet.withdrawableBalance += tx.amount;
      break;
    case TX_TYPE.XP_REWARD:
      wallet.xp += tx.amount;
      break;
    case TX_TYPE.POINTS_REWARD:
      wallet.nuraPoints += tx.amount;
      break;
  }

  wallet.updatedAt = new Date().toISOString();
  wallets[userId] = wallet;
  store(STORAGE_KEYS.WALLET, wallets);
}

export function deposit(userId, amount, method, idempotencyKey) {
  if (amount <= 0) return { success: false, error: 'INVALID_AMOUNT' };
  return createTransaction(userId, {
    idempotencyKey: idempotencyKey || generateId('dep'),
    type: TX_TYPE.DEPOSIT,
    amount,
    description: `Deposit via ${method}`,
    status: TX_STATUS.COMPLETED,
    metadata: { method },
  });
}

export function withdraw(userId, amount, method, account, idempotencyKey) {
  const wallet = getWallet(userId);
  if (amount <= 0) return { success: false, error: 'INVALID_AMOUNT' };
  if (amount > wallet.withdrawableBalance) return { success: false, error: 'INSUFFICIENT_FUNDS' };

  return createTransaction(userId, {
    idempotencyKey: idempotencyKey || generateId('wd'),
    type: TX_TYPE.WITHDRAWAL,
    amount,
    description: `Withdrawal to ${method}`,
    status: TX_STATUS.COMPLETED,
    metadata: { method, account },
  });
}

// ─── CHALLENGE ENGINE ─────────────────────────────────────────────────────────

export function getChallenges() {
  return load(STORAGE_KEYS.CHALLENGES, []);
}

export function getChallenge(challengeId) {
  const challenges = getChallenges();
  return challenges.find(c => c.id === challengeId) || null;
}

export function saveChallenge(challenge) {
  const challenges = getChallenges();
  const idx = challenges.findIndex(c => c.id === challenge.id);
  if (idx >= 0) {
    challenges[idx] = { ...challenge, updatedAt: new Date().toISOString() };
  } else {
    challenges.unshift({ ...challenge, updatedAt: new Date().toISOString() });
  }
  store(STORAGE_KEYS.CHALLENGES, challenges);
  return challenge;
}

/**
 * Validate challenge objectives for verifiability.
 * Returns { valid, warnings, objectives } — never auto-creates unverifiable challenges.
 */
export function validateObjectives(objectives) {
  const results = [];
  const warnings = [];

  for (const obj of objectives) {
    if (!obj.measurement_method || obj.measurement_method === 'unmeasurable') {
      warnings.push(`"${obj.label}" cannot be objectively measured. Nura suggests a measurable alternative.`);
      results.push({ ...obj, verifiable: false });
    } else {
      results.push({ ...obj, verifiable: true });
    }
  }

  return {
    valid: results.every(r => r.verifiable),
    warnings,
    objectives: results,
  };
}

/**
 * Create a challenge. Enforces:
 * - All objectives must be verifiable
 * - Financial rules set before creation (immutable after LOCKED)
 * - Creator is participant #1
 */
export function createChallenge(creatorId, definition, idempotencyKey) {
  const ikey = idempotencyKey || generateId('create');
  if (isAlreadyProcessed(ikey)) {
    return { success: false, error: 'DUPLICATE_REQUEST' };
  }

  const validation = validateObjectives(definition.objectives || []);
  if (!validation.valid) {
    return { success: false, error: 'UNVERIFIABLE_OBJECTIVES', warnings: validation.warnings };
  }

  const now = new Date().toISOString();
  const challenge = {
    id: generateId('ch'),
    creatorId,
    title: definition.title,
    description: definition.description || '',
    category: definition.category || CHALLENGE_CATEGORIES.PHYSICAL,
    mode: definition.mode || CHALLENGE_MODES.SOLO,
    difficulty: definition.difficulty || 'Moderate',
    status: CHALLENGE_STATUS.PUBLISHED,
    objectives: validation.objectives,
    rules: definition.rules || {},
    schedule: {
      startDate: definition.startDate || now,
      endDate: definition.endDate,
      durationDays: definition.durationDays || 7,
      dailyWindowStart: definition.dailyWindowStart || null,
      dailyWindowEnd: definition.dailyWindowEnd || null,
    },
    participants: {
      maxCount: definition.maxParticipants || null,
      currentCount: 0,
      isPublic: definition.isPublic !== false,
    },
    financial: {
      isMonetary: definition.isMonetary || false,
      currency: definition.currency || 'ETB',
      entryFee: definition.entryFee || 0,
      platformFeeRate: PLATFORM_FEE_RATE,
      creatorRewardRate: definition.creatorRewardEnabled ? CREATOR_REWARD_RATE : 0,
      prizePoolRate: definition.isMonetary ? MIN_PRIZE_POOL_RATE : 0,
      grossPool: 0,
      platformAllocation: 0,
      creatorRewardPool: 0,
      prizePool: 0,
      locked: false,
    },
    verification: {
      primaryMethod: definition.verification?.primaryMethod || VERIFICATION_TYPE.SELF_REPORTED,
      strength: definition.verification?.strength || VERIFICATION_STRENGTH.WEAK,
      requiresCamera: definition.verification?.requiresCamera || false,
      requiresLocation: definition.verification?.requiresLocation || false,
      requiresDevice: definition.verification?.requiresDevice || false,
    },
    rewards: {
      xpOnComplete: definition.rewards?.xpOnComplete || 100,
      pointsOnComplete: definition.rewards?.pointsOnComplete || 50,
      badgeId: definition.rewards?.badgeId || null,
    },
    inviteCode: generateInviteCode(),
    imageUrl: definition.imageUrl || getDefaultImage(definition.category),
    coverColor: definition.coverColor || '#16a34a',
    createdAt: now,
    updatedAt: now,
  };

  saveChallenge(challenge);
  markProcessed(ikey, { challengeId: challenge.id });
  auditLog('CHALLENGE_CREATED', { challengeId: challenge.id, creatorId, title: challenge.title });

  // Auto-join creator
  joinChallenge(challenge.id, creatorId, { skipPayment: true });

  return { success: true, challenge };
}

function generateInviteCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'NURA-';
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function getDefaultImage(category) {
  const images = {
    physical: 'https://images.unsplash.com/photo-1517838277536-f5f99be501cd?w=800&auto=format&fit=crop&q=80',
    sleep: 'https://images.unsplash.com/photo-1631739085561-e4bfe1bf1e2b?w=800&auto=format&fit=crop&q=80',
    digital_wellbeing: 'https://images.unsplash.com/photo-1512941937669-90a1b58e7e9c?w=800&auto=format&fit=crop&q=80',
    hydration: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=800&auto=format&fit=crop&q=80',
    habits: 'https://images.unsplash.com/photo-1506126613408-eca07ce68773?w=800&auto=format&fit=crop&q=80',
    social: 'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?w=800&auto=format&fit=crop&q=80',
    nura_360: 'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?w=800&auto=format&fit=crop&q=80',
  };
  return images[category] || images.physical;
}

/**
 * Join a challenge. Handles:
 * - Payment collection for monetary challenges
 * - Participant count updates
 * - Pool calculations
 * - Status guards (cannot join LOCKED/COMPLETED challenges)
 */
export function joinChallenge(challengeId, userId, options = {}) {
  const ikey = options.idempotencyKey || `join_${challengeId}_${userId}`;
  if (isAlreadyProcessed(ikey)) {
    return { success: false, error: 'ALREADY_JOINED' };
  }

  const challenge = getChallenge(challengeId);
  if (!challenge) return { success: false, error: 'CHALLENGE_NOT_FOUND' };
  if ([CHALLENGE_STATUS.LOCKED, CHALLENGE_STATUS.ACTIVE, CHALLENGE_STATUS.COMPLETED, CHALLENGE_STATUS.ARCHIVED].includes(challenge.status) && !options.skipPayment) {
    return { success: false, error: 'CHALLENGE_NO_LONGER_ACCEPTING' };
  }

  // Check if already a participant
  const participants = getParticipants(challengeId);
  if (participants.find(p => p.userId === userId)) {
    return { success: false, error: 'ALREADY_PARTICIPANT' };
  }

  // Handle payment for monetary challenges
  if (challenge.financial.isMonetary && !options.skipPayment) {
    const wallet = getWallet(userId);
    if (wallet.withdrawableBalance < challenge.financial.entryFee) {
      return { success: false, error: 'INSUFFICIENT_FUNDS', required: challenge.financial.entryFee };
    }

    const txResult = createTransaction(userId, {
      idempotencyKey: `entry_${challengeId}_${userId}`,
      type: TX_TYPE.ENTRY_FEE,
      amount: challenge.financial.entryFee,
      description: `Entry fee for: ${challenge.title}`,
      status: TX_STATUS.COMPLETED,
      metadata: { challengeId },
    });

    if (!txResult.success) return { success: false, error: 'PAYMENT_FAILED' };
  }

  // Create participant record
  const participant = {
    id: generateId('part'),
    challengeId,
    userId,
    status: PARTICIPANT_STATUS.JOINED,
    joinedAt: new Date().toISOString(),
    currentDay: 0,
    streak: 0,
    longestStreak: 0,
    totalScore: 0,
    completionRate: 0,
    rank: null,
    verifiedDays: [],
    missedDays: [],
    inviteSource: options.inviteSource || null,
    invitedBy: options.invitedBy || null,
  };

  saveParticipant(participant);

  // Update challenge pool calculations
  const updatedChallenge = { ...challenge };
  updatedChallenge.participants.currentCount = participants.length + 1;

  if (challenge.financial.isMonetary) {
    updatedChallenge.financial.grossPool += challenge.financial.entryFee;
    updatedChallenge.financial.platformAllocation = updatedChallenge.financial.grossPool * PLATFORM_FEE_RATE;
    updatedChallenge.financial.creatorRewardPool = updatedChallenge.financial.grossPool * challenge.financial.creatorRewardRate;
    updatedChallenge.financial.prizePool = updatedChallenge.financial.grossPool * MIN_PRIZE_POOL_RATE;
  }

  saveChallenge(updatedChallenge);
  markProcessed(ikey, { participantId: participant.id });

  emitEvent(challengeId, 'PARTICIPANT_JOINED', {
    userId,
    participantCount: updatedChallenge.participants.currentCount,
    grossPool: updatedChallenge.financial.grossPool,
  });

  auditLog('PARTICIPANT_JOINED', { challengeId, userId });

  // Award XP for joining
  createTransaction(userId, {
    idempotencyKey: `join_xp_${challengeId}_${userId}`,
    type: TX_TYPE.XP_REWARD,
    amount: 10,
    description: 'XP for joining a challenge',
    status: TX_STATUS.COMPLETED,
    metadata: { challengeId },
  });

  return { success: true, participant };
}

export function leaveChallenge(challengeId, userId) {
  const challenge = getChallenge(challengeId);
  if (!challenge) return { success: false, error: 'CHALLENGE_NOT_FOUND' };

  // Cannot leave once active (for financial challenges)
  if (challenge.status === CHALLENGE_STATUS.ACTIVE && challenge.financial.isMonetary) {
    return { success: false, error: 'CANNOT_LEAVE_ACTIVE_MONETARY_CHALLENGE' };
  }

  const participants = getParticipants(challengeId);
  const participant = participants.find(p => p.userId === userId);
  if (!participant) return { success: false, error: 'NOT_A_PARTICIPANT' };

  // Update participant status
  updateParticipantStatus(challengeId, userId, PARTICIPANT_STATUS.REFUNDED);

  // Refund if not yet active
  if (challenge.financial.isMonetary && challenge.status !== CHALLENGE_STATUS.ACTIVE) {
    createTransaction(userId, {
      idempotencyKey: `leave_refund_${challengeId}_${userId}`,
      type: TX_TYPE.REFUND,
      amount: challenge.financial.entryFee,
      description: `Refund for leaving: ${challenge.title}`,
      status: TX_STATUS.COMPLETED,
      metadata: { challengeId },
    });

    // Update pool
    const updatedChallenge = { ...challenge };
    updatedChallenge.participants.currentCount = Math.max(0, updatedChallenge.participants.currentCount - 1);
    updatedChallenge.financial.grossPool -= challenge.financial.entryFee;
    updatedChallenge.financial.prizePool = updatedChallenge.financial.grossPool * MIN_PRIZE_POOL_RATE;
    saveChallenge(updatedChallenge);
  }

  auditLog('PARTICIPANT_LEFT', { challengeId, userId });
  return { success: true };
}

// ─── PARTICIPANTS ─────────────────────────────────────────────────────────────

export function getParticipants(challengeId) {
  const all = load(STORAGE_KEYS.PARTICIPANTS, {});
  return (all[challengeId] || []);
}

export function getParticipant(challengeId, userId) {
  return getParticipants(challengeId).find(p => p.userId === userId) || null;
}

export function saveParticipant(participant) {
  const all = load(STORAGE_KEYS.PARTICIPANTS, {});
  if (!all[participant.challengeId]) all[participant.challengeId] = [];
  const idx = all[participant.challengeId].findIndex(p => p.userId === participant.userId);
  if (idx >= 0) {
    all[participant.challengeId][idx] = participant;
  } else {
    all[participant.challengeId].push(participant);
  }
  store(STORAGE_KEYS.PARTICIPANTS, all);
}

export function updateParticipantStatus(challengeId, userId, status) {
  const participant = getParticipant(challengeId, userId);
  if (!participant) return;
  saveParticipant({ ...participant, status, updatedAt: new Date().toISOString() });
}

/**
 * Record daily progress for a participant.
 * Server-side validation: checks timestamps, duplicate submissions, and verification status.
 */
export function recordDayProgress(challengeId, userId, dayNumber, verificationResult) {
  const ikey = `progress_${challengeId}_${userId}_day${dayNumber}`;
  if (isAlreadyProcessed(ikey)) {
    return { success: false, error: 'DAY_ALREADY_RECORDED' };
  }

  const challenge = getChallenge(challengeId);
  if (!challenge) return { success: false, error: 'CHALLENGE_NOT_FOUND' };
  if (challenge.status !== CHALLENGE_STATUS.ACTIVE) return { success: false, error: 'CHALLENGE_NOT_ACTIVE' };

  const participant = getParticipant(challengeId, userId);
  if (!participant) return { success: false, error: 'NOT_A_PARTICIPANT' };

  // Anti-cheat: validate verification result
  const antiCheatResult = runAntiCheatChecks(verificationResult, participant);
  if (!antiCheatResult.passed) {
    auditLog('ANTI_CHEAT_FLAG', { challengeId, userId, dayNumber, reason: antiCheatResult.reason });
    return { success: false, error: 'VERIFICATION_SUSPICIOUS', details: antiCheatResult.reason };
  }

  const progress = {
    id: generateId('prog'),
    challengeId,
    userId,
    dayNumber,
    verificationStatus: verificationResult.verified ? 'VERIFIED' : 'NEEDS_REVIEW',
    verificationMethod: verificationResult.method,
    verificationStrength: verificationResult.strength,
    objectives: verificationResult.objectives || [],
    score: calculateDayScore(verificationResult, challenge),
    evidence: verificationResult.evidence || null,
    recordedAt: new Date().toISOString(),
  };

  saveProgress(progress);
  markProcessed(ikey, { progressId: progress.id });

  // Update participant state
  const updatedParticipant = { ...participant };
  if (verificationResult.verified) {
    updatedParticipant.verifiedDays = [...(participant.verifiedDays || []), dayNumber];
    updatedParticipant.streak = calculateStreak(updatedParticipant.verifiedDays, dayNumber);
    updatedParticipant.longestStreak = Math.max(updatedParticipant.longestStreak || 0, updatedParticipant.streak);
    updatedParticipant.totalScore = (updatedParticipant.totalScore || 0) + progress.score;
    const expected = Math.min(dayNumber, challenge.schedule.durationDays);
    updatedParticipant.completionRate = Math.round((updatedParticipant.verifiedDays.length / expected) * 100);
  } else {
    updatedParticipant.missedDays = [...(participant.missedDays || []), dayNumber];
    updatedParticipant.streak = 0;
  }

  saveParticipant(updatedParticipant);

  // Award XP
  if (verificationResult.verified) {
    createTransaction(userId, {
      idempotencyKey: `xp_progress_${challengeId}_${userId}_day${dayNumber}`,
      type: TX_TYPE.XP_REWARD,
      amount: 25,
      description: `Day ${dayNumber} completion XP`,
      status: TX_STATUS.COMPLETED,
      metadata: { challengeId, dayNumber },
    });
  }

  emitEvent(challengeId, 'PROGRESS_RECORDED', {
    userId,
    dayNumber,
    verified: verificationResult.verified,
    score: progress.score,
    streak: updatedParticipant.streak,
  });

  auditLog('PROGRESS_RECORDED', { challengeId, userId, dayNumber, verified: verificationResult.verified });

  return { success: true, progress, participant: updatedParticipant };
}

function calculateDayScore(verificationResult, challenge) {
  if (!verificationResult.verified) return 0;
  let score = 100;

  // Bonus for stronger verification
  if (verificationResult.strength === VERIFICATION_STRENGTH.STRONG) score += 20;
  else if (verificationResult.strength === VERIFICATION_STRENGTH.MEDIUM) score += 5;

  // Objective completion bonus
  const objectives = verificationResult.objectives || [];
  const completedCount = objectives.filter(o => o.completed).length;
  if (objectives.length > 0) {
    score = Math.round(score * (completedCount / objectives.length));
  }

  return score;
}

function calculateStreak(verifiedDays, currentDay) {
  let streak = 0;
  for (let d = currentDay; d >= 1; d--) {
    if (verifiedDays.includes(d)) streak++;
    else break;
  }
  return streak;
}

function runAntiCheatChecks(verificationResult, participant) {
  // Check for impossibly fast completion times
  if (verificationResult.durationMs && verificationResult.durationMs < 1000) {
    return { passed: false, reason: 'IMPOSSIBLY_FAST_COMPLETION' };
  }

  // Check for timestamp manipulation
  const now = Date.now();
  if (verificationResult.timestamp && Math.abs(now - verificationResult.timestamp) > 24 * 60 * 60 * 1000) {
    return { passed: false, reason: 'TIMESTAMP_OUT_OF_RANGE' };
  }

  // Self-reported challenges for monetary challenges get flagged for review
  if (verificationResult.method === VERIFICATION_TYPE.SELF_REPORTED && participant.challenge?.financial?.isMonetary) {
    return { passed: true, strength: VERIFICATION_STRENGTH.WEAK, needsReview: true };
  }

  return { passed: true };
}

// ─── PROGRESS ─────────────────────────────────────────────────────────────────

export function getProgress(challengeId, userId) {
  const all = load(STORAGE_KEYS.PROGRESS, {});
  const key = `${challengeId}_${userId}`;
  return (all[key] || []).sort((a, b) => a.dayNumber - b.dayNumber);
}

function saveProgress(progress) {
  const all = load(STORAGE_KEYS.PROGRESS, {});
  const key = `${progress.challengeId}_${progress.userId}`;
  if (!all[key]) all[key] = [];
  all[key].push(progress);
  store(STORAGE_KEYS.PROGRESS, all);
}

// ─── LEADERBOARD ─────────────────────────────────────────────────────────────

export function getLeaderboard(challengeId) {
  const participants = getParticipants(challengeId);
  const challenge = getChallenge(challengeId);

  const ranked = participants
    .filter(p => [PARTICIPANT_STATUS.JOINED, PARTICIPANT_STATUS.ACTIVE, PARTICIPANT_STATUS.COMPLETED, PARTICIPANT_STATUS.WINNER].includes(p.status))
    .map(p => ({
      userId: p.userId,
      score: p.totalScore || 0,
      completionRate: p.completionRate || 0,
      streak: p.streak || 0,
      longestStreak: p.longestStreak || 0,
      verifiedDays: p.verifiedDays?.length || 0,
      status: p.status,
      joinedAt: p.joinedAt,
    }))
    .sort((a, b) => {
      if (b.completionRate !== a.completionRate) return b.completionRate - a.completionRate;
      if (b.score !== a.score) return b.score - a.score;
      return b.streak - a.streak;
    });

  return ranked.map((p, i) => ({ ...p, rank: i + 1 }));
}

// ─── SESSIONS ─────────────────────────────────────────────────────────────────

export function createSession(challengeId, userId, objectiveId) {
  const session = {
    id: generateId('sess'),
    challengeId,
    userId,
    objectiveId,
    status: SESSION_STATUS.READY,
    startedAt: null,
    completedAt: null,
    verificationStatus: null,
    measurementResult: null,
    events: [],
    createdAt: new Date().toISOString(),
  };

  const sessions = load(STORAGE_KEYS.SESSIONS, {});
  const key = `${challengeId}_${userId}`;
  if (!sessions[key]) sessions[key] = [];
  sessions[key].unshift(session);
  store(STORAGE_KEYS.SESSIONS, sessions);

  return session;
}

export function updateSession(challengeId, userId, sessionId, updates) {
  const sessions = load(STORAGE_KEYS.SESSIONS, {});
  const key = `${challengeId}_${userId}`;
  if (!sessions[key]) return null;
  const idx = sessions[key].findIndex(s => s.id === sessionId);
  if (idx < 0) return null;
  sessions[key][idx] = { ...sessions[key][idx], ...updates, updatedAt: new Date().toISOString() };
  store(STORAGE_KEYS.SESSIONS, sessions);
  return sessions[key][idx];
}

export function getActiveSessions(challengeId, userId) {
  const sessions = load(STORAGE_KEYS.SESSIONS, {});
  const key = `${challengeId}_${userId}`;
  return (sessions[key] || []).filter(s =>
    [SESSION_STATUS.READY, SESSION_STATUS.CALIBRATING, SESSION_STATUS.LIVE, SESSION_STATUS.PAUSED].includes(s.status)
  );
}

// ─── EVENT BUS ───────────────────────────────────────────────────────────────
// Granular per-challenge event channels. Subscribers receive events via callbacks.
// Architecture mirrors a real-time pub/sub system (would be Supabase Realtime or WebSocket in production).

const eventSubscribers = new Map(); // challengeId → Set of callbacks

export function subscribeToChallenge(challengeId, callback) {
  if (!eventSubscribers.has(challengeId)) {
    eventSubscribers.set(challengeId, new Set());
  }
  eventSubscribers.get(challengeId).add(callback);

  // Return unsubscribe function
  return () => {
    const subs = eventSubscribers.get(challengeId);
    if (subs) subs.delete(callback);
  };
}

export function emitEvent(challengeId, eventType, payload) {
  const event = {
    id: generateId('evt'),
    challengeId,
    type: eventType,
    payload,
    timestamp: new Date().toISOString(),
  };

  // Persist event
  const events = load(STORAGE_KEYS.EVENTS, {});
  if (!events[challengeId]) events[challengeId] = [];
  events[challengeId].unshift(event);
  if (events[challengeId].length > 200) events[challengeId].splice(200);
  store(STORAGE_KEYS.EVENTS, events);

  // Broadcast to subscribers
  const subs = eventSubscribers.get(challengeId);
  if (subs) {
    subs.forEach(cb => {
      try { cb(event); } catch (e) { console.error('[EventBus] Subscriber error:', e); }
    });
  }

  return event;
}

export function getChallengeEvents(challengeId, limit = 50) {
  const events = load(STORAGE_KEYS.EVENTS, {});
  return (events[challengeId] || []).slice(0, limit);
}

// ─── INVITES ─────────────────────────────────────────────────────────────────

export function createInvite(challengeId, creatorId, inviteeInfo) {
  const invites = load(STORAGE_KEYS.INVITES, {});
  if (!invites[challengeId]) invites[challengeId] = [];

  const invite = {
    id: generateId('inv'),
    challengeId,
    creatorId,
    inviteeInfo,
    status: 'PENDING',
    createdAt: new Date().toISOString(),
  };

  invites[challengeId].push(invite);
  store(STORAGE_KEYS.INVITES, invites);
  auditLog('INVITE_CREATED', { challengeId, creatorId });

  return invite;
}

export function getInvites(challengeId) {
  const invites = load(STORAGE_KEYS.INVITES, {});
  return invites[challengeId] || [];
}

// ─── DISPUTE SYSTEM ───────────────────────────────────────────────────────────

export function createDispute(challengeId, userId, reason, details) {
  const disputes = load(STORAGE_KEYS.DISPUTES, []);
  const dispute = {
    id: generateId('disp'),
    challengeId,
    userId,
    reason,
    details,
    status: 'OPEN',
    createdAt: new Date().toISOString(),
  };
  disputes.push(dispute);
  store(STORAGE_KEYS.DISPUTES, disputes);
  auditLog('DISPUTE_CREATED', { challengeId, userId, reason });
  return dispute;
}

// ─── SETTLEMENT ───────────────────────────────────────────────────────────────

/**
 * Run challenge settlement. Called after FINAL_VERIFICATION.
 * Determines winners, calculates payouts, distributes rewards.
 * Results are immutable after settlement.
 */
export function settleChallenge(challengeId, idempotencyKey) {
  const ikey = idempotencyKey || `settle_${challengeId}`;
  if (isAlreadyProcessed(ikey)) {
    return { success: false, error: 'ALREADY_SETTLED' };
  }

  const challenge = getChallenge(challengeId);
  if (!challenge) return { success: false, error: 'NOT_FOUND' };
  if (challenge.status !== CHALLENGE_STATUS.FINAL_VERIFICATION) {
    return { success: false, error: 'NOT_READY_FOR_SETTLEMENT' };
  }

  const participants = getParticipants(challengeId);
  const leaderboard = getLeaderboard(challengeId);

  // Determine winners (completed challenge with ≥80% completion rate)
  const winners = leaderboard.filter(p => p.completionRate >= 80);
  const losers = leaderboard.filter(p => p.completionRate < 80);

  // Update challenge status
  const settled = { ...challenge, status: CHALLENGE_STATUS.COMPLETED };
  saveChallenge(settled);

  // Distribute prizes (monetary challenges only)
  if (challenge.financial.isMonetary && winners.length > 0) {
    const prizePool = challenge.financial.prizePool;
    const sharePerWinner = prizePool / winners.length;

    for (const winner of winners) {
      createTransaction(winner.userId, {
        idempotencyKey: `payout_${challengeId}_${winner.userId}`,
        type: TX_TYPE.PRIZE_PAYOUT,
        amount: Math.floor(sharePerWinner * 100) / 100, // Round down to 2dp
        description: `Prize: ${challenge.title}`,
        status: TX_STATUS.COMPLETED,
        metadata: { challengeId, rank: winner.rank, originalStake: challenge.financial.entryFee },
      });
      updateParticipantStatus(challengeId, winner.userId, PARTICIPANT_STATUS.WINNER);
    }

    for (const loser of losers) {
      updateParticipantStatus(challengeId, loser.userId, PARTICIPANT_STATUS.LOSER);
    }

    // Creator reward
    if (challenge.financial.creatorRewardPool > 0) {
      createTransaction(challenge.creatorId, {
        idempotencyKey: `creator_reward_${challengeId}`,
        type: TX_TYPE.CREATOR_REWARD,
        amount: challenge.financial.creatorRewardPool,
        description: `Creator reward: ${challenge.title}`,
        status: TX_STATUS.COMPLETED,
        metadata: { challengeId, participantCount: participants.length },
      });
    }
  }

  // Award XP and points to all completers
  for (const winner of winners) {
    createTransaction(winner.userId, {
      idempotencyKey: `complete_xp_${challengeId}_${winner.userId}`,
      type: TX_TYPE.XP_REWARD,
      amount: challenge.rewards.xpOnComplete,
      description: `Completion XP: ${challenge.title}`,
      status: TX_STATUS.COMPLETED,
      metadata: { challengeId },
    });
    createTransaction(winner.userId, {
      idempotencyKey: `complete_pts_${challengeId}_${winner.userId}`,
      type: TX_TYPE.POINTS_REWARD,
      amount: challenge.rewards.pointsOnComplete,
      description: `Completion points: ${challenge.title}`,
      status: TX_STATUS.COMPLETED,
      metadata: { challengeId },
    });
  }

  markProcessed(ikey, { winnersCount: winners.length });
  emitEvent(challengeId, 'CHALLENGE_SETTLED', { winnersCount: winners.length, prizePool: challenge.financial.prizePool });
  auditLog('CHALLENGE_SETTLED', { challengeId, winnersCount: winners.length });

  return { success: true, winners: winners.length, settled: true };
}

// ─── NURA NLU LAYER ───────────────────────────────────────────────────────────
/**
 * Parse natural language challenge requests.
 * Returns a structured ChallengeDefinition or an UnverifiableWarning.
 */
export function parseNatualLanguageChallenge(text) {
  const lower = text.toLowerCase();

  // Unmeasurable detection
  const unmeasurable = ['happier', 'happiness', 'feel better', 'be nicer', 'be kinder', 'become rich', 'love more'];
  for (const term of unmeasurable) {
    if (lower.includes(term)) {
      return {
        type: 'UNMEASURABLE',
        term,
        suggestion: getMeasurableAlternative(term),
      };
    }
  }

  // Dangerous activity detection
  const dangerous = ['no sleep', 'sleep deprivation', 'fast for a week', 'starve', 'self harm', 'extremely fast'];
  for (const term of dangerous) {
    if (lower.includes(term)) {
      return {
        type: 'DANGEROUS',
        term,
        suggestion: 'I can create a safe wellness challenge instead. Would you like a healthy sleep or nutrition goal?',
      };
    }
  }

  // Parse duration
  let durationDays = 7;
  const dayMatch = lower.match(/(\d+)[\s-]*(day|week|month)/i);
  if (dayMatch) {
    const num = parseInt(dayMatch[1]);
    const unit = dayMatch[2].toLowerCase();
    durationDays = unit === 'week' ? num * 7 : unit === 'month' ? num * 30 : num;
  }

  // Parse participants
  let mode = CHALLENGE_MODES.SOLO;
  let isPublic = false;
  const participantNames = [];

  if (lower.includes('me and') || lower.includes('my friend') || lower.includes('with ')) {
    mode = CHALLENGE_MODES.FRIENDS;
    const nameMatch = lower.match(/(?:me and|with)\s+([a-z]+)/i);
    if (nameMatch) participantNames.push(nameMatch[1]);
  }
  if (lower.includes('group') || lower.includes('everyone') || lower.includes('public')) {
    mode = CHALLENGE_MODES.GROUP;
    isPublic = true;
  }
  if (lower.includes('vs') || lower.includes('head to head') || lower.includes('1v1')) {
    mode = CHALLENGE_MODES.HEAD_TO_HEAD;
  }

  // Parse monetary
  let isMonetary = false;
  let entryFee = 0;
  const moneyMatch = lower.match(/(\d+)\s*etb/i);
  if (moneyMatch) {
    isMonetary = true;
    entryFee = parseInt(moneyMatch[1]);
  }
  if (lower.includes('stake') || lower.includes('bet') || lower.includes('money')) {
    isMonetary = true;
    if (!entryFee) entryFee = 100;
  }

  // Parse objectives
  const objectives = [];
  let category = CHALLENGE_CATEGORIES.PHYSICAL;
  let primaryVerification = VERIFICATION_TYPE.SELF_REPORTED;
  let verificationStrength = VERIFICATION_STRENGTH.WEAK;
  let imageUrl = null;
  let title = '';

  // Wake time
  const wakeMatch = lower.match(/wake\s+(?:up\s+)?(?:at\s+)?(\d+(?::\d+)?)\s*(am|pm)?/i);
  if (wakeMatch) {
    objectives.push({
      id: generateId('obj'),
      label: `Wake up at ${wakeMatch[1]}${wakeMatch[2] || 'AM'}`,
      type: 'wake_time',
      target: wakeMatch[1],
      unit: 'time',
      measurement_method: 'device_clock',
      verification_method: VERIFICATION_TYPE.DEVICE,
      strength: VERIFICATION_STRENGTH.MEDIUM,
      completed: false,
    });
    primaryVerification = VERIFICATION_TYPE.DEVICE;
    verificationStrength = VERIFICATION_STRENGTH.MEDIUM;
    category = CHALLENGE_CATEGORIES.SLEEP;
    title += `${wakeMatch[1]}${wakeMatch[2] || 'AM'} Wake `;
  }

  // Steps / Walking
  const stepMatch = lower.match(/(\d[\d,]*)\s*steps?/i);
  if (stepMatch) {
    const steps = parseInt(stepMatch[1].replace(',', ''));
    objectives.push({
      id: generateId('obj'),
      label: `${steps.toLocaleString()} steps`,
      type: 'steps',
      target: steps,
      unit: 'steps',
      measurement_method: 'pedometer',
      verification_method: VERIFICATION_TYPE.DEVICE,
      strength: VERIFICATION_STRENGTH.STRONG,
      completed: false,
    });
    category = CHALLENGE_CATEGORIES.PHYSICAL;
    primaryVerification = VERIFICATION_TYPE.DEVICE;
    verificationStrength = VERIFICATION_STRENGTH.STRONG;
    imageUrl = 'https://images.unsplash.com/photo-1476480862126-209bfaa8edc8?w=800&auto=format&fit=crop&q=80';
    title += `${steps.toLocaleString()} Steps `;
  }

  // Running / km
  const runMatch = lower.match(/run\s+(?:at\s+least\s+)?(\d+(?:\.\d+)?)\s*km/i) ||
                   lower.match(/(\d+(?:\.\d+)?)\s*km\s+run/i);
  if (runMatch) {
    const km = parseFloat(runMatch[1]);
    objectives.push({
      id: generateId('obj'),
      label: `Run ${km} km`,
      type: 'run_distance',
      target: km,
      unit: 'km',
      measurement_method: 'gps',
      verification_method: VERIFICATION_TYPE.DEVICE,
      strength: VERIFICATION_STRENGTH.STRONG,
      completed: false,
    });
    category = CHALLENGE_CATEGORIES.PHYSICAL;
    primaryVerification = VERIFICATION_TYPE.DEVICE;
    verificationStrength = VERIFICATION_STRENGTH.STRONG;
    imageUrl = 'https://images.unsplash.com/photo-1552674605-db6ffd4facb5?w=800&auto=format&fit=crop&q=80';
    title += `${km}km Run `;
  }

  // Push-ups
  const pushupMatch = lower.match(/(\d+)\s*push\s*-?\s*ups?/i);
  if (pushupMatch) {
    const count = parseInt(pushupMatch[1]);
    objectives.push({
      id: generateId('obj'),
      label: `${count} push-ups`,
      type: 'pushups',
      target: count,
      unit: 'reps',
      measurement_method: 'camera_pose',
      verification_method: VERIFICATION_TYPE.CAMERA,
      strength: VERIFICATION_STRENGTH.STRONG,
      completed: false,
    });
    category = CHALLENGE_CATEGORIES.PHYSICAL;
    primaryVerification = VERIFICATION_TYPE.CAMERA;
    verificationStrength = VERIFICATION_STRENGTH.STRONG;
    imageUrl = 'https://images.unsplash.com/photo-1517838277536-f5f99be501cd?w=800&auto=format&fit=crop&q=80';
    title += `${count} Push-ups `;
  }

  // Squats
  const squatMatch = lower.match(/(\d+)\s*squats?/i);
  if (squatMatch) {
    const count = parseInt(squatMatch[1]);
    objectives.push({
      id: generateId('obj'),
      label: `${count} squats`,
      type: 'squats',
      target: count,
      unit: 'reps',
      measurement_method: 'camera_pose',
      verification_method: VERIFICATION_TYPE.CAMERA,
      strength: VERIFICATION_STRENGTH.STRONG,
      completed: false,
    });
    if (!imageUrl) imageUrl = 'https://images.unsplash.com/photo-1517838277536-f5f99be501cd?w=800&auto=format&fit=crop&q=80';
    title += `${count} Squats `;
  }

  // Workout / exercise duration
  const workoutMatch = lower.match(/(\d+)\s*(?:min(?:ute)?s?)\s*(?:workout|exercise|training)/i) ||
                       lower.match(/workout\s+for\s+(\d+)\s*min/i) ||
                       lower.match(/exercise\s+(?:for\s+)?(\d+)\s*min/i);
  if (workoutMatch) {
    const mins = parseInt(workoutMatch[1]);
    objectives.push({
      id: generateId('obj'),
      label: `${mins}-minute workout`,
      type: 'workout_duration',
      target: mins,
      unit: 'minutes',
      measurement_method: 'activity_tracker',
      verification_method: VERIFICATION_TYPE.DEVICE,
      strength: VERIFICATION_STRENGTH.STRONG,
      completed: false,
    });
    category = CHALLENGE_CATEGORIES.PHYSICAL;
    if (primaryVerification === VERIFICATION_TYPE.SELF_REPORTED) primaryVerification = VERIFICATION_TYPE.DEVICE;
    if (!imageUrl) imageUrl = 'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?w=800&auto=format&fit=crop&q=80';
    title += `${mins}min Workout `;
  }

  // Gym / location
  if (lower.includes('gym') || lower.includes('go to')) {
    objectives.push({
      id: generateId('obj'),
      label: 'Gym check-in',
      type: 'location_checkin',
      target: 'gym',
      unit: 'checkin',
      measurement_method: 'location_event',
      verification_method: VERIFICATION_TYPE.LOCATION,
      strength: VERIFICATION_STRENGTH.STRONG,
      completed: false,
    });
    if (primaryVerification === VERIFICATION_TYPE.SELF_REPORTED) primaryVerification = VERIFICATION_TYPE.LOCATION;
    if (!imageUrl) imageUrl = 'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?w=800&auto=format&fit=crop&q=80';
    title += 'Gym ';
  }

  // Hydration
  const waterMatch = lower.match(/(\d+(?:\.\d+)?)\s*l(?:iter)?s?\s*(?:of\s+)?water/i) ||
                     lower.match(/drink\s+(\d+(?:\.\d+)?)\s*l/i);
  if (waterMatch || lower.includes('hydration') || lower.includes('water')) {
    const liters = waterMatch ? parseFloat(waterMatch[1]) : 2;
    objectives.push({
      id: generateId('obj'),
      label: `${liters}L daily hydration`,
      type: 'hydration',
      target: liters * 1000,
      unit: 'ml',
      measurement_method: 'manual_log',
      verification_method: VERIFICATION_TYPE.EVIDENCE,
      strength: VERIFICATION_STRENGTH.MEDIUM,
      completed: false,
    });
    category = CHALLENGE_CATEGORIES.HYDRATION;
    if (primaryVerification === VERIFICATION_TYPE.SELF_REPORTED) primaryVerification = VERIFICATION_TYPE.EVIDENCE;
    if (!imageUrl) imageUrl = 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=800&auto=format&fit=crop&q=80';
    title += `${liters}L Water `;
  }

  // Screen time
  const screenMatch = lower.match(/(?:under|below|less than)\s+(\d+)\s*(?:min(?:ute)?s?).*(?:instagram|screen|social|tiktok|phone)/i) ||
                      lower.match(/(\d+)\s*(?:min(?:ute)?s?).*screen\s*time/i);
  if (screenMatch || lower.includes('screen time') || lower.includes('digital detox')) {
    const limit = screenMatch ? parseInt(screenMatch[1]) : 120;
    objectives.push({
      id: generateId('obj'),
      label: `Max ${limit}min screen time`,
      type: 'screen_time_limit',
      target: limit,
      unit: 'minutes',
      measurement_method: 'device_wellbeing',
      verification_method: VERIFICATION_TYPE.DEVICE,
      strength: VERIFICATION_STRENGTH.STRONG,
      completed: false,
    });
    category = CHALLENGE_CATEGORIES.DIGITAL_WELLBEING;
    primaryVerification = VERIFICATION_TYPE.DEVICE;
    verificationStrength = VERIFICATION_STRENGTH.STRONG;
    if (!imageUrl) imageUrl = 'https://images.unsplash.com/photo-1512941937669-90a1b58e7e9c?w=800&auto=format&fit=crop&q=80';
    title += `${limit}min Screen Limit `;
  }

  // Study / reading
  const studyMatch = lower.match(/study\s+(?:for\s+)?(\d+)\s*(?:hour|hr)/i) ||
                     lower.match(/read\s+(?:for\s+)?(\d+)\s*(?:hour|hr|min)/i);
  if (studyMatch) {
    const hours = parseFloat(studyMatch[1]);
    objectives.push({
      id: generateId('obj'),
      label: `${hours}h study/reading`,
      type: 'focus_session',
      target: hours * 60,
      unit: 'minutes',
      measurement_method: 'focus_timer',
      verification_method: VERIFICATION_TYPE.DEVICE,
      strength: VERIFICATION_STRENGTH.MEDIUM,
      completed: false,
    });
    category = CHALLENGE_CATEGORIES.HABITS;
    if (!imageUrl) imageUrl = 'https://images.unsplash.com/photo-1456513080510-7bf3a84b82f8?w=800&auto=format&fit=crop&q=80';
    title += `${hours}h Study `;
  }

  // Meditation / mindfulness
  if (lower.includes('meditat') || lower.includes('mindful')) {
    const minsMatch = lower.match(/(\d+)\s*min.*meditat/i);
    const mins = minsMatch ? parseInt(minsMatch[1]) : 10;
    objectives.push({
      id: generateId('obj'),
      label: `${mins}min meditation`,
      type: 'meditation',
      target: mins,
      unit: 'minutes',
      measurement_method: 'timer',
      verification_method: VERIFICATION_TYPE.SELF_REPORTED,
      strength: VERIFICATION_STRENGTH.WEAK,
      completed: false,
    });
    category = CHALLENGE_CATEGORIES.HABITS;
    if (!imageUrl) imageUrl = 'https://images.unsplash.com/photo-1506126613408-eca07ce68773?w=800&auto=format&fit=crop&q=80';
    title += 'Meditation ';
  }

  // Fallback: generic walking challenge
  if (objectives.length === 0 && (lower.includes('walk') || lower.includes('workout') || lower.includes('exercise'))) {
    objectives.push({
      id: generateId('obj'),
      label: 'Daily activity',
      type: 'generic_activity',
      target: 30,
      unit: 'minutes',
      measurement_method: 'activity_tracker',
      verification_method: VERIFICATION_TYPE.DEVICE,
      strength: VERIFICATION_STRENGTH.STRONG,
      completed: false,
    });
    category = CHALLENGE_CATEGORIES.PHYSICAL;
    primaryVerification = VERIFICATION_TYPE.DEVICE;
    verificationStrength = VERIFICATION_STRENGTH.STRONG;
    if (!imageUrl) imageUrl = 'https://images.unsplash.com/photo-1476480862126-209bfaa8edc8?w=800&auto=format&fit=crop&q=80';
    title = 'Daily Activity Challenge';
  }

  // Nura 360 detection
  if (objectives.length >= 3) {
    category = CHALLENGE_CATEGORIES.NURA_360;
  }

  // Build final title
  if (!title.trim()) title = 'Custom Wellness Challenge';
  else title = title.trim() + (durationDays ? ` – ${durationDays} Day${durationDays !== 1 ? 's' : ''}` : '');

  return {
    type: 'PARSED',
    definition: {
      title,
      description: `${durationDays}-day challenge: ${objectives.map(o => o.label).join(', ')}`,
      category,
      mode,
      durationDays,
      isPublic,
      isMonetary,
      entryFee,
      objectives,
      verification: {
        primaryMethod: primaryVerification,
        strength: verificationStrength,
        requiresCamera: objectives.some(o => o.verification_method === VERIFICATION_TYPE.CAMERA),
        requiresLocation: objectives.some(o => o.verification_method === VERIFICATION_TYPE.LOCATION),
        requiresDevice: objectives.some(o => o.verification_method === VERIFICATION_TYPE.DEVICE),
      },
      imageUrl: imageUrl || getDefaultImage(category),
      rewards: {
        xpOnComplete: 200 + (durationDays * 10),
        pointsOnComplete: 100 + (durationDays * 5),
      },
    },
    participantNames,
    summary: buildChallengeSummary({ title, objectives, durationDays, isMonetary, entryFee, mode, verification: { primaryMethod: primaryVerification } }),
  };
}

function getMeasurableAlternative(term) {
  const alternatives = {
    'happier': 'Complete a 10-minute mindfulness session each day',
    'happiness': 'Log 3 gratitude moments daily',
    'feel better': 'Complete a 20-minute morning walk each day',
    'be nicer': 'Perform one intentional kind act per day (logged)',
    'be kinder': 'Perform one intentional kind act per day (logged)',
    'become rich': 'Track spending and save a set amount daily',
    'love more': 'Reach out to one person you care about each day',
  };
  return alternatives[term] || 'I can create a measurable daily habit challenge instead.';
}

function buildChallengeSummary(def) {
  const lines = [];
  lines.push(`**${def.title}**`);
  lines.push('');
  def.objectives.forEach(o => {
    const icon = o.verification_method === VERIFICATION_TYPE.CAMERA ? '📷' :
                 o.verification_method === VERIFICATION_TYPE.DEVICE ? '📱' :
                 o.verification_method === VERIFICATION_TYPE.LOCATION ? '📍' : '✅';
    lines.push(`${icon} ${o.label}`);
  });
  lines.push('');
  lines.push(`⏱ Duration: ${def.durationDays} days`);
  lines.push(`👥 Mode: ${def.mode}`);
  lines.push(`🔐 Verification: ${def.verification.primaryMethod}`);
  if (def.isMonetary) {
    lines.push(`💰 Entry: ${def.entryFee} ETB`);
  } else {
    lines.push('🆓 Entry: Free');
  }
  return lines.join('\n');
}

// ─── SEED DATA (populated only if DB is empty) ────────────────────────────────

export function seedIfEmpty() {
  const existing = getChallenges();
  if (existing.length > 0) return;

  const communityUserId = 'system_nura';

  // Seed wallet for community user
  getWallet(communityUserId);

  const seedChallenges = [
    {
      title: '7-Day Morning Warrior',
      description: 'Wake at 5:30 AM, go to the gym, run 2 km, and do 30 push-ups every day for 7 days. Camera and GPS verified.',
      category: CHALLENGE_CATEGORIES.PHYSICAL,
      mode: CHALLENGE_MODES.GROUP,
      durationDays: 7,
      isMonetary: true,
      entryFee: 100,
      isPublic: true,
      objectives: [
        { id: generateId('obj'), label: 'Wake at 5:30 AM', type: 'wake_time', target: '5:30', unit: 'time', measurement_method: 'device_clock', verification_method: VERIFICATION_TYPE.DEVICE, strength: VERIFICATION_STRENGTH.MEDIUM, completed: false },
        { id: generateId('obj'), label: 'Gym check-in', type: 'location_checkin', target: 'gym', unit: 'checkin', measurement_method: 'location_event', verification_method: VERIFICATION_TYPE.LOCATION, strength: VERIFICATION_STRENGTH.STRONG, completed: false },
        { id: generateId('obj'), label: 'Run 2 km', type: 'run_distance', target: 2, unit: 'km', measurement_method: 'gps', verification_method: VERIFICATION_TYPE.DEVICE, strength: VERIFICATION_STRENGTH.STRONG, completed: false },
        { id: generateId('obj'), label: '30 push-ups', type: 'pushups', target: 30, unit: 'reps', measurement_method: 'camera_pose', verification_method: VERIFICATION_TYPE.CAMERA, strength: VERIFICATION_STRENGTH.STRONG, completed: false },
      ],
      verification: { primaryMethod: VERIFICATION_TYPE.CAMERA, strength: VERIFICATION_STRENGTH.STRONG, requiresCamera: true, requiresLocation: true, requiresDevice: true },
      rewards: { xpOnComplete: 350, pointsOnComplete: 200 },
      imageUrl: 'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?w=800&auto=format&fit=crop&q=80',
    },
    {
      title: 'Zero Night Screen Sanctuary',
      description: 'Lock all social media and streaming apps after 10:30 PM. Synchronized via device wellbeing service.',
      category: CHALLENGE_CATEGORIES.DIGITAL_WELLBEING,
      mode: CHALLENGE_MODES.GROUP,
      durationDays: 14,
      isMonetary: false,
      entryFee: 0,
      isPublic: true,
      objectives: [
        { id: generateId('obj'), label: 'Zero restricted screen time after 10:30 PM', type: 'screen_time_limit', target: 0, unit: 'minutes', measurement_method: 'device_wellbeing', verification_method: VERIFICATION_TYPE.DEVICE, strength: VERIFICATION_STRENGTH.STRONG, completed: false },
      ],
      verification: { primaryMethod: VERIFICATION_TYPE.DEVICE, strength: VERIFICATION_STRENGTH.STRONG, requiresDevice: true },
      rewards: { xpOnComplete: 200, pointsOnComplete: 100 },
      imageUrl: 'https://images.unsplash.com/photo-1512941937669-90a1b58e7e9c?w=800&auto=format&fit=crop&q=80',
    },
    {
      title: '3-Liter Hydration Ladder',
      description: 'Hit 3 liters of verified water intake daily for 10 days. Evidence-verified with time-stamped logs.',
      category: CHALLENGE_CATEGORIES.HYDRATION,
      mode: CHALLENGE_MODES.LADDER,
      durationDays: 10,
      isMonetary: true,
      entryFee: 50,
      isPublic: true,
      objectives: [
        { id: generateId('obj'), label: '3L daily hydration', type: 'hydration', target: 3000, unit: 'ml', measurement_method: 'manual_log', verification_method: VERIFICATION_TYPE.EVIDENCE, strength: VERIFICATION_STRENGTH.MEDIUM, completed: false },
      ],
      verification: { primaryMethod: VERIFICATION_TYPE.EVIDENCE, strength: VERIFICATION_STRENGTH.MEDIUM },
      rewards: { xpOnComplete: 250, pointsOnComplete: 125 },
      imageUrl: 'https://images.unsplash.com/photo-1548839140-29a749e1bc4e?w=800&auto=format&fit=crop&q=80',
    },
    {
      title: 'Addis Sunrise 5km Run',
      description: 'Morning 5km outdoor run verified with GPS tracking and speed validation.',
      category: CHALLENGE_CATEGORIES.PHYSICAL,
      mode: CHALLENGE_MODES.STREAK_BATTLE,
      durationDays: 14,
      isMonetary: true,
      entryFee: 100,
      isPublic: true,
      objectives: [
        { id: generateId('obj'), label: 'Run 5 km', type: 'run_distance', target: 5, unit: 'km', measurement_method: 'gps', verification_method: VERIFICATION_TYPE.DEVICE, strength: VERIFICATION_STRENGTH.STRONG, completed: false },
      ],
      verification: { primaryMethod: VERIFICATION_TYPE.DEVICE, strength: VERIFICATION_STRENGTH.STRONG, requiresDevice: true },
      rewards: { xpOnComplete: 400, pointsOnComplete: 200 },
      imageUrl: 'https://images.unsplash.com/photo-1552674605-db6ffd4facb5?w=800&auto=format&fit=crop&q=80',
    },
    {
      title: 'Nura 360 — Total Wellness Week',
      description: 'The ultimate multi-system challenge: steps + workout + hydration + screen limit + bedtime routine every day.',
      category: CHALLENGE_CATEGORIES.NURA_360,
      mode: CHALLENGE_MODES.GROUP,
      durationDays: 7,
      isMonetary: false,
      entryFee: 0,
      isPublic: true,
      objectives: [
        { id: generateId('obj'), label: '8,000 steps', type: 'steps', target: 8000, unit: 'steps', measurement_method: 'pedometer', verification_method: VERIFICATION_TYPE.DEVICE, strength: VERIFICATION_STRENGTH.STRONG, completed: false },
        { id: generateId('obj'), label: '30-minute workout', type: 'workout_duration', target: 30, unit: 'minutes', measurement_method: 'activity_tracker', verification_method: VERIFICATION_TYPE.DEVICE, strength: VERIFICATION_STRENGTH.STRONG, completed: false },
        { id: generateId('obj'), label: '2L hydration', type: 'hydration', target: 2000, unit: 'ml', measurement_method: 'manual_log', verification_method: VERIFICATION_TYPE.EVIDENCE, strength: VERIFICATION_STRENGTH.MEDIUM, completed: false },
        { id: generateId('obj'), label: 'Max 2h screen time', type: 'screen_time_limit', target: 120, unit: 'minutes', measurement_method: 'device_wellbeing', verification_method: VERIFICATION_TYPE.DEVICE, strength: VERIFICATION_STRENGTH.STRONG, completed: false },
        { id: generateId('obj'), label: 'Bedtime by 11 PM', type: 'wake_time', target: '23:00', unit: 'time', measurement_method: 'device_clock', verification_method: VERIFICATION_TYPE.DEVICE, strength: VERIFICATION_STRENGTH.MEDIUM, completed: false },
      ],
      verification: { primaryMethod: VERIFICATION_TYPE.DEVICE, strength: VERIFICATION_STRENGTH.STRONG, requiresDevice: true },
      rewards: { xpOnComplete: 500, pointsOnComplete: 300 },
      imageUrl: 'https://images.unsplash.com/photo-1571019613454-1cb2f99b2d8b?w=800&auto=format&fit=crop&q=80',
    },
  ];

  for (const def of seedChallenges) {
    createChallenge(communityUserId, def, `seed_${def.title.replace(/\s/g, '_')}`);
  }
}
