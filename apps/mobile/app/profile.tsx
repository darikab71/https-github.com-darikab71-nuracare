import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  Platform,
  Image,
  ActivityIndicator,
  Share,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAuthStore, useWellnessStore } from '../src/store';
import { useProfile } from '../src/context/ProfileContext';
import { useAuth } from '../src/context/AuthContext';
import { clearProfile as clearProfileStorage } from '../src/storage/profileStorage';
import { useTheme } from '../src/context/ThemeContext';
import {
  User,
  ClipboardList,
  Watch,
  LogOut,
  ChevronRight,
  X,
  Plus,
  CheckCircle2,
  Circle,
  ArrowLeft,
  ShieldCheck,
  Heart,
  FileText,
  Activity,
  Sparkles,
  Calendar,
  Lock,
  Moon,
  Sun,
  Eye,
  Smartphone,
  Sliders,
  Leaf,
  Droplets,
  Volume2,
  Camera,
  Trash2,
  Mail,
  KeyRound,
  Download,
  AlertCircle,
} from 'lucide-react-native';
import {
  getAuthAccountSummary,
  validatePersonalInfo,
  validateEmailAddress,
  validatePasswordChange,
} from '@nuracare/shared';
import { TSOM_TYPES } from '../src/lib/ethiopianCalendar';
import ThemeSelectorModal from '../src/components/theme/ThemeSelectorModal';
import { useTour } from '../src/context/TourContext';
import { checkForAppUpdates } from '../src/services/versionCheck';
import * as Updates from 'expo-updates';
import Constants from 'expo-constants';

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, setUser } = useAuthStore();
  const { setScore } = useWellnessStore();
  const {
    profile,
    loading: profileLoading,
    saving: profileSaving,
    setProfile,
    clearProfile,
    uploadAvatar,
    removeAvatar,
  } = useProfile();
  const { user: authUser, signOut, updateEmail, updatePassword } = useAuth();
  const activeAuthUser = authUser || user;
  const accountSummary = getAuthAccountSummary(activeAuthUser);
  const {
    theme,
    isDark,
    themeMode,
    setThemeMode,
    activeTheme,
    floatingLeavesEnabled,
    calmWaterEnabled,
    toggleFloatingLeaves,
    toggleCalmWater,
  } = useTheme();
  const { startTour } = useTour();
  
  const [showThemeModal, setShowThemeModal] = useState(false);

  // Honest active profile without fabricated medical defaults
  const activeProfile = profile || {
    id: activeAuthUser?.id || '',
    name: accountSummary.fallbackName,
    username: null,
    phoneNumber: null,
    dateOfBirth: null,
    avatarUrl: null,
    country: null,
    city: null,
    age: null,
    conditions: [],
    medications: [],
    fastingMode: TSOM_TYPES.NONE,
    medicalNotes: '',
  };

  // Personal Information form state
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editDob, setEditDob] = useState('');
  const [editCountry, setEditCountry] = useState('');
  const [editCity, setEditCity] = useState('');
  const [personalMsg, setPersonalMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);

  // Account & Security form state
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [newEmailInput, setNewEmailInput] = useState('');
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [securityMsg, setSecurityMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [securityBusy, setSecurityBusy] = useState(false);

  useEffect(() => {
    setEditName(activeProfile.name || accountSummary.fallbackName || '');
    setEditUsername(activeProfile.username || '');
    setEditPhone(activeProfile.phoneNumber || '');
    setEditDob(activeProfile.dateOfBirth || '');
    setEditCountry(activeProfile.country || '');
    setEditCity(activeProfile.city || '');
  }, [
    profile?.id,
    profile?.name,
    profile?.username,
    profile?.phoneNumber,
    profile?.dateOfBirth,
    profile?.country,
    profile?.city,
  ]);

  const handleSavePersonalInfo = async () => {
    setPersonalMsg(null);
    const validation = validatePersonalInfo({
      name: editName,
      username: editUsername,
      phoneNumber: editPhone,
      dateOfBirth: editDob,
      country: editCountry,
      city: editCity,
    });
    if (!validation.valid) {
      const firstErr = Object.values(validation.errors)[0];
      setPersonalMsg({ type: 'error', text: firstErr });
      return;
    }
    try {
      await setProfile({
        name: editName.trim(),
        username: editUsername.trim() || null,
        phoneNumber: editPhone.trim() || null,
        dateOfBirth: editDob.trim() || null,
        country: editCountry.trim() || null,
        city: editCity.trim() || null,
      });
      setPersonalMsg({ type: 'success', text: 'Personal information saved.' });
    } catch (err: any) {
      setPersonalMsg({ type: 'error', text: err?.message || 'Unable to save personal information.' });
    }
  };

  const handlePickAvatar = async () => {
    if (accountSummary.isGuest) {
      Alert.alert('Sign In Required', 'Sign in with an account to upload a profile picture.');
      return;
    }
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission Required', 'Allow photo library access to choose a profile picture.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (!res.canceled && res.assets?.[0]) {
      setAvatarBusy(true);
      setPersonalMsg(null);
      try {
        await uploadAvatar(res.assets[0]);
        setPersonalMsg({ type: 'success', text: 'Profile picture updated.' });
      } catch (err: any) {
        setPersonalMsg({ type: 'error', text: err?.message || 'Failed to upload profile picture.' });
      } finally {
        setAvatarBusy(false);
      }
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarBusy(true);
    try {
      await removeAvatar();
      setPersonalMsg({ type: 'success', text: 'Profile picture removed.' });
    } catch (err: any) {
      setPersonalMsg({ type: 'error', text: err?.message || 'Unable to remove profile picture.' });
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleChangeEmail = async () => {
    setSecurityMsg(null);
    const err = validateEmailAddress(newEmailInput);
    if (err) {
      setSecurityMsg({ type: 'error', text: err });
      return;
    }
    setSecurityBusy(true);
    try {
      await updateEmail(newEmailInput);
      setSecurityMsg({
        type: 'success',
        text: 'Confirmation links sent. Check both your current and new email to complete the change.',
      });
      setShowEmailForm(false);
      setNewEmailInput('');
    } catch (e: any) {
      setSecurityMsg({ type: 'error', text: e?.message || 'Unable to update email.' });
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleChangePassword = async () => {
    setSecurityMsg(null);
    const err = validatePasswordChange(newPasswordInput, confirmPasswordInput);
    if (err) {
      setSecurityMsg({ type: 'error', text: err });
      return;
    }
    setSecurityBusy(true);
    try {
      await updatePassword(newPasswordInput);
      setSecurityMsg({ type: 'success', text: 'Password updated successfully.' });
      setShowPasswordForm(false);
      setNewPasswordInput('');
      setConfirmPasswordInput('');
    } catch (e: any) {
      setSecurityMsg({ type: 'error', text: e?.message || 'Unable to update password.' });
    } finally {
      setSecurityBusy(false);
    }
  };

  const handleExportData = async () => {
    const exportPayload = {
      exportedAt: new Date().toISOString(),
      account: {
        id: activeAuthUser?.id || null,
        email: accountSummary.email,
        emailVerified: accountSummary.emailVerified,
        provider: accountSummary.provider,
        createdAt: accountSummary.createdAt,
      },
      profile: activeProfile,
    };
    await Share.share({
      title: 'NuraCare Personal Data Export',
      message: JSON.stringify(exportPayload, null, 2),
    });
  };

  // Medication form state
  const [newMed, setNewMed] = useState('');
  // Conditions form state
  const [newCondition, setNewCondition] = useState('');
  const [showAddCondition, setShowAddCondition] = useState(false);

  const handleLogout = () => {
    Alert.alert('Sign Out', 'Are you sure you want to sign out of NuraCare?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          const uid = activeAuthUser?.id ? String(activeAuthUser.id) : null;
          clearProfile();
          clearProfileStorage(uid);
          setUser(null);
          setScore(100);
          try {
            if (signOut) await signOut();
          } catch {}
          router.replace('/(auth)/login');
        },
      },
    ]);
  };

  const addMed = async () => {
    if (newMed.trim()) {
      const rawMeds = activeProfile.medications || '';
      const meds = Array.isArray(rawMeds)
        ? rawMeds
        : rawMeds.split(',').map((s: string) => s.trim()).filter(Boolean);
      
      if (!meds.includes(newMed.trim())) {
        const updatedMeds = [...meds, newMed.trim()].join(', ');
        await setProfile({ medications: updatedMeds });
      }
      setNewMed('');
    }
  };

  const removeMed = async (med: string) => {
    const rawMeds = activeProfile.medications || '';
    const meds = Array.isArray(rawMeds)
      ? rawMeds
      : rawMeds.split(',').map((s: string) => s.trim()).filter(Boolean);
    
    const updatedMeds = meds.filter((m: string) => m !== med).join(', ');
    await setProfile({ medications: updatedMeds });
  };

  const addCondition = async () => {
    if (newCondition.trim()) {
      const conds = activeProfile.conditions || [];
      if (!conds.includes(newCondition.trim())) {
        await setProfile({ conditions: [...conds, newCondition.trim()] });
      }
      setNewCondition('');
      setShowAddCondition(false);
    }
  };

  const removeCondition = async (cond: string) => {
    const conds = activeProfile.conditions || [];
    await setProfile({ conditions: conds.filter((c: string) => c !== cond) });
  };

  const handleFastingChange = async (mode: string) => {
    await setProfile({ fastingMode: mode });
  };

  const handleManualUpdateCheck = async () => {
    if (!__DEV__ && Updates.isEnabled && Platform.OS !== 'web') {
      try {
        const ota = await Updates.checkForUpdateAsync();
        if (ota.isAvailable) {
          await Updates.fetchUpdateAsync();
          Alert.alert(
            'Update Downloaded',
            'A new over-the-air update for NuraCare is ready to apply.',
            [
              { text: 'Later', style: 'cancel' },
              {
                text: 'Restart Now',
                onPress: () => {
                  Updates.reloadAsync().catch(() => {});
                },
              },
            ]
          );
          return;
        }
      } catch {
        // Fall through to native APK version manifest check
      }
    }
    await checkForAppUpdates(true);
  };

  const rawMeds = activeProfile.medications || '';
  const medsList = Array.isArray(rawMeds)
    ? rawMeds
    : rawMeds.split(',').map((s: string) => s.trim()).filter(Boolean);

  const conditionsList = activeProfile.conditions || [];
  const displayName = activeProfile.name || accountSummary.fallbackName || 'NuraCare Member';
  const displayAge = activeProfile.age ? `${activeProfile.age} yrs` : 'Age not set';
  const initialLetter = displayName ? displayName[0].toUpperCase() : 'N';
  const memberSince = accountSummary.createdAt
    ? new Date(accountSummary.createdAt).toLocaleDateString()
    : 'Local Session';

  const themePills = [
    { id: 'system', label: 'System', icon: Smartphone },
    { id: 'dark', label: 'Dark', icon: Moon },
    { id: 'night', label: 'Night Vision', icon: Eye },
    { id: 'deep_night', label: 'Deep Midnight', icon: Sparkles },
    { id: 'light', label: 'Light', icon: Sun },
  ];

  return (
    <View style={[styles.outer, { backgroundColor: theme.background }]}>
      {/* Top Custom Navigation Header */}
      <View
        style={[
          styles.topNav,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            paddingTop: Math.max(insets.top, 16) + 8,
          },
        ]}
      >
        <TouchableOpacity
          style={[styles.backBtn, { backgroundColor: theme.surfaceElevated }]}
          onPress={() => router.back()}
          activeOpacity={0.7}
        >
          <ArrowLeft size={20} color={theme.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.topNavTitle, { color: theme.textPrimary }]}>My Health Profile</Text>
        <TouchableOpacity
          style={[styles.backBtn, { backgroundColor: theme.surfaceElevated }]}
          onPress={() => setShowThemeModal(true)}
          activeOpacity={0.7}
        >
          <Sliders size={18} color={theme.accent} />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.container}
        contentContainerStyle={[
          styles.contentContainer,
          { paddingBottom: Math.max(insets.bottom, 16) + 36 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* A. Account Overview Hero Card */}
        <View style={[styles.profileHeroCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.heroRow}>
            <TouchableOpacity onPress={handlePickAvatar} disabled={avatarBusy} activeOpacity={0.8}>
              {activeProfile.avatarUrl ? (
                <Image source={{ uri: activeProfile.avatarUrl }} style={styles.avatarImage} />
              ) : (
                <View style={[styles.avatarWrap, { backgroundColor: theme.accent }]}>
                  <Text style={styles.avatarText}>{initialLetter}</Text>
                </View>
              )}
              <View style={[styles.avatarEditBadge, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                {avatarBusy ? <ActivityIndicator size="small" color={theme.accent} /> : <Camera size={12} color={theme.accent} />}
              </View>
            </TouchableOpacity>

            <View style={styles.heroInfo}>
              <View style={styles.nameBadgeRow}>
                <Text style={[styles.userName, { color: theme.textPrimary }]} numberOfLines={1}>{displayName}</Text>
                <View
                  style={[
                    styles.verifiedBadge,
                    { backgroundColor: accountSummary.emailVerified ? theme.accentGlow : theme.surfaceElevated },
                  ]}
                >
                  {accountSummary.emailVerified ? (
                    <ShieldCheck size={13} color={theme.accent} />
                  ) : (
                    <AlertCircle size={13} color={theme.textSecondary} />
                  )}
                  <Text
                    style={[
                      styles.verifiedText,
                      { color: accountSummary.emailVerified ? theme.accent : theme.textSecondary },
                    ]}
                  >
                    {accountSummary.emailVerified ? 'Verified' : accountSummary.isGuest ? 'Guest Preview' : 'Unverified'}
                  </Text>
                </View>
              </View>
              {activeProfile.username ? (
                <Text style={[styles.userSubtitle, { color: theme.accent }]}>@{activeProfile.username}</Text>
              ) : null}
              <Text style={[styles.userSubtitle, { color: theme.textSecondary }]} numberOfLines={1}>
                {accountSummary.email || 'No account email (Guest Mode)'}
              </Text>
              <Text style={[styles.userSubtitle, { color: theme.textTertiary }]}>
                Member since {memberSince} • {displayAge}
              </Text>
              {activeProfile.avatarUrl ? (
                <TouchableOpacity onPress={handleRemoveAvatar} style={{ marginTop: 6 }}>
                  <Text style={{ fontSize: 12, color: theme.error, fontWeight: '600' }}>Remove photo</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </View>

        {/* B. Personal Information */}
        <View style={[styles.sectionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleWithIcon}>
              <User size={18} color={theme.accent} />
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Personal Information</Text>
            </View>
            {profileLoading ? <ActivityIndicator size="small" color={theme.accent} /> : null}
          </View>

          {personalMsg ? (
            <View
              style={[
                styles.feedbackBanner,
                { backgroundColor: personalMsg.type === 'success' ? theme.accentGlow : theme.errorBackground },
              ]}
            >
              <Text style={{ color: personalMsg.type === 'success' ? theme.accent : theme.error, fontSize: 13, fontWeight: '600' }}>
                {personalMsg.text}
              </Text>
            </View>
          ) : null}

          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Full Name *</Text>
          <TextInput
            style={[styles.fieldInput, { color: theme.textPrimary, backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle }]}
            value={editName}
            onChangeText={setEditName}
            placeholder="Your full name"
            placeholderTextColor={theme.textTertiary}
          />

          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Username</Text>
          <TextInput
            style={[styles.fieldInput, { color: theme.textPrimary, backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle }]}
            value={editUsername}
            onChangeText={setEditUsername}
            autoCapitalize="none"
            placeholder="e.g. abebe_wellness"
            placeholderTextColor={theme.textTertiary}
          />

          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Phone Number</Text>
          <TextInput
            style={[styles.fieldInput, { color: theme.textPrimary, backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle }]}
            value={editPhone}
            onChangeText={setEditPhone}
            keyboardType="phone-pad"
            placeholder="+251 9XX XXX XXX"
            placeholderTextColor={theme.textTertiary}
          />

          <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Date of Birth (YYYY-MM-DD)</Text>
          <TextInput
            style={[styles.fieldInput, { color: theme.textPrimary, backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle }]}
            value={editDob}
            onChangeText={setEditDob}
            placeholder="1995-05-20"
            placeholderTextColor={theme.textTertiary}
          />

          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>Country</Text>
              <TextInput
                style={[styles.fieldInput, { color: theme.textPrimary, backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle }]}
                value={editCountry}
                onChangeText={setEditCountry}
                placeholder="Ethiopia"
                placeholderTextColor={theme.textTertiary}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>City</Text>
              <TextInput
                style={[styles.fieldInput, { color: theme.textPrimary, backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle }]}
                value={editCity}
                onChangeText={setEditCity}
                placeholder="Addis Ababa"
                placeholderTextColor={theme.textTertiary}
              />
            </View>
          </View>

          <TouchableOpacity
            style={[styles.savePrimaryBtn, { backgroundColor: theme.accent, opacity: profileSaving ? 0.7 : 1 }]}
            onPress={handleSavePersonalInfo}
            disabled={profileSaving}
          >
            {profileSaving ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Text style={styles.savePrimaryBtnText}>Save Personal Information</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* C. Account & Security */}
        <View style={[styles.sectionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.sectionTitleWithIcon}>
            <Lock size={18} color={theme.accent} />
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Account & Security</Text>
          </View>

          {securityMsg ? (
            <View
              style={[
                styles.feedbackBanner,
                { backgroundColor: securityMsg.type === 'success' ? theme.accentGlow : theme.errorBackground },
              ]}
            >
              <Text style={{ color: securityMsg.type === 'success' ? theme.accent : theme.error, fontSize: 13, fontWeight: '600' }}>
                {securityMsg.text}
              </Text>
            </View>
          ) : null}

          <View style={styles.kvRow}>
            <Text style={[styles.kvLabel, { color: theme.textSecondary }]}>Email</Text>
            <Text style={[styles.kvValue, { color: theme.textPrimary }]}>{accountSummary.email || 'Guest Mode'}</Text>
          </View>
          <View style={styles.kvRow}>
            <Text style={[styles.kvLabel, { color: theme.textSecondary }]}>Verification</Text>
            <Text style={[styles.kvValue, { color: accountSummary.emailVerified ? theme.accent : theme.textSecondary }]}>
              {accountSummary.emailVerified ? 'Confirmed' : accountSummary.isGuest ? 'Guest (Not Authenticated)' : 'Pending Confirmation'}
            </Text>
          </View>
          <View style={styles.kvRow}>
            <Text style={[styles.kvLabel, { color: theme.textSecondary }]}>Login Provider</Text>
            <Text style={[styles.kvValue, { color: theme.textPrimary }]}>{accountSummary.provider}</Text>
          </View>
          <View style={styles.kvRow}>
            <Text style={[styles.kvLabel, { color: theme.textSecondary }]}>Account Created</Text>
            <Text style={[styles.kvValue, { color: theme.textPrimary }]}>{memberSince}</Text>
          </View>

          {accountSummary.canChangeEmail ? (
            <TouchableOpacity
              style={[styles.secActionRow, { borderColor: theme.borderSubtle }]}
              onPress={() => setShowEmailForm((v) => !v)}
            >
              <Mail size={16} color={theme.accent} />
              <Text style={[styles.secActionText, { color: theme.textPrimary }]}>Change Email Address</Text>
              <ChevronRight size={16} color={theme.textTertiary} />
            </TouchableOpacity>
          ) : null}

          {showEmailForm ? (
            <View style={{ gap: 8, marginTop: 8 }}>
              <TextInput
                style={[styles.fieldInput, { color: theme.textPrimary, backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle }]}
                value={newEmailInput}
                onChangeText={setNewEmailInput}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="Enter new email address"
                placeholderTextColor={theme.textTertiary}
              />
              <TouchableOpacity
                style={[styles.savePrimaryBtn, { backgroundColor: theme.accent }]}
                onPress={handleChangeEmail}
                disabled={securityBusy}
              >
                <Text style={styles.savePrimaryBtnText}>{securityBusy ? 'Sending…' : 'Send Email Confirmation'}</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          {accountSummary.canChangePassword ? (
            <TouchableOpacity
              style={[styles.secActionRow, { borderColor: theme.borderSubtle }]}
              onPress={() => setShowPasswordForm((v) => !v)}
            >
              <KeyRound size={16} color={theme.accent} />
              <Text style={[styles.secActionText, { color: theme.textPrimary }]}>Change Password</Text>
              <ChevronRight size={16} color={theme.textTertiary} />
            </TouchableOpacity>
          ) : null}

          {showPasswordForm ? (
            <View style={{ gap: 8, marginTop: 8 }}>
              <TextInput
                style={[styles.fieldInput, { color: theme.textPrimary, backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle }]}
                value={newPasswordInput}
                onChangeText={setNewPasswordInput}
                secureTextEntry
                placeholder="New password (min 8 chars)"
                placeholderTextColor={theme.textTertiary}
              />
              <TextInput
                style={[styles.fieldInput, { color: theme.textPrimary, backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle }]}
                value={confirmPasswordInput}
                onChangeText={setConfirmPasswordInput}
                secureTextEntry
                placeholder="Confirm new password"
                placeholderTextColor={theme.textTertiary}
              />
              <TouchableOpacity
                style={[styles.savePrimaryBtn, { backgroundColor: theme.accent }]}
                onPress={handleChangePassword}
                disabled={securityBusy}
              >
                <Text style={styles.savePrimaryBtnText}>{securityBusy ? 'Updating…' : 'Update Password'}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        {/* Appearance & Night Vision Section */}
        <View style={[styles.sectionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleWithIcon}>
              <Moon size={18} color={theme.accent} />
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Appearance & Night Vision</Text>
            </View>
            <TouchableOpacity 
              style={[styles.addSmallBtn, { backgroundColor: theme.accentGlow, borderColor: theme.accentSecondary + '40' }]}
              onPress={() => setShowThemeModal(true)}
              activeOpacity={0.7}
            >
              <Text style={[styles.addSmallBtnText, { color: theme.accent }]}>Customize</Text>
            </TouchableOpacity>
          </View>
          <Text style={[styles.sectionSubtitle, { color: theme.textSecondary }]}>
            Circadian-friendly dark and night themes reduce blue emission and eye strain.
          </Text>

          {/* Theme Mode Quick Switcher Pills */}
          <View style={styles.pillsRow}>
            {themePills.map((opt) => {
              const active = themeMode === opt.id;
              const IconComp = opt.icon;
              return (
                <TouchableOpacity
                  key={opt.id}
                  style={[
                    styles.themePill,
                    {
                      backgroundColor: active ? theme.accentDeep : theme.surfaceElevated,
                      borderColor: active ? theme.accent : theme.borderSubtle,
                    },
                  ]}
                  onPress={() => setThemeMode(opt.id as any)}
                  activeOpacity={0.8}
                >
                  <IconComp size={14} color={active ? theme.accent : theme.textSecondary} />
                  <Text
                    style={[
                      styles.themePillText,
                      {
                        color: active ? theme.accent : theme.textPrimary,
                        fontWeight: active ? '700' : '600',
                      },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Floating Leaves & Calm Water Ambience Controls */}
          <View style={[styles.pillsRow, { marginTop: 10 }]}>
            <TouchableOpacity
              style={[
                styles.themePill,
                {
                  backgroundColor: floatingLeavesEnabled ? theme.accentDeep : theme.surfaceElevated,
                  borderColor: floatingLeavesEnabled ? theme.accent : theme.borderSubtle,
                },
              ]}
              onPress={toggleFloatingLeaves}
              activeOpacity={0.8}
            >
              <Leaf size={14} color={floatingLeavesEnabled ? theme.accent : theme.textSecondary} />
              <Text
                style={[
                  styles.themePillText,
                  {
                    color: floatingLeavesEnabled ? theme.accent : theme.textPrimary,
                    fontWeight: floatingLeavesEnabled ? '700' : '600',
                  },
                ]}
              >
                Floating Leaves: {floatingLeavesEnabled ? 'ON' : 'OFF'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.themePill,
                {
                  backgroundColor: calmWaterEnabled ? theme.accentDeep : theme.surfaceElevated,
                  borderColor: calmWaterEnabled ? theme.accent : theme.borderSubtle,
                },
              ]}
              onPress={toggleCalmWater}
              activeOpacity={0.8}
            >
              {calmWaterEnabled ? (
                <Volume2 size={14} color={theme.accent} />
              ) : (
                <Droplets size={14} color={theme.textSecondary} />
              )}
              <Text
                style={[
                  styles.themePillText,
                  {
                    color: calmWaterEnabled ? theme.accent : theme.textPrimary,
                    fontWeight: calmWaterEnabled ? '700' : '600',
                  },
                ]}
              >
                Calm Water: {calmWaterEnabled ? 'ON' : 'OFF'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Health Conditions Section */}
        <View style={[styles.sectionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleWithIcon}>
              <Activity size={18} color={theme.accent} />
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Focus Conditions</Text>
            </View>
            <TouchableOpacity 
              style={[styles.addSmallBtn, { backgroundColor: theme.accentGlow, borderColor: theme.accentSecondary + '40' }]} 
              onPress={() => setShowAddCondition(!showAddCondition)}
              activeOpacity={0.7}
            >
              <Plus size={14} color={theme.accent} />
              <Text style={[styles.addSmallBtnText, { color: theme.accent }]}>Add</Text>
            </TouchableOpacity>
          </View>

          {showAddCondition && (
            <View style={styles.inputInlineRow}>
              <TextInput
                style={[
                  styles.inlineInput,
                  {
                    backgroundColor: theme.inputBackground,
                    borderColor: theme.inputBorder,
                    color: theme.inputText,
                  },
                ]}
                placeholder="e.g. Asthma, High Cholesterol..."
                placeholderTextColor={theme.placeholderText}
                value={newCondition}
                onChangeText={setNewCondition}
              />
              <TouchableOpacity
                style={[styles.inlineActionBtn, { backgroundColor: theme.accent }]}
                onPress={addCondition}
              >
                <Text style={styles.inlineActionBtnText}>Save</Text>
              </TouchableOpacity>
            </View>
          )}

          <View style={styles.tagsContainer}>
            {conditionsList.length > 0 ? (
              conditionsList.map((cond: string) => (
                <View
                  key={cond}
                  style={[
                    styles.conditionTag,
                    {
                      backgroundColor: theme.accentDeep,
                      borderColor: theme.accentSecondary + '50',
                    },
                  ]}
                >
                  <Text style={[styles.conditionTagText, { color: theme.textPrimary }]}>{cond}</Text>
                  <TouchableOpacity onPress={() => removeCondition(cond)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                    <X size={13} color={theme.accent} />
                  </TouchableOpacity>
                </View>
              ))
            ) : (
              <Text style={[styles.emptyStateText, { color: theme.textTertiary }]}>No specific conditions reported.</Text>
            )}
          </View>
        </View>

        {/* Health Records Vault Link */}
        <View style={[styles.sectionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.sectionTitleWithIcon}>
            <ClipboardList size={18} color={theme.accent} />
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Health Records</Text>
          </View>
          <TouchableOpacity 
            style={[styles.clickableCardRow, { backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle }]} 
            onPress={() => router.push('/records')}
            activeOpacity={0.7}
          >
            <View style={[styles.cardIconBox, { backgroundColor: theme.accentGlow }]}>
              <FileText size={20} color={theme.accent} />
            </View>
            <View style={styles.cardRowContent}>
              <Text style={[styles.cardRowTitle, { color: theme.textPrimary }]}>Your Historical Vault</Text>
              <Text style={[styles.cardRowSub, { color: theme.textSecondary }]}>Access clinical uploads, labs, and symptom logs</Text>
            </View>
            <ChevronRight size={18} color={theme.textTertiary} />
          </TouchableOpacity>
        </View>

        {/* Medications Management */}
        <View style={[styles.sectionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleWithIcon}>
              <Heart size={18} color={theme.accent} />
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Active Medications & Supplements</Text>
            </View>
          </View>

          <View style={styles.inputInlineRow}>
            <TextInput
              style={[
                styles.inlineInput,
                {
                  backgroundColor: theme.inputBackground,
                  borderColor: theme.inputBorder,
                  color: theme.inputText,
                },
              ]}
              placeholder="e.g. Metformin 500mg, Omega-3..."
              placeholderTextColor={theme.placeholderText}
              value={newMed}
              onChangeText={setNewMed}
            />
            <TouchableOpacity
              style={[styles.inlineActionBtn, { backgroundColor: theme.accent }]}
              onPress={addMed}
              activeOpacity={0.8}
            >
              <Plus size={16} color="#ffffff" />
            </TouchableOpacity>
          </View>

          <View style={styles.medsList}>
            {medsList.length > 0 ? (
              medsList.map((med: string) => (
                <View
                  key={med}
                  style={[
                    styles.medItemRow,
                    {
                      backgroundColor: theme.surfaceElevated,
                      borderColor: theme.borderSubtle,
                    },
                  ]}
                >
                  <View style={styles.medLeft}>
                    <View style={[styles.medDot, { backgroundColor: theme.accent }]} />
                    <Text style={[styles.medText, { color: theme.textPrimary }]}>{med}</Text>
                  </View>
                  <TouchableOpacity onPress={() => removeMed(med)} style={styles.medRemoveBtn}>
                    <X size={15} color={theme.textTertiary} />
                  </TouchableOpacity>
                </View>
              ))
            ) : (
              <Text style={[styles.emptyStateText, { color: theme.textTertiary }]}>No active medications tracked.</Text>
            )}
          </View>
        </View>

        {/* Circadian & Cultural Fasting Mode */}
        <View style={[styles.sectionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.sectionTitleWithIcon}>
            <Calendar size={18} color={theme.accent} />
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Cultural & Metabolic Fasting Mode</Text>
          </View>
          <Text style={[styles.sectionSubtitle, { color: theme.textSecondary }]}>
            Aligns Nura's meal timing, hydration prompts, and nutritional suggestions with your tradition.
          </Text>

          <View style={styles.radioGroup}>
            <TouchableOpacity
              style={[
                styles.radioOption,
                {
                  backgroundColor: activeProfile.fastingMode === TSOM_TYPES.ORTHODOX ? theme.accentDeep : theme.surfaceElevated,
                  borderColor: activeProfile.fastingMode === TSOM_TYPES.ORTHODOX ? theme.accent : theme.borderSubtle,
                },
              ]}
              onPress={() => handleFastingChange(TSOM_TYPES.ORTHODOX)}
              activeOpacity={0.8}
            >
              {activeProfile.fastingMode === TSOM_TYPES.ORTHODOX ? (
                <CheckCircle2 size={20} color={theme.accent} />
              ) : (
                <Circle size={20} color={theme.textTertiary} />
              )}
              <View style={styles.radioTextWrap}>
                <Text style={[styles.radioTitle, { color: theme.textPrimary }]}>Orthodox Christian (Tsom)</Text>
                <Text style={[styles.radioSub, { color: theme.textSecondary }]}>Periodic plant-based periods & daytime fasting intervals</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.radioOption,
                {
                  backgroundColor: activeProfile.fastingMode === TSOM_TYPES.ISLAMIC ? theme.accentDeep : theme.surfaceElevated,
                  borderColor: activeProfile.fastingMode === TSOM_TYPES.ISLAMIC ? theme.accent : theme.borderSubtle,
                },
              ]}
              onPress={() => handleFastingChange(TSOM_TYPES.ISLAMIC)}
              activeOpacity={0.8}
            >
              {activeProfile.fastingMode === TSOM_TYPES.ISLAMIC ? (
                <CheckCircle2 size={20} color={theme.accent} />
              ) : (
                <Circle size={20} color={theme.textTertiary} />
              )}
              <View style={styles.radioTextWrap}>
                <Text style={[styles.radioTitle, { color: theme.textPrimary }]}>Islamic Fasting (Ramadan / Sunnah)</Text>
                <Text style={[styles.radioSub, { color: theme.textSecondary }]}>Dawn-to-dusk intermittent hydration & meal windows</Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* Clinical Notes & AI Context */}
        <View style={[styles.sectionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.sectionTitleWithIcon}>
            <Sparkles size={18} color={theme.accent} />
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Clinical & AI Context</Text>
          </View>
          <View style={[styles.notesBox, { backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle }]}>
            <Text style={[styles.notesText, { color: theme.textSecondary }]}>
              {activeProfile.medicalNotes ||
                'No additional medical documents attached. Upload PDFs or lab summaries via the web portal or records vault.'}
            </Text>
          </View>
        </View>

        {/* App Version & Live Updates (PUBG Mobile style) */}
        <View style={[styles.sectionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleWithIcon}>
              <Sparkles size={18} color={theme.accent} />
              <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>App Version & Updates</Text>
            </View>
            <TouchableOpacity 
              style={[styles.addSmallBtn, { backgroundColor: theme.accentGlow, borderColor: theme.accentSecondary + '40' }]}
              onPress={handleManualUpdateCheck}
              activeOpacity={0.7}
            >
              <Text style={[styles.addSmallBtnText, { color: theme.accent }]}>Check Updates</Text>
            </TouchableOpacity>
          </View>
          <Text style={[styles.sectionSubtitle, { color: theme.textSecondary }]}>
            NuraCare v{Constants.nativeAppVersion || Constants.expoConfig?.version || '1.0.16'} (Build {Constants.nativeBuildVersion || Constants.expoConfig?.android?.versionCode || 19}) • Live OTA updates active
          </Text>
        </View>

        {/* Sovereign Privacy Vault Info */}
        <View style={[styles.privacyCard, { backgroundColor: theme.surfaceElevated, borderColor: theme.borderSubtle }]}>
          <View style={[styles.privacyIconWrap, { backgroundColor: theme.accentGlow }]}>
            <Lock size={18} color={theme.accent} />
          </View>
          <View style={styles.privacyTextWrap}>
            <Text style={[styles.privacyTitle, { color: theme.textPrimary }]}>Sovereign Data Protection</Text>
            <Text style={[styles.privacyDesc, { color: theme.textSecondary }]}>
              Your health telemetry is locally encrypted and never shared with third-party advertisers or insurers.
            </Text>
          </View>
        </View>

        {/* Replay Interactive App Tour */}
        <TouchableOpacity
          style={[styles.clickableCardRow, { backgroundColor: theme.surface, borderColor: theme.accent + '50', marginBottom: 14 }]}
          onPress={() => startTour(true)}
          activeOpacity={0.8}
        >
          <View style={[styles.cardIconBox, { backgroundColor: theme.accentGlow }]}>
            <Sparkles size={20} color={theme.accent} />
          </View>
          <View style={styles.cardRowContent}>
            <Text style={[styles.cardRowTitle, { color: theme.textPrimary }]}>Interactive App Tour</Text>
            <Text style={[styles.cardRowSub, { color: theme.textSecondary }]}>
              Take a fun animated walkthrough of every section
            </Text>
          </View>
          <ChevronRight size={18} color={theme.textTertiary} />
        </TouchableOpacity>

        {/* E. Privacy & Data Management */}
        <View style={[styles.sectionCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.sectionTitleWithIcon}>
            <ShieldCheck size={18} color={theme.accent} />
            <Text style={[styles.sectionTitle, { color: theme.textPrimary }]}>Privacy & Data Management</Text>
          </View>
          <TouchableOpacity style={[styles.secActionRow, { borderColor: theme.borderSubtle }]} onPress={handleExportData}>
            <Download size={16} color={theme.accent} />
            <Text style={[styles.secActionText, { color: theme.textPrimary }]}>Download Personal Data (JSON)</Text>
            <ChevronRight size={16} color={theme.textTertiary} />
          </TouchableOpacity>
          <TouchableOpacity style={[styles.secActionRow, { borderColor: theme.borderSubtle }]} onPress={() => router.push('/privacy-center')}>
            <Lock size={16} color={theme.accent} />
            <Text style={[styles.secActionText, { color: theme.textPrimary }]}>Privacy Center & Consent</Text>
            <ChevronRight size={16} color={theme.textTertiary} />
          </TouchableOpacity>
          <TouchableOpacity style={[styles.secActionRow, { borderColor: theme.borderSubtle }]} onPress={() => router.push('/delete-account')}>
            <Trash2 size={16} color={theme.error} />
            <Text style={[styles.secActionText, { color: theme.error }]}>Delete Account Permanently</Text>
            <ChevronRight size={16} color={theme.textTertiary} />
          </TouchableOpacity>
        </View>

        {/* Sign Out Button */}
        <TouchableOpacity
          style={[styles.logoutBtn, { backgroundColor: theme.errorBackground, borderColor: theme.error + '40' }]}
          onPress={handleLogout}
          activeOpacity={0.8}
        >
          <LogOut size={18} color={theme.error} />
          <Text style={[styles.logoutBtnText, { color: theme.error }]}>Sign Out of NuraCare</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Theme Selector Modal */}
      <ThemeSelectorModal
        visible={showThemeModal}
        onClose={() => setShowThemeModal(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    flex: 1,
  },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topNavTitle: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  container: {
    flex: 1,
  },
  contentContainer: {
    padding: 16,
    paddingBottom: 50,
  },

  // Hero Card
  profileHeroCard: {
    borderRadius: 20,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
  },
  heroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  avatarWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarImage: {
    width: 64,
    height: 64,
    borderRadius: 32,
  },
  avatarEditBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  feedbackBanner: {
    padding: 10,
    borderRadius: 10,
    marginBottom: 10,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginTop: 8,
    marginBottom: 4,
  },
  fieldInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  savePrimaryBtn: {
    marginTop: 14,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savePrimaryBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700',
  },
  kvRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  kvLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  kvValue: {
    fontSize: 13,
    fontWeight: '600',
  },
  secActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    borderTopWidth: 1,
    marginTop: 4,
  },
  secActionText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  avatarText: {
    fontSize: 26,
    fontWeight: '800',
    color: '#ffffff',
  },
  heroInfo: {
    flex: 1,
  },
  nameBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  userName: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
  },
  verifiedText: {
    fontSize: 11,
    fontWeight: '700',
  },
  userSubtitle: {
    fontSize: 13,
    marginTop: 4,
    fontWeight: '500',
  },

  // Section Cards
  sectionCard: {
    borderRadius: 18,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitleWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  sectionSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 12,
  },
  pillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  themePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  themePillText: {
    fontSize: 12,
  },
  addSmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  addSmallBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },

  // Inline Inputs
  inputInlineRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  inlineInput: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13.5,
  },
  inlineActionBtn: {
    paddingHorizontal: 14,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineActionBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '700',
  },

  // Tags
  tagsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  conditionTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  conditionTagText: {
    fontSize: 13,
    fontWeight: '600',
  },
  emptyStateText: {
    fontSize: 13,
    fontStyle: 'italic',
    paddingVertical: 4,
  },

  // Vault Row
  clickableCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 6,
  },
  cardIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  cardRowContent: {
    flex: 1,
  },
  cardRowTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  cardRowSub: {
    fontSize: 12,
    marginTop: 2,
  },

  // Meds
  medsList: {
    gap: 8,
  },
  medItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  medLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  medDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  medText: {
    fontSize: 13.5,
    fontWeight: '600',
    flex: 1,
  },
  medRemoveBtn: {
    padding: 4,
  },

  // Fasting Radio
  radioGroup: {
    gap: 10,
  },
  radioOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    gap: 12,
  },
  radioTextWrap: {
    flex: 1,
  },
  radioTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  radioSub: {
    fontSize: 12,
    marginTop: 2,
  },

  // Notes
  notesBox: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  notesText: {
    fontSize: 13,
    lineHeight: 19,
  },

  // Privacy Card
  privacyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    gap: 12,
    marginBottom: 20,
  },
  privacyIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  privacyTextWrap: {
    flex: 1,
  },
  privacyTitle: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  privacyDesc: {
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 2,
  },

  // Logout
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 30,
  },
  logoutBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
