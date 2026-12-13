import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { Award, ShieldCheck, Clock, CheckCircle2, XCircle } from 'lucide-react-native';
import {
  ChallengeRecord,
  ChallengeSessionRecord,
  fetchActiveChallenges,
  fetchMyChallengeSessions,
  fetchPendingReviewSessions,
  reviewSubmittedSession,
} from '../../services/challenge/challengeService';
import ActiveChallengeSessionModal from './ActiveChallengeSessionModal';

interface ChallengesHubProps {
  userId: string | null;
  isGuest: boolean;
}

export default function ChallengesHub({ userId, isGuest }: ChallengesHubProps) {
  const [challenges, setChallenges] = useState<ChallengeRecord[]>([]);
  const [sessions, setSessions] = useState<ChallengeSessionRecord[]>([]);
  const [reviewQueue, setReviewQueue] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeChallenge, setActiveChallenge] = useState<ChallengeRecord | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cList, sList, rList] = await Promise.all([
        fetchActiveChallenges(),
        userId && !isGuest ? fetchMyChallengeSessions(userId) : Promise.resolve([]),
        userId && !isGuest ? fetchPendingReviewSessions().catch(() => []) : Promise.resolve([]),
      ]);
      setChallenges(cList);
      setSessions(sList);
      setReviewQueue(rList.filter((item) => item.user_id !== userId));
    } catch (err) {
      console.warn('Failed to load challenges:', err);
    } finally {
      setLoading(false);
    }
  }, [userId, isGuest]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleReview = async (sessionId: string, decision: 'approved' | 'rejected' | 'needs_more_evidence') => {
    try {
      await reviewSubmittedSession({ sessionId, decision });
      Alert.alert('Review Recorded', `Session marked as ${decision.replace(/_/g, ' ')}.`);
      loadData();
    } catch (err: any) {
      Alert.alert('Review Failed', err?.message || 'Unable to submit review.');
    }
  };

  if (loading) {
    return (
      <View style={styles.centerBox}>
        <ActivityIndicator color="#16a34a" />
        <Text style={styles.mutedText}>Loading verified challenges…</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {challenges.length === 0 ? (
        <View style={styles.emptyCard}>
          <Award size={28} color="#64748b" />
          <Text style={styles.emptyTitle}>No Active Challenges Yet</Text>
          <Text style={styles.emptySub}>
            Verified challenges from Supabase will appear here once published.
          </Text>
        </View>
      ) : (
        challenges.map((ch) => {
          const latest = sessions.find((s) => s.challenge_id === ch.id);
          return (
            <View key={ch.id} style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.category}>{ch.category}</Text>
                {ch.requires_financial_stake ? (
                  <View style={styles.stakeBadge}>
                    <ShieldCheck size={12} color="#0369a1" />
                    <Text style={styles.stakeText}>Verified Stake</Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.title}>{ch.title}</Text>
              <Text style={styles.desc}>{ch.description}</Text>

              <View style={styles.metaRow}>
                <Text style={styles.metaText}>
                  Target: {ch.target_value} {ch.target_unit}
                </Text>
                <Text style={styles.metaText}>{ch.xp_reward} XP</Text>
              </View>

              {latest ? (
                <View style={styles.sessionBadge}>
                  <Clock size={13} color="#334155" />
                  <Text style={styles.sessionBadgeText}>
                    Latest session: {latest.status.replace(/_/g, ' ')}
                  </Text>
                </View>
              ) : null}

              <TouchableOpacity style={styles.startBtn} onPress={() => setActiveChallenge(ch)}>
                <Text style={styles.startBtnText}>Open Challenge</Text>
              </TouchableOpacity>
            </View>
          );
        })
      )}

      {reviewQueue.length > 0 ? (
        <View style={styles.reviewSection}>
          <Text style={styles.reviewHeading}>Reviewer Moderation Queue</Text>
          {reviewQueue.map((item) => (
            <View key={item.id} style={styles.reviewCard}>
              <Text style={styles.reviewTitle}>{item.challenges?.title || 'Challenge Submission'}</Text>
              <Text style={styles.reviewMeta}>
                Method: {item.verification_method} • Value: {item.measurement_value}
              </Text>
              <View style={styles.reviewActions}>
                <TouchableOpacity
                  style={[styles.reviewBtn, styles.approveBtn]}
                  onPress={() => handleReview(item.id, 'approved')}
                >
                  <CheckCircle2 size={14} color="#ffffff" />
                  <Text style={styles.reviewBtnText}>Approve</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.reviewBtn, styles.rejectBtn]}
                  onPress={() => handleReview(item.id, 'rejected')}
                >
                  <XCircle size={14} color="#ffffff" />
                  <Text style={styles.reviewBtnText}>Reject</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      <ActiveChallengeSessionModal
        visible={Boolean(activeChallenge)}
        challenge={activeChallenge}
        userId={userId}
        isGuest={isGuest}
        onClose={() => setActiveChallenge(null)}
        onSessionUpdated={() => loadData()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  centerBox: { padding: 32, alignItems: 'center', gap: 8 },
  mutedText: { color: '#64748b', fontSize: 13 },
  emptyCard: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 24,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  emptyTitle: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  emptySub: { fontSize: 13, color: '#64748b', textAlign: 'center' },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 16,
    gap: 8,
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  category: { fontSize: 12, fontWeight: '700', color: '#16a34a', textTransform: 'uppercase' },
  stakeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#e0f2fe',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  stakeText: { fontSize: 11, fontWeight: '700', color: '#0369a1' },
  title: { fontSize: 16, fontWeight: '700', color: '#0f172a' },
  desc: { fontSize: 13, color: '#475569', lineHeight: 19 },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  metaText: { fontSize: 12, fontWeight: '600', color: '#334155' },
  sessionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#f1f5f9',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  sessionBadgeText: { fontSize: 12, color: '#334155', fontWeight: '600' },
  startBtn: {
    marginTop: 6,
    backgroundColor: '#0f172a',
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  startBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 13 },
  reviewSection: { marginTop: 12, gap: 10 },
  reviewHeading: { fontSize: 15, fontWeight: '700', color: '#0f172a' },
  reviewCard: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    gap: 8,
  },
  reviewTitle: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  reviewMeta: { fontSize: 12, color: '#64748b' },
  reviewActions: { flexDirection: 'row', gap: 10 },
  reviewBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 8,
  },
  approveBtn: { backgroundColor: '#16a34a' },
  rejectBtn: { backgroundColor: '#dc2626' },
  reviewBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 12 },
});
