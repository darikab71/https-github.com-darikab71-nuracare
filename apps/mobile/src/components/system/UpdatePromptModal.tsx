import React, { useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Download, Sparkles, X, AlertCircle } from 'lucide-react-native';
import { ReleaseManifest } from '@nuracare/shared';
import {
  downloadAndInstallApk,
  dismissOptionalUpdate,
} from '../../services/versionCheck';

interface UpdatePromptModalProps {
  visible: boolean;
  manifest: ReleaseManifest | null;
  installedVersion: string | null;
  isRequired: boolean;
  onClose: () => void;
}

export default function UpdatePromptModal({
  visible,
  manifest,
  installedVersion,
  isRequired,
  onClose,
}: UpdatePromptModalProps) {
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  if (!manifest) return null;

  const handleLater = () => {
    if (isRequired) return;
    dismissOptionalUpdate(manifest.versionCode);
    onClose();
  };

  const handleUpdateNow = async () => {
    setDownloading(true);
    setError(null);
    setProgress(0);
    const res = await downloadAndInstallApk(manifest, setProgress);
    setDownloading(false);
    if (!res.ok) {
      setError(res.reason || 'Failed to download update. Please try again.');
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={isRequired ? () => {} : handleLater}
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          {!isRequired ? (
            <TouchableOpacity style={styles.closeBtn} onPress={handleLater} accessibilityLabel="Dismiss update">
              <X size={18} color="#64748b" />
            </TouchableOpacity>
          ) : null}

          <View style={styles.logoCircle}>
            <Text style={styles.logoText}>N</Text>
          </View>

          <View style={styles.badge}>
            <Sparkles size={12} color="#16a34a" />
            <Text style={styles.badgeText}>
              v{manifest.appVersion} (Build {manifest.versionCode})
            </Text>
          </View>

          <Text style={styles.title}>
            {isRequired ? 'Required Update Available' : 'New NuraCare Update'}
          </Text>
          <Text style={styles.subtitle}>
            {installedVersion
              ? `Installed: v${installedVersion} → Latest: v${manifest.appVersion}`
              : `Latest version: v${manifest.appVersion}`}
          </Text>

          <View style={styles.notesBox}>
            <Text style={styles.notesLabel}>What's New</Text>
            <Text style={styles.notesText}>{manifest.releaseNotes}</Text>
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <AlertCircle size={15} color="#dc2626" />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          ) : null}

          {downloading ? (
            <View style={styles.progressWrap}>
              <View style={styles.progressBg}>
                <View style={[styles.progressFill, { width: `${Math.round(progress * 100)}%` }]} />
              </View>
              <Text style={styles.progressText}>
                Preparing update… {Math.round(progress * 100)}%
              </Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={styles.updateBtn}
            onPress={handleUpdateNow}
            disabled={downloading}
          >
            {downloading ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <>
                <Download size={17} color="#ffffff" />
                <Text style={styles.updateBtnText}>
                  {error ? 'Retry Update' : 'Update Now'}
                </Text>
              </>
            )}
          </TouchableOpacity>

          {!isRequired ? (
            <TouchableOpacity style={styles.laterBtn} onPress={handleLater} disabled={downloading}>
              <Text style={styles.laterText}>Later</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(2, 6, 23, 0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#ffffff',
    borderRadius: 22,
    padding: 22,
    alignItems: 'center',
  },
  closeBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    padding: 6,
  },
  logoCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#16a34a',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  logoText: { color: '#ffffff', fontSize: 22, fontWeight: '800' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#dcfce7',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    marginBottom: 10,
  },
  badgeText: { color: '#15803d', fontSize: 12, fontWeight: '700' },
  title: { fontSize: 19, fontWeight: '800', color: '#0f172a', textAlign: 'center' },
  subtitle: { fontSize: 13, color: '#64748b', marginTop: 4, marginBottom: 14 },
  notesBox: {
    width: '100%',
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 14,
  },
  notesLabel: { fontSize: 11, fontWeight: '700', color: '#16a34a', textTransform: 'uppercase', marginBottom: 4 },
  notesText: { fontSize: 13, color: '#334155', lineHeight: 19 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    width: '100%',
    backgroundColor: '#fef2f2',
    padding: 10,
    borderRadius: 10,
    marginBottom: 12,
  },
  errorText: { flex: 1, fontSize: 12, color: '#dc2626' },
  progressWrap: { width: '100%', gap: 6, marginBottom: 12 },
  progressBg: { height: 6, borderRadius: 3, backgroundColor: '#e2e8f0', overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#16a34a' },
  progressText: { fontSize: 12, color: '#475569', textAlign: 'center' },
  updateBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#16a34a',
    paddingVertical: 14,
    borderRadius: 14,
  },
  updateBtnText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
  laterBtn: { paddingVertical: 10, marginTop: 6 },
  laterText: { color: '#64748b', fontSize: 14, fontWeight: '600' },
});
