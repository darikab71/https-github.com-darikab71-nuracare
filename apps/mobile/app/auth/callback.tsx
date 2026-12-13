import React, { useEffect } from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '../../src/context/AuthContext';

/**
 * Explicit deep-link landing route for `nuracare://auth/callback`.
 * Waits for AuthContext to finish PKCE code exchange before routing.
 */
export default function AuthCallbackScreen() {
  const router = useRouter();
  const { user, loading, oauthLoading, authError } = useAuth();

  useEffect(() => {
    if (loading || oauthLoading) return;
    if (!user && authError) {
      const timer = setTimeout(() => {
        router.replace('/(auth)/login');
      }, 1500);
      return () => clearTimeout(timer);
    }
    if (!user) {
      router.replace('/(auth)/login');
    }
  }, [user, loading, oauthLoading, authError, router]);

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color="#16a34a" />
      <Text style={styles.title}>
        {authError ? 'Sign-in interrupted' : 'Completing sign-in…'}
      </Text>
      {authError ? <Text style={styles.error}>{authError}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f8fafc',
    padding: 24,
  },
  title: {
    marginTop: 16,
    fontSize: 16,
    fontWeight: '600',
    color: '#0f172a',
  },
  error: {
    marginTop: 8,
    fontSize: 13,
    color: '#dc2626',
    textAlign: 'center',
  },
});
