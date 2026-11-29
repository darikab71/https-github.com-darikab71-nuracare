import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Alert, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../src/context/ThemeContext';
import { ArrowLeft, Trash2, AlertTriangle, CheckCircle2 } from 'lucide-react-native';
import { useAuthStore } from '../src/store';
import { useProfile } from '../src/context/ProfileContext';
import { useAuth } from '../src/context/AuthContext';
import { clearProfile as clearProfileStorage } from '../src/storage/profileStorage';
import { paymentGateway } from '../src/services/payment/paymentGateway';

export default function DeleteAccountScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme, isDark } = useTheme();
  const { user, setUser } = useAuthStore();
  const { clearProfile } = useProfile();
  const { signOut } = useAuth();

  const [confirmText, setConfirmText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDeleteAccount = async () => {
    if (confirmText.trim().toLowerCase() !== 'delete') {
      Alert.alert('Verification required', 'Please type DELETE in capital letters to confirm.');
      return;
    }

    Alert.alert(
      'Permanent Account Deletion',
      'Are you absolutely sure? This action cannot be undone. All personal data, health records, recovery metrics, and AI conversations will be permanently purged.',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Permanently Erase', 
          style: 'destructive',
          onPress: async () => {
            setIsDeleting(true);
            try {
              const isCloudUser = Boolean(user && !String(user.id || '').startsWith('guest_'));
              if (isCloudUser) {
                const res = await paymentGateway.deleteAccount();
                if (!res.success) {
                  setIsDeleting(false);
                  Alert.alert('Deletion Failed', res.error || 'Unable to erase server account right now.');
                  return;
                }
              }

              clearProfile();
              clearProfileStorage();
              setUser(null);
              try {
                if (signOut) await signOut();
              } catch {}
              setIsDeleting(false);
              Alert.alert(
                'Account Deleted',
                'Your account and associated personal wellness data have been completely deleted.',
                [{ text: 'OK', onPress: () => router.replace('/(auth)/login') }]
              );
            } catch (err: any) {
              setIsDeleting(false);
              Alert.alert('Error', err?.message || 'Unable to complete deletion request. Please try again.');
            }
          }
        }
      ]
    );
  };

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: theme.background }]}
      contentContainerStyle={[
        styles.contentContainer,
        { paddingBottom: Math.max(insets.bottom, 16) + 36 },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* Top Bar */}
      <View
        style={[
          styles.topNav,
          {
            paddingTop: Math.max(insets.top, 16) + 10,
            backgroundColor: theme.surface,
            borderBottomColor: theme.border,
          },
        ]}
      >
        <TouchableOpacity
          style={[styles.backBtn, { backgroundColor: theme.surfaceElevated }]}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <ArrowLeft size={22} color={theme.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.topNavTitle, { color: theme.textPrimary }]}>Delete Account</Text>
        <View style={{ width: 44 }} />
      </View>

      <View
        style={[
          styles.warningBox,
          {
            backgroundColor: isDark ? '#7f1d1d25' : '#fef2f2',
            borderColor: isDark ? '#991b1b' : '#fee2e2',
          },
        ]}
      >
        <AlertTriangle size={32} color="#dc2626" style={{ marginBottom: 12 }} />
        <Text style={styles.warningTitle}>Irrevocable Data Erasure</Text>
        <Text style={[styles.warningDesc, { color: theme.textSecondary }]}>
          Under Ethiopia's Personal Data Protection Proclamation No. 1321/2024 and Google Play developer requirements, you have the absolute right to complete erasure of your personal data.
        </Text>
      </View>

      <View style={[styles.consequencesBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.consequencesTitle, { color: theme.textPrimary }]}>What will be deleted:</Text>
        {[
          'Personal health profile & religious fasting preferences',
          'All daily check-ins, sleep, and recovery logs',
          'Medication schedules and adherence history',
          'Encrypted AI consultation conversations with Nura',
          'Community challenge participations and badges'
        ].map((item, index) => (
          <View key={index} style={styles.consequenceRow}>
            <Trash2 size={16} color="#ef4444" />
            <Text style={[styles.consequenceText, { color: theme.textSecondary }]}>{item}</Text>
          </View>
        ))}
      </View>

      <View style={[styles.inputGroup, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <Text style={[styles.inputLabel, { color: theme.textPrimary }]}>
          Type <Text style={{ fontWeight: '800', color: '#dc2626' }}>DELETE</Text> to confirm:
        </Text>
        <TextInput
          style={[
            styles.textInput,
            {
              backgroundColor: theme.inputBackground,
              borderColor: theme.inputBorder,
              color: theme.inputText,
            },
          ]}
          value={confirmText}
          onChangeText={setConfirmText}
          placeholder="DELETE"
          placeholderTextColor={theme.placeholderText}
          autoCapitalize="characters"
        />
      </View>

      <TouchableOpacity
        style={[
          styles.deleteBtn,
          confirmText.trim().toLowerCase() !== 'delete' && { opacity: 0.5 },
        ]}
        onPress={handleDeleteAccount}
        disabled={confirmText.trim().toLowerCase() !== 'delete' || isDeleting}
        activeOpacity={0.8}
      >
        {isDeleting ? (
          <ActivityIndicator size="small" color="#ffffff" />
        ) : (
          <>
            <Trash2 size={18} color="#ffffff" />
            <Text style={styles.deleteBtnText}>Permanently Delete My Account</Text>
          </>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  contentContainer: { paddingBottom: 40 },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 16,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topNavTitle: { fontSize: 18, fontWeight: '800' },
  warningBox: {
    margin: 16,
    padding: 20,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
  },
  warningTitle: { fontSize: 18, fontWeight: '800', color: '#dc2626', marginBottom: 6 },
  warningDesc: { fontSize: 13, textAlign: 'center', lineHeight: 18 },
  consequencesBox: {
    marginHorizontal: 16,
    padding: 18,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 16,
  },
  consequencesTitle: { fontSize: 15, fontWeight: '700', marginBottom: 12 },
  consequenceRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  consequenceText: { fontSize: 13, flex: 1, lineHeight: 18 },
  inputGroup: {
    marginHorizontal: 16,
    padding: 18,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 20,
  },
  inputLabel: { fontSize: 14, fontWeight: '600', marginBottom: 10 },
  textInput: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 16,
    fontWeight: '700',
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#dc2626',
    marginHorizontal: 16,
    height: 52,
    borderRadius: 14,
  },
  deleteBtnText: { color: '#ffffff', fontSize: 15, fontWeight: '700' },
});
