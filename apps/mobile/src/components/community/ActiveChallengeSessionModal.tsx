import React, { useRef, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Image,
  Alert,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { Camera, MapPin, CheckCircle2, ShieldAlert, X, UploadCloud, Info } from 'lucide-react-native';
import {
  ChallengeRecord,
  ChallengeSessionRecord,
  startServerChallengeSession,
  submitEvidenceForSession,
  submitLocationCheckinSession,
  submitSelfReportedSession,
} from '../../services/challenge/challengeService';
import { SelectedMediaAsset } from '../../types/communityTypes';
import { validateMediaAsset } from '../../services/community/mediaUpload';

interface ActiveChallengeSessionModalProps {
  visible: boolean;
  challenge: ChallengeRecord | null;
  userId: string | null;
  isGuest: boolean;
  onClose: () => void;
  onSessionUpdated: (session: ChallengeSessionRecord) => void;
}

export default function ActiveChallengeSessionModal({
  visible,
  challenge,
  userId,
  isGuest,
  onClose,
  onSessionUpdated,
}: ActiveChallengeSessionModalProps) {
  const [selectedMethod, setSelectedMethod] = useState<'evidence' | 'location_checkin' | 'self_reported'>('evidence');
  const [session, setSession] = useState<ChallengeSessionRecord | null>(null);
  const [measurement, setMeasurement] = useState('1');
  const [evidenceAsset, setEvidenceAsset] = useState<SelectedMediaAsset | null>(null);
  const [locationResult, setLocationResult] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [progress, setProgress] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  if (!challenge) return null;

  const canSelfReport =
    !challenge.requires_financial_stake &&
    challenge.allowed_verification_methods.includes('self_reported');

  const handleClose = () => {
    abortRef.current?.abort();
    setSession(null);
    setEvidenceAsset(null);
    setLocationResult(null);
    setError(null);
    setProgress(0);
    onClose();
  };

  const handleStartSession = async () => {
    if (isGuest || !userId) {
      setError('Sign in with an authenticated account to start verified challenge sessions.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await startServerChallengeSession({
        challengeId: challenge.id,
        verificationMethod: selectedMethod,
      });
      setSession(created);
      onSessionUpdated(created);
    } catch (err: any) {
      setError(err?.message || 'Unable to start challenge session.');
    } finally {
      setBusy(false);
    }
  };

  const handlePickEvidence = async (useCamera: boolean) => {
    setError(null);
    const perm = useCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!perm.granted) {
      Alert.alert('Permission Required', 'Grant camera or library permission to submit challenge evidence.');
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

  const handleCaptureLocation = async () => {
    setError(null);
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      setError('Location permission denied. One-time check-in requires foreground location access.');
      return;
    }
    setBusy(true);
    try {
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setLocationResult({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: Math.round(pos.coords.accuracy ?? 999),
      });
    } catch (err: any) {
      setError(err?.message || 'Failed to read current location.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async () => {
    if (!session || !userId) return;
    const numericVal = Number(measurement);
    if (!Number.isFinite(numericVal) || numericVal <= 0) {
      setError('Enter a valid positive measurement.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      let updated: ChallengeSessionRecord;
      if (session.verification_method === 'evidence') {
        if (!evidenceAsset) {
          setError('Attach a photo or video before submitting for review.');
          setBusy(false);
          return;
        }
        const controller = new AbortController();
        abortRef.current = controller;
        updated = await submitEvidenceForSession({
          sessionId: session.id,
          userId,
          measurementValue: numericVal,
          asset: evidenceAsset,
          signal: controller.signal,
          onProgress: setProgress,
        });
      } else if (session.verification_method === 'location_checkin') {
        if (!locationResult) {
          setError('Capture a one-time location check-in first.');
          setBusy(false);
          return;
        }
        updated = await submitLocationCheckinSession({
          sessionId: session.id,
          measurementValue: numericVal,
          latitude: locationResult.lat,
          longitude: locationResult.lng,
          accuracy: locationResult.accuracy,
        });
      } else {
        updated = await submitSelfReportedSession({
          sessionId: session.id,
          measurementValue: numericVal,
        });
      }
      setSession(updated);
      onSessionUpdated(updated);
    } catch (err: any) {
      setError(err?.message || 'Submission failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={handleClose}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>{challenge.title}</Text>
          <TouchableOpacity onPress={handleClose} accessibilityLabel="Close challenge modal">
            <X size={22} color="#334155" />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.body}>
          <Text style={styles.desc}>{challenge.description}</Text>

          {/* Honest Capability Notice */}
          <View style={styles.infoBox}>
            <Info size={16} color="#0369a1" />
            <Text style={styles.infoText}>
              Camera Pose Detection and Device Health Sync are disabled in this build until hardware-verified models/permissions are configured. Use Photo/Video Evidence or One-Time Location Check-In.
            </Text>
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <ShieldAlert size={16} color="#dc2626" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {!session ? (
            <View style={styles.section}>
              <Text style={styles.sectionLabel}>Select Verification Method</Text>

              {challenge.allowed_verification_methods.includes('evidence') ? (
                <TouchableOpacity
                  style={[styles.methodCard, selectedMethod === 'evidence' && styles.methodCardActive]}
                  onPress={() => setSelectedMethod('evidence')}
                >
                  <Camera size={18} color="#16a34a" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.methodTitle}>Photo / Video Evidence</Text>
                    <Text style={styles.methodSub}>Uploaded privately for reviewer verification</Text>
                  </View>
                </TouchableOpacity>
              ) : null}

              {challenge.allowed_verification_methods.includes('location_checkin') ? (
                <TouchableOpacity
                  style={[styles.methodCard, selectedMethod === 'location_checkin' && styles.methodCardActive]}
                  onPress={() => setSelectedMethod('location_checkin')}
                >
                  <MapPin size={18} color="#0284c7" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.methodTitle}>One-Time Location Check-In</Text>
                    <Text style={styles.methodSub}>Single foreground GPS check-in (no background tracking)</Text>
                  </View>
                </TouchableOpacity>
              ) : null}

              {canSelfReport ? (
                <TouchableOpacity
                  style={[styles.methodCard, selectedMethod === 'self_reported' && styles.methodCardActive]}
                  onPress={() => setSelectedMethod('self_reported')}
                >
                  <CheckCircle2 size={18} color="#64748b" />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.methodTitle}>Self-Reported (Free Challenge Only)</Text>
                    <Text style={styles.methodSub}>Clearly labeled self-reported; not eligible for cash prizes</Text>
                  </View>
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity style={styles.primaryBtn} onPress={handleStartSession} disabled={busy}>
                {busy ? <ActivityIndicator color="#ffffff" /> : <Text style={styles.primaryBtnText}>Start Verified Session</Text>}
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.section}>
              <View style={styles.statusPill}>
                <Text style={styles.statusText}>Session Status: {session.status.replace(/_/g, ' ').toUpperCase()}</Text>
              </View>

              {session.status === 'live' || session.status === 'needs_more_evidence' ? (
                <>
                  <Text style={styles.sectionLabel}>
                    Recorded {challenge.target_unit} (Target: {challenge.target_value})
                  </Text>
                  <TextInput
                    style={styles.input}
                    keyboardType="numeric"
                    value={measurement}
                    onChangeText={setMeasurement}
                    placeholder="Enter measurement"
                  />

                  {session.verification_method === 'evidence' ? (
                    <View style={{ gap: 10 }}>
                      <View style={styles.row}>
                        <TouchableOpacity style={styles.secondaryBtn} onPress={() => handlePickEvidence(true)}>
                          <Camera size={16} color="#0f172a" />
                          <Text style={styles.secondaryBtnText}>Capture Evidence</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.secondaryBtn} onPress={() => handlePickEvidence(false)}>
                          <UploadCloud size={16} color="#0f172a" />
                          <Text style={styles.secondaryBtnText}>Choose File</Text>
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
                      {busy && progress > 0 ? (
                        <Text style={styles.progressText}>Uploading evidence… {Math.round(progress * 100)}%</Text>
                      ) : null}
                    </View>
                  ) : null}

                  {session.verification_method === 'location_checkin' ? (
                    <View style={{ gap: 8 }}>
                      <TouchableOpacity style={styles.secondaryBtn} onPress={handleCaptureLocation} disabled={busy}>
                        <MapPin size={16} color="#0284c7" />
                        <Text style={styles.secondaryBtnText}>Capture One-Time Check-In</Text>
                      </TouchableOpacity>
                      {locationResult ? (
                        <Text style={styles.previewText}>
                          Location captured (±{locationResult.accuracy}m accuracy)
                        </Text>
                      ) : null}
                    </View>
                  ) : null}

                  <TouchableOpacity style={styles.primaryBtn} onPress={handleSubmit} disabled={busy}>
                    {busy ? (
                      <ActivityIndicator color="#ffffff" />
                    ) : (
                      <Text style={styles.primaryBtnText}>Submit for Verification</Text>
                    )}
                  </TouchableOpacity>
                </>
              ) : (
                <View style={styles.submittedCard}>
                  <Text style={styles.submittedTitle}>
                    {session.status === 'pending_review'
                      ? 'Pending Reviewer Verification'
                      : session.status === 'submitted'
                      ? 'Submitted (Self-Reported)'
                      : `Session ${session.status}`}
                  </Text>
                  <Text style={styles.submittedSub}>
                    Rewards are only issued after backend verification rules are satisfied.
                  </Text>
                </View>
              )}
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#ffffff' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
  },
  title: { fontSize: 17, fontWeight: '700', color: '#0f172a', flex: 1, marginRight: 12 },
  body: { padding: 16, gap: 14 },
  desc: { fontSize: 14, color: '#475569', lineHeight: 20 },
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
  section: { gap: 12 },
  sectionLabel: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  methodCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    backgroundColor: '#f8fafc',
  },
  methodCardActive: { borderColor: '#16a34a', backgroundColor: '#f0fdf4' },
  methodTitle: { fontSize: 14, fontWeight: '700', color: '#0f172a' },
  methodSub: { fontSize: 12, color: '#64748b', marginTop: 2 },
  input: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#0f172a',
  },
  row: { flexDirection: 'row', gap: 10 },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
  },
  secondaryBtnText: { fontSize: 13, fontWeight: '600', color: '#0f172a' },
  previewBox: { padding: 10, borderRadius: 10, backgroundColor: '#f1f5f9' },
  previewImg: { width: '100%', height: 180, borderRadius: 8 },
  previewText: { fontSize: 13, color: '#334155', fontWeight: '500' },
  progressText: { fontSize: 12, color: '#15803d', fontWeight: '600' },
  primaryBtn: {
    backgroundColor: '#16a34a',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 15 },
  statusPill: {
    alignSelf: 'flex-start',
    backgroundColor: '#e0f2fe',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
  },
  statusText: { fontSize: 12, fontWeight: '700', color: '#0369a1' },
  submittedCard: {
    padding: 16,
    borderRadius: 12,
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
    gap: 6,
  },
  submittedTitle: { fontSize: 15, fontWeight: '700', color: '#15803d' },
  submittedSub: { fontSize: 13, color: '#166534', lineHeight: 18 },
});
