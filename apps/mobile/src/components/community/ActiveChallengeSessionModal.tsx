import React, { useRef, useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  Alert,
  TextInput,
  Image,
  ActivityIndicator,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Camera, UploadCloud, ShieldAlert, X, Info, CheckCircle2 } from 'lucide-react-native';
import { useTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { CommunityChallenge, LiveChallengeSession } from '../../types/communityTypes';
import { challengeEngine } from '../../services/challenge/challengeEngine';
import {
  buildEvidenceStoragePath,
  uploadMediaToStorage,
  validateMediaAsset,
  SelectedMediaAsset,
} from '../../services/community/mediaUpload';

interface ActiveChallengeSessionModalProps {
  visible: boolean;
  challenge: CommunityChallenge;
  onClose: () => void;
  onSessionComplete: (completedSession: LiveChallengeSession) => void;
}

export default function ActiveChallengeSessionModal({
  visible,
  challenge,
  onClose,
  onSessionComplete,
}: ActiveChallengeSessionModalProps) {
  const { theme } = useTheme();
  const { user, isGuest } = useAuth();

  const [session, setSession] = useState<LiveChallengeSession | null>(null);
  const [measurement, setMeasurement] = useState('1');
  const [evidenceAsset, setEvidenceAsset] = useState<SelectedMediaAsset | null>(null);
  const [progress, setProgress] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const unit = challenge.objectives?.[0]?.unit || 'units';
  const targetVal = challenge.objectives?.[0]?.target || 1;
  const requiresEvidence = Boolean(challenge.isMonetary || challenge.verificationStrength === 'camera');

  useEffect(() => {
    if (visible) {
      setError(null);
      setEvidenceAsset(null);
      setProgress(0);
      setMeasurement(String(targetVal));
      challengeEngine
        .startSession(
          challenge.id,
          challenge.objectives?.[0]?.id || 'obj_1',
          requiresEvidence ? 'evidence' : (challenge.verificationType || 'self_reported'),
          targetVal,
          user?.id || 'guest'
        )
        .then((newSession) => setSession(newSession))
        .catch((err) => setError(err?.message || 'Unable to start session.'));
    } else {
      abortRef.current?.abort();
    }
  }, [visible]);

  const handlePickEvidence = async (useCamera: boolean) => {
    setError(null);
    const perm = useCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!perm.granted) {
      Alert.alert('Permission Required', 'Allow camera or photo library access to submit evidence.');
      return;
    }

    const res = useCamera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images', 'videos'], quality: 0.85, videoMaxDuration: 60 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], quality: 0.85, videoMaxDuration: 60 });

    if (!res.canceled && res.assets?.[0]) {
      const a = res.assets[0];
      const isVideo = a.type === 'video';
      const mapped: SelectedMediaAsset = {
        localUri: a.uri,
        mediaType: isVideo ? 'video' : 'image',
        mimeType: a.mimeType || (isVideo ? 'video/mp4' : 'image/jpeg'),
        fileName: a.fileName || (isVideo ? `evidence_${Date.now()}.mp4` : `evidence_${Date.now()}.jpg`),
        fileSize: a.fileSize || 0,
        durationSec: typeof a.duration === 'number' ? Math.round(a.duration / 1000) : null,
      };
      try {
        validateMediaAsset(mapped);
        setEvidenceAsset(mapped);
      } catch (err: any) {
        setError(err?.message || 'Invalid evidence file.');
      }
    }
  };

  const handleSubmit = async () => {
    if (!session) return;
    const numericValue = Number(measurement);
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      setError('Enter a valid positive measurement.');
      return;
    }

    if (requiresEvidence && (!user?.id || isGuest)) {
      setError('Sign in with an authenticated account to submit verified challenge evidence.');
      return;
    }

    if (requiresEvidence && !evidenceAsset) {
      setError('Photo or video evidence is required for this challenge.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      if (evidenceAsset && user?.id && !isGuest) {
        const controller = new AbortController();
        abortRef.current = controller;
        const path = buildEvidenceStoragePath({
          userId: user.id,
          sessionId: session.id,
          fileName: evidenceAsset.fileName,
          mimeType: evidenceAsset.mimeType,
        });
        await uploadMediaToStorage({
          bucket: 'challenge-evidence',
          storagePath: path,
          asset: evidenceAsset,
          userId: user.id,
          signal: controller.signal,
          onProgress: setProgress,
        });
      }

      const submittedStatus = evidenceAsset ? 'pending_review' : 'submitted';
      const completedSession: LiveChallengeSession = {
        ...session,
        measurementValue: numericValue,
        status: submittedStatus as any,
        completedAt: new Date().toISOString(),
      };

      onSessionComplete(completedSession);
      Alert.alert(
        evidenceAsset ? 'Evidence Submitted for Review' : 'Self-Reported Session Logged',
        evidenceAsset
          ? 'Your evidence has been uploaded privately and is pending reviewer verification. Rewards are issued only after server approval.'
          : 'Logged as self-reported. Self-reported entries do not unlock financial rewards.',
        [{ text: 'Done', onPress: onClose }]
      );
    } catch (err: any) {
      setError(err?.message || 'Submission failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
        <View style={[styles.header, { borderBottomColor: theme.borderSubtle }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: theme.textPrimary }]} numberOfLines={1}>
              {challenge.title}
            </Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              {requiresEvidence ? 'Evidence Verification Required' : 'Self-Reported Check-In'}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} style={[styles.closeBtn, { backgroundColor: theme.surfaceElevated }]}>
            <X size={20} color={theme.textSecondary} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.infoBox}>
            <Info size={16} color="#0369a1" />
            <Text style={styles.infoText}>
              Camera Pose Detection and automatic distance simulation are disabled. Submit real photo/video evidence for verified challenges, or an honest self-report for free challenges.
            </Text>
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <ShieldAlert size={16} color="#dc2626" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          <Text style={[styles.label, { color: theme.textPrimary }]}>
            Completed {unit} (Target: {targetVal})
          </Text>
          <TextInput
            style={[styles.input, { color: theme.textPrimary, borderColor: theme.borderSubtle }]}
            keyboardType="numeric"
            value={measurement}
            onChangeText={setMeasurement}
          />

          <View style={styles.row}>
            <TouchableOpacity style={styles.mediaBtn} onPress={() => handlePickEvidence(true)}>
              <Camera size={16} color="#0f172a" />
              <Text style={styles.mediaBtnText}>Take Photo/Video</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.mediaBtn} onPress={() => handlePickEvidence(false)}>
              <UploadCloud size={16} color="#0f172a" />
              <Text style={styles.mediaBtnText}>Choose File</Text>
            </TouchableOpacity>
          </View>

          {evidenceAsset ? (
            <View style={styles.previewBox}>
              {evidenceAsset.mediaType === 'image' ? (
                <Image source={{ uri: evidenceAsset.localUri }} style={styles.previewImg} />
              ) : (
                <Text style={styles.previewText}>Video attached: {evidenceAsset.fileName}</Text>
              )}
            </View>
          ) : null}

          {submitting && progress > 0 ? (
            <Text style={styles.progressText}>Uploading evidence… {Math.round(progress * 100)}%</Text>
          ) : null}

          <TouchableOpacity style={styles.submitBtn} onPress={handleSubmit} disabled={submitting}>
            {submitting ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <View style={styles.btnRow}>
                <CheckCircle2 size={18} color="#ffffff" />
                <Text style={styles.submitBtnText}>
                  {evidenceAsset ? 'Submit Evidence for Review' : 'Submit Self-Report'}
                </Text>
              </View>
            )}
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
  },
  title: { fontSize: 17, fontWeight: '700' },
  subtitle: { fontSize: 12, marginTop: 2 },
  closeBtn: { padding: 8, borderRadius: 20 },
  content: { padding: 16, gap: 14 },
  infoBox: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: '#f0f9ff',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#bae6fd',
  },
  infoText: { flex: 1, fontSize: 12, color: '#0369a1', lineHeight: 17 },
  errorBox: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: '#fef2f2',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#fecaca',
  },
  errorText: { flex: 1, fontSize: 13, color: '#dc2626' },
  label: { fontSize: 14, fontWeight: '700' },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  row: { flexDirection: 'row', gap: 10 },
  mediaBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#f1f5f9',
    borderWidth: 1,
    borderColor: '#cbd5e1',
  },
  mediaBtnText: { fontSize: 13, fontWeight: '600', color: '#0f172a' },
  previewBox: { padding: 10, borderRadius: 10, backgroundColor: '#f1f5f9' },
  previewImg: { width: '100%', height: 180, borderRadius: 8 },
  previewText: { fontSize: 13, color: '#334155', fontWeight: '500' },
  progressText: { fontSize: 12, color: '#15803d', fontWeight: '600' },
  submitBtn: {
    backgroundColor: '#16a34a',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  btnRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  submitBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
});
