import 'react-native-gesture-handler';
import { View, Text, TouchableOpacity, Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Stack, router, useSegments } from 'expo-router';
import { useEffect, useState } from 'react';
import { useWellnessStore, useAuthStore } from '../src/store';
import { startBackgroundSyncLoop } from '../src/services/supabase/syncEngine';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { ProfileProvider, useProfile } from '../src/context/ProfileContext';
import { getProfile } from '../src/storage/profileStorage';

import * as SplashScreen from 'expo-splash-screen';
import * as Updates from 'expo-updates';
import Constants from 'expo-constants';
import { checkForAppUpdates, getInstalledBinaryVersion, UpdateCheckOutcome } from '../src/services/versionCheck';
import UpdatePromptModal from '../src/components/system/UpdatePromptModal';
import { useRemoteConfigStore } from '../src/store/remoteConfigStore';
import MaintenanceScreen from '../src/components/system/MaintenanceScreen';
import ForceUpdateScreen from '../src/components/system/ForceUpdateScreen';
import ConnectivityBanner from '../src/components/system/ConnectivityBanner';
import { analytics } from '../src/services/analytics';
import * as Notifications from 'expo-notifications';
import {
  initializeNotificationHandler,
  subscribeToPushTokenRefresh,
} from '../src/services/notifications/notificationScheduler';

initializeNotificationHandler();

SplashScreen.preventAutoHideAsync().catch(() => {});

// Silent OTA update check — checks, downloads, and stages new JS/asset bundles in background.
// The downloaded update is applied automatically on the next safe app restart.
async function checkOTAUpdate() {
  if (Platform.OS === 'web' || __DEV__) return;
  try {
    if (!Updates.isEnabled) return;
    const result = await Updates.checkForUpdateAsync();
    if (result.isAvailable) {
      await Updates.fetchUpdateAsync();
    }
  } catch {
    // Non-blocking — OTA network checks must never crash or delay app startup
  }
}



function InnerLayout() {
  const { theme } = useTheme();
  const { maybeStartFirstVisitTour } = useTour();
  const { user, loading: authLoading, oauthLoading } = useAuth();
  const { user: storeUser } = useAuthStore();
  const currentUser = user || storeUser;
  const { profile, loading: profileLoading } = useProfile();
  const { loadWellnessData } = useWellnessStore();
  const { config } = useRemoteConfigStore();
  const [isReady, setIsReady] = useState(false);
  const [updateOutcome, setUpdateOutcome] = useState<UpdateCheckOutcome | null>(null);
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const segments = useSegments();

  useEffect(() => {
    // Hard failsafe: ensure splash screen ALWAYS hides within 1.2s regardless of any async logic
    const splashFailsafe = setTimeout(() => {
      SplashScreen.hideAsync().catch(() => {});
    }, 1200);

    async function prepare() {
      try {
        // Run OTA check in parallel with app init — non-blocking
        checkOTAUpdate();
        useAuthStore.getState().loadUser();
        useRemoteConfigStore.getState().initialize();
        useRemoteConfigStore.getState().syncRemoteConfig();
        await loadWellnessData();
        startBackgroundSyncLoop();
        analytics.track('app_opened');
      } catch (e) {
        console.warn('Initialization error:', e);
      } finally {
        setIsReady(true);
        clearTimeout(splashFailsafe);
        await SplashScreen.hideAsync().catch(() => {});
        // Check for updates in the background without blocking UI
        setTimeout(() => {
          checkForAppUpdates(false).then((outcome) => {
            if (
              outcome?.manifest &&
              (outcome.evaluation.status === 'optional_update' || outcome.evaluation.status === 'required_update')
            ) {
              setUpdateOutcome(outcome);
              setShowUpdateModal(true);
            }
          });
        }, 3000);
      }
    }
    prepare();

    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const route = response?.notification?.request?.content?.data?.route;
      if (typeof route === 'string' && route.startsWith('/')) {
        router.push(route as any);
      } else {
        router.push('/notifications');
      }
    });

    return () => {
      clearTimeout(splashFailsafe);
      responseSub.remove();
    };
  }, []);

  useEffect(() => {
    if (!user?.id || String(user.id).startsWith('guest_')) return;
    return subscribeToPushTokenRefresh(user.id);
  }, [user?.id]);

  useEffect(() => {
    if (!isReady || authLoading || oauthLoading) return;

    const rootSegment = (segments as string[])[0];
    // If on the entry point / index route or OAuth callback, wait
    if (!rootSegment || rootSegment === 'index' || (rootSegment === 'auth' && (segments as string[])[1] === 'callback')) {
      return;
    }

    const inAuthGroup = rootSegment === '(auth)';
    const inOnboarding = rootSegment === '(auth)' && (segments as string[])[1] === 'onboarding';
    
    // Only redirect if unauthenticated and trying to access protected screens
    if (!currentUser) {
      if (!inAuthGroup) {
        router.replace('/(auth)/login');
      }
    } else {
      // User is authenticated or active guest
      const userProfile = getProfile();
      const hasCompletedOnboarding = !!userProfile?.onboardingCompleted;

      if (!hasCompletedOnboarding) {
        // Needs onboarding: redirect to step1 only if not already in onboarding flow
        if (!inOnboarding) {
          router.replace('/(auth)/onboarding/step1');
        }
      } else {
        // Already completed onboarding: redirect out of (auth) to main tabs
        if (inAuthGroup) {
          router.replace('/(tabs)');
        } else if (rootSegment === '(tabs)') {
          maybeStartFirstVisitTour();
        }
      }
    }
  }, [currentUser?.id, authLoading, isReady, segments]);

  // 1. Maintenance Mode check (server-driven kill switch / maintenance)
  if (config?.emergency?.maintenanceMode) {
    return (
      <MaintenanceScreen
        message={config.emergency.maintenanceMessage}
        estimatedMinutes={config.emergency.estimatedDowntimeMinutes}
      />
    );
  }

  // 2. Forced Update check (server-driven Level 3 update, never using hardcoded versionCode 18)
  const installedBinary = getInstalledBinaryVersion();
  const currentCode = installedBinary.versionCode;
  const minCode = config?.updateManifest?.minSupportedVersionCode || 1;
  const isOutdated =
    currentCode !== null &&
    (currentCode < minCode ||
      (config?.updateManifest?.updateRequired && currentCode < (config.updateManifest.latestVersionCode || 0)));

  if (isOutdated && config?.updateManifest) {
    return (
      <ForceUpdateScreen
        latestVersion={config.updateManifest.latestVersion}
        releaseNotes={config.updateManifest.releaseNotes}
        downloadUrl={config.updateManifest.downloadUrl}
        isRequired={true}
      />
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <ConnectivityBanner />
      <UpdatePromptModal
        visible={showUpdateModal}
        manifest={updateOutcome?.manifest || null}
        installedVersion={updateOutcome?.installed.appVersion || null}
        isRequired={Boolean(updateOutcome?.evaluation.isRequired)}
        onClose={() => setShowUpdateModal(false)}
      />
      <Stack screenOptions={{ contentStyle: { backgroundColor: theme.background }, headerShown: false }}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="profile" options={{ headerShown: false }} />
        <Stack.Screen name="chat" options={{ headerShown: false }} />
        <Stack.Screen name="devices" options={{ headerShown: false }} />
        <Stack.Screen name="records" options={{ headerShown: false }} />
        <Stack.Screen name="privacy-center" options={{ headerShown: false }} />
        <Stack.Screen name="consent-settings" options={{ headerShown: false }} />
        <Stack.Screen name="permissions-management" options={{ headerShown: false }} />
        <Stack.Screen name="delete-account" options={{ headerShown: false }} />
        <Stack.Screen name="legal" options={{ headerShown: false }} />
        <Stack.Screen name="notifications" options={{ headerShown: false }} />
        <Stack.Screen name="auth/callback" options={{ headerShown: false }} />
        <Stack.Screen name="discovery" options={{ headerShown: false }} />
        <Stack.Screen name="checkin-modal" options={{ presentation: 'modal', headerShown: false }} />
        <Stack.Screen name="subscription" options={{ presentation: 'modal', headerShown: false }} />
      </Stack>
      <AppTourOverlay />
    </View>
  );
}

import React, { Component } from 'react';
import FloatingNatureBackground from '../src/components/ambient/FloatingNatureBackground';
import { ThemeProvider, useTheme } from '../src/context/ThemeContext';
import { TourProvider, useTour } from '../src/context/TourContext';
import AppTourOverlay from '../src/components/onboarding/AppTourOverlay';

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: any) {
    console.warn('[AppErrorBoundary] Uncaught startup error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: '#ffffff' }}>
          <Text style={{ fontSize: 24, fontWeight: 'bold', color: '#166534', marginBottom: 12 }}>NuraCare</Text>
          <Text style={{ fontSize: 14, color: '#4b5563', textAlign: 'center', marginBottom: 16 }}>
            The app encountered a startup issue. Tap below to reload.
          </Text>
          {this.state.error?.message ? (
            <View style={{ backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fecaca', padding: 12, borderRadius: 8, marginBottom: 20, maxWidth: '90%' }}>
              <Text style={{ color: '#dc2626', fontSize: 12 }}>
                {this.state.error.message}
              </Text>
            </View>
          ) : null}
          <TouchableOpacity
            onPress={() => this.setState({ hasError: false, error: null })}
            style={{
              backgroundColor: '#16a34a',
              paddingHorizontal: 24,
              paddingVertical: 12,
              borderRadius: 12,
            }}
          >
            <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 15 }}>Reload App</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppErrorBoundary>
        <AuthProvider>
          <ProfileProvider>
            <ThemeProvider>
              <TourProvider>
                <FloatingNatureBackground showSoundToggle={false}>
                  <InnerLayout />
                </FloatingNatureBackground>
              </TourProvider>
            </ThemeProvider>
          </ProfileProvider>
        </AuthProvider>
      </AppErrorBoundary>
    </SafeAreaProvider>
  );
}

export function ErrorBoundary({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: '#ffffff' }}>
      <Text style={{ fontSize: 22, fontWeight: 'bold', color: '#166534', marginBottom: 12 }}>NuraCare</Text>
      <Text style={{ fontSize: 14, color: '#4b5563', textAlign: 'center', marginBottom: 16, lineHeight: 20 }}>
        The app encountered a startup issue. Tap the button below to reload cleanly.
      </Text>
      {error?.message ? (
        <View style={{ backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fecaca', padding: 12, borderRadius: 8, marginBottom: 20, maxWidth: '90%' }}>
          <Text style={{ color: '#dc2626', fontSize: 12, fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace' }}>
            {error.message}
          </Text>
        </View>
      ) : null}
      <TouchableOpacity
        onPress={retry}
        style={{
          backgroundColor: '#16a34a',
          paddingHorizontal: 24,
          paddingVertical: 12,
          borderRadius: 12,
          elevation: 2,
        }}
      >
        <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 15 }}>Reload App</Text>
      </TouchableOpacity>
    </View>
  );
}
