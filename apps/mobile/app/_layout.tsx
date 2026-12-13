import 'react-native-gesture-handler';
import * as Notifications from 'expo-notifications';
import { Stack, router, useSegments } from 'expo-router';
import { useEffect, useState } from 'react';
import { useWellnessStore, useAuthStore } from '../src/store';
import { startBackgroundSyncLoop } from '../src/services/supabase/syncEngine';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { ProfileProvider, useProfile } from '../src/context/ProfileContext';
import {
  initializeNotificationHandler,
  subscribeToPushTokenRefresh,
} from '../src/services/notifications/notificationScheduler';

initializeNotificationHandler();

function InnerLayout() {
  const { user, loading: authLoading, oauthLoading } = useAuth();
  const { user: storeUser } = useAuthStore();
  const currentUser = user || storeUser;
  const { profile, loading: profileLoading } = useProfile();
  const { loadWellnessData } = useWellnessStore();
  const [isReady, setIsReady] = useState(false);
  const segments = useSegments();

  useEffect(() => {
    loadWellnessData();
    startBackgroundSyncLoop();
    setIsReady(true);

    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      const route = response?.notification?.request?.content?.data?.route;
      if (typeof route === 'string' && route.startsWith('/')) {
        router.push(route as any);
      } else {
        router.push('/notifications');
      }
    });

    return () => responseSub.remove();
  }, []);

  useEffect(() => {
    if (!user?.id || String(user.id).startsWith('guest_')) return;
    return subscribeToPushTokenRefresh(user.id);
  }, [user?.id]);

  useEffect(() => {
    if (!isReady || authLoading || oauthLoading) return;

    const inAuthGroup = segments[0] === '(auth)';
    const inOAuthCallback = segments[0] === 'auth' && (segments as string[])[1] === 'callback';
    const isGuest = Boolean(currentUser?.id && String(currentUser.id).startsWith('guest_'));
    
    if (!currentUser && !inAuthGroup && !inOAuthCallback) {
      // Redirect to login
      router.replace('/(auth)/login');
    } else if (currentUser) {
      if (isGuest) {
        if (inAuthGroup || inOAuthCallback) {
          router.replace('/(tabs)');
        }
        return;
      }

      if (profileLoading) return;
      if (profile?._fetchError) {
        if (inAuthGroup || inOAuthCallback) {
          router.replace('/(tabs)');
        }
        return;
      }
      
      const needsOnboarding = Boolean(
        !profile ||
        profile._needsOnboarding ||
        !profile.name ||
        (Array.isArray(profile.conditions) === false && !profile.age)
      );
      
      if (needsOnboarding && (segments as any)[1] !== 'onboarding') {
        router.replace('/(auth)/onboarding/step1');
      } else if (!needsOnboarding && (inAuthGroup || inOAuthCallback)) {
        // Redirect away from login/onboarding/callback if already signed in and setup
        router.replace('/(tabs)');
      }
    }
  }, [currentUser, profile, authLoading, oauthLoading, profileLoading, segments, isReady]);

  return (
    <Stack>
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
      <Stack.Screen name="checkin-modal" options={{ presentation: 'modal', headerShown: false }} />
      <Stack.Screen name="subscription" options={{ presentation: 'modal', headerShown: false }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <ProfileProvider>
        <InnerLayout />
      </ProfileProvider>
    </AuthProvider>
  );
}
