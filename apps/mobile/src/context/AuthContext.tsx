import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { isSupabaseConfigured, supabase } from '../services/supabase/client';
import { completeSupabaseOAuthCallback, OAuthFlowError } from '../services/auth/oauthCallback';
import { useAuthStore } from '../store';

WebBrowser.maybeCompleteAuthSession();

type AuthContextType = {
  user: any;
  loading: boolean;
  oauthLoading: boolean;
  isGuest: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signInWithEmail: (email: string, pass: string) => Promise<any>;
  signUpWithEmail: (email: string, pass: string, name: string) => Promise<any>;
  signInWithGoogle: () => Promise<any>;
  updateEmail: (newEmail: string) => Promise<any>;
  updatePassword: (newPassword: string) => Promise<any>;
  refreshUser: () => Promise<any>;
  signOut: () => Promise<void>;
  setGuestUser: (guest: any) => void;
};

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

function syncUserToStore(sessionUser: any | null) {
  const { setUser } = useAuthStore.getState();
  if (!sessionUser) {
    setUser(null);
    return;
  }
  setUser({
    id: sessionUser.id,
    name: sessionUser.user_metadata?.full_name || sessionUser.user_metadata?.name || sessionUser.email?.split('@')[0],
  });
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const oauthInFlightRef = useRef(false);
  const handledCallbackUrlsRef = useRef<Set<string>>(new Set());

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const processCallbackUrl = useCallback(async (url: string) => {
    if (!url || handledCallbackUrlsRef.current.has(url)) {
      return null;
    }
    if (!url.includes('auth/callback') && !url.includes('code=') && !url.includes('access_token=') && !url.includes('error=')) {
      return null;
    }
    handledCallbackUrlsRef.current.add(url);
    const session = await completeSupabaseOAuthCallback(url, supabase);
    if (session?.user) {
      setUser(session.user);
      syncUserToStore(session.user);
      setAuthError(null);
    }
    return session;
  }, []);

  useEffect(() => {
    let mounted = true;

    supabase.auth
      .getSession()
      .then(({ data: { session }, error }) => {
        if (!mounted) return;
        if (error) {
          console.warn('Supabase getSession failed:', error.message);
        }
        const sessionUser = session?.user ?? null;
        setUser(sessionUser);
        syncUserToStore(sessionUser);
        setLoading(false);
      })
      .catch((err) => {
        if (!mounted) return;
        console.warn('Supabase getSession threw:', err);
        setUser(null);
        syncUserToStore(null);
        setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      const sessionUser = session?.user ?? null;
      setUser(sessionUser);
      syncUserToStore(sessionUser);
      setLoading(false);
    });

    const linkingSub = Linking.addEventListener('url', async ({ url }) => {
      try {
        await processCallbackUrl(url);
      } catch (err: any) {
        const message = err?.message || 'Google authentication callback failed.';
        setAuthError(message);
      }
    });

    Linking.getInitialURL()
      .then((initialUrl) => {
        if (initialUrl) {
          return processCallbackUrl(initialUrl);
        }
        return null;
      })
      .catch((err) => {
        console.warn('Failed to process initial OAuth URL:', err);
      });

    return () => {
      mounted = false;
      subscription.unsubscribe();
      linkingSub.remove();
    };
  }, [processCallbackUrl]);

  const signUpWithEmail = async (email: string, password: string, name: string) => {
    setAuthError(null);
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: name,
        },
      },
    });
    if (error) {
      if (error.message.toLowerCase().includes('rate limit')) {
        throw new Error('Too many signup attempts. Please try again later or log in.');
      }
      throw error;
    }
    if (data?.user?.identities?.length === 0) {
      throw new Error('This email is already registered. Please log in.');
    }
    return data;
  };

  const signInWithEmail = async (email: string, password: string) => {
    setAuthError(null);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  };

  const signInWithGoogle = async () => {
    if (oauthInFlightRef.current) {
      return null;
    }

    if (!isSupabaseConfigured) {
      const err = new OAuthFlowError(
        'unconfigured',
        'Supabase authentication is not configured for this build.'
      );
      setAuthError(err.message);
      throw err;
    }

    oauthInFlightRef.current = true;
    setOauthLoading(true);
    setAuthError(null);

    try {
      const redirectUrl = Linking.createURL('auth/callback');
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirectUrl,
          skipBrowserRedirect: true,
        },
      });

      if (error) {
        throw new OAuthFlowError('network', error.message || 'Unable to start Google Sign-In.');
      }

      if (!data?.url) {
        throw new OAuthFlowError('invalid_callback', 'No authentication URL was returned by Supabase.');
      }

      const res = await WebBrowser.openAuthSessionAsync(data.url, redirectUrl);

      if (res.type === 'cancel' || res.type === 'dismiss') {
        throw new OAuthFlowError('cancelled', 'Google Sign-In was cancelled.');
      }

      if (res.type !== 'success' || !res.url) {
        throw new OAuthFlowError('invalid_callback', 'Authentication did not complete.');
      }

      const session = await processCallbackUrl(res.url);
      if (!session) {
        // Fallback: check if the Linking listener already processed the exact URL
        const { data: verified } = await supabase.auth.getSession();
        if (!verified?.session) {
          throw new OAuthFlowError('invalid_callback', 'Could not verify authenticated session.');
        }
        return verified.session;
      }

      return session;
    } catch (err: any) {
      const message = err?.message || 'Google Sign-In failed.';
      setAuthError(message);
      throw err;
    } finally {
      oauthInFlightRef.current = false;
      setOauthLoading(false);
    }
  };

  const updateEmail = async (newEmail: string) => {
    if (!isSupabaseConfigured) {
      throw new Error('Supabase authentication is not configured.');
    }
    const { data, error } = await supabase.auth.updateUser({ email: newEmail.trim() });
    if (error) throw new Error(error.message);
    if (data?.user) {
      setUser(data.user);
      syncUserToStore(data.user);
    }
    return data;
  };

  const updatePassword = async (newPassword: string) => {
    if (!isSupabaseConfigured) {
      throw new Error('Supabase authentication is not configured.');
    }
    const { data, error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw new Error(error.message);
    return data;
  };

  const refreshUser = async () => {
    if (!isSupabaseConfigured) return null;
    const { data, error } = await supabase.auth.getUser();
    if (error) throw new Error(error.message);
    if (data?.user) {
      setUser(data.user);
      syncUserToStore(data.user);
    }
    return data?.user ?? null;
  };

  const signOut = async () => {
    setAuthError(null);
    if (user?.id && String(user.id).startsWith('guest_')) {
      setUser(null);
      syncUserToStore(null);
      return;
    }
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error('Error signing out:', error);
      throw error;
    }
    setUser(null);
    syncUserToStore(null);
  };

  const setGuestUser = (guest: any) => {
    if (!guest?.id || !String(guest.id).startsWith('guest_')) {
      throw new Error('Guest user ID must be explicitly prefixed with guest_');
    }
    setAuthError(null);
    setUser(guest);
    useAuthStore.getState().setUser({
      id: guest.id,
      name: guest.name || 'Guest Explorer',
      fastingMode: guest.fastingMode,
    });
  };

  const isGuest = Boolean(user?.id && String(user.id).startsWith('guest_'));

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        oauthLoading,
        isGuest,
        authError,
        clearAuthError,
        signUpWithEmail,
        signInWithEmail,
        signInWithGoogle,
        updateEmail,
        updatePassword,
        refreshUser,
        signOut,
        setGuestUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
