import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Session } from '@supabase/supabase-js';
import * as AuthSession from 'expo-auth-session';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import {
  getChatmenKeyboardProxyConfig,
  syncChatmenKeyboardProxyConfig,
} from '@/utils/chatmen-keyboard';
import { UserProfile, ensureProfileForUser, getProfileDisplayName } from '@/utils/profiles';
import { supabase } from '@/utils/supabase';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? null;
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? null;

const HAS_ACCOUNT_STORAGE_KEY = '@chatmen/has-account';

export type SessionUser = {
  id: string;
  name: string;
  email: string;
};

type SessionContextValue = {
  hasAccount: boolean;
  isReady: boolean;
  profile: UserProfile | null;
  signIn: (email: string, password: string) => Promise<void>;
  signInWithProvider: (provider: 'google' | 'apple') => Promise<void>;
  signOut: () => Promise<void>;
  signUp: (
    name: string,
    email: string,
    password: string
  ) => Promise<{ requiresEmailConfirmation: boolean }>;
  user: SessionUser | null;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: PropsWithChildren) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [hasAccount, setHasAccount] = useState(readHasAccountFlag());
  const [isReady, setIsReady] = useState(false);
  const syncRequestId = useRef(0);

  const syncSession = useCallback(async (session: Session | null) => {
    const requestId = syncRequestId.current + 1;
    syncRequestId.current = requestId;

    syncChatmenKeyboardProxyConfig(
      supabaseUrl,
      session?.access_token ?? null,
      typeof session?.expires_at === 'number' ? session.expires_at * 1000 : null,
      session?.refresh_token ?? null,
      supabasePublishableKey,
    )
      .then(() => {
        console.log(
          '[chatmen] proxy config synced',
          Boolean(supabaseUrl),
          Boolean(session?.access_token),
          Boolean(session?.refresh_token),
        );
      })
      .catch((error) => {
        // Native module may be missing in dev clients; ignore — falls back to in-app paths.
        console.warn('[chatmen] proxy config sync failed', error);
      });

    if (!session?.user) {
      if (requestId !== syncRequestId.current) {
        return;
      }

      setUser(null);
      setProfile(null);
      return;
    }

    let nextProfile: UserProfile | null = null;

    try {
      nextProfile = await ensureProfileForUser(session.user);
    } catch {
      nextProfile = null;
    }

    if (requestId !== syncRequestId.current) {
      return;
    }

    writeHasAccountFlag(true);
    setHasAccount(true);
    setProfile(nextProfile);
    setUser({
      email: session.user.email ?? nextProfile?.email ?? '',
      id: session.user.id,
      name: getProfileDisplayName(session.user, nextProfile),
    });
  }, []);

  useEffect(() => {
    let active = true;

    async function bootstrapAuth() {
      try {
        // The keyboard extension may have refreshed tokens itself while the
        // host was closed (because keyboards can't wake the host). When that
        // happens, the refresh_token in our AsyncStorage is now invalidated —
        // using it would 400 from Supabase and sign the user out. Adopt the
        // keyboard's tokens via setSession before our own getSession path.
        try {
          const shared = await getChatmenKeyboardProxyConfig();
          if (shared && shared.accessToken && shared.refreshToken) {
            const sharedNewerThanCached = await isSharedSessionNewer(shared.expiresAtMs);
            if (sharedNewerThanCached) {
              await supabase.auth.setSession({
                access_token: shared.accessToken,
                refresh_token: shared.refreshToken,
              });
            }
          }
        } catch (error) {
          console.warn('[chatmen] bootstrap adopt-shared failed', error);
        }

        const {
          data: { session },
        } = await supabase.auth.getSession();

        let activeSession = session;

        // If the cached access_token is expired or about to expire, refresh
        // before syncing to the keyboard extension — otherwise the keyboard
        // gets handed a stale Bearer and 401s on first use.
        if (session?.expires_at) {
          const expiresMs = session.expires_at * 1000;
          if (expiresMs - Date.now() < 60_000) {
            try {
              const { data, error } = await supabase.auth.refreshSession();
              if (!error && data.session) {
                activeSession = data.session;
              }
            } catch (error) {
              console.warn('[chatmen] bootstrap refresh failed', error);
            }
          }
        }

        await syncSession(activeSession);
      } finally {
        if (active) {
          setIsReady(true);
        }
      }
    }

    void bootstrapAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      void syncSession(session);
    });

    return () => {
      active = false;
      syncRequestId.current += 1;
      subscription.unsubscribe();
    };
  }, [syncSession]);

  const signUp = useCallback(async (name: string, email: string, password: string) => {
    const normalizedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedPassword = password.trim();

    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password: normalizedPassword,
      options: {
        data: {
          name: normalizedName,
        },
      },
    });

    if (error) {
      throw new Error(error.message);
    }

    writeHasAccountFlag(true);
    setHasAccount(true);

    if (data.session) {
      await syncSession(data.session);
    }

    return {
      requiresEmailConfirmation: !data.session,
    };
  }, [syncSession]);

  const signIn = useCallback(async (email: string, password: string) => {
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedPassword = password.trim();

    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password: normalizedPassword,
    });

    if (error) {
      throw new Error(error.message);
    }

    writeHasAccountFlag(true);
    setHasAccount(true);
    await syncSession(data.session);
  }, [syncSession]);

  const signInWithProvider = useCallback(
    async (provider: 'google' | 'apple') => {
      if (Platform.OS === 'web') {
        const { error } = await supabase.auth.signInWithOAuth({
          provider,
          options: {
            redirectTo: globalThis.location?.origin,
          },
        });

        if (error) {
          throw new Error(error.message);
        }

        return;
      }

      const redirectTo = AuthSession.makeRedirectUri({
        native: 'chatmen://auth/callback',
      });

      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo,
          skipBrowserRedirect: true,
        },
      });

      if (error || !data?.url) {
        throw new Error(error?.message ?? 'Unable to start sign in.');
      }

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);

      if (result.type !== 'success' || !('url' in result)) {
        throw new Error('Sign in was cancelled.');
      }

      const resultUrl = new URL(result.url);
      const searchParams = resultUrl.searchParams;
      const hashParams = new URLSearchParams(resultUrl.hash.replace('#', ''));
      const code = searchParams.get('code') ?? hashParams.get('code');

      if (code) {
        const { data: sessionData, error: exchangeError } =
          await supabase.auth.exchangeCodeForSession(code);

        if (exchangeError) {
          throw new Error(exchangeError.message);
        }

        await syncSession(sessionData.session);
        return;
      }

      const accessToken =
        searchParams.get('access_token') ?? hashParams.get('access_token');
      const refreshToken =
        searchParams.get('refresh_token') ?? hashParams.get('refresh_token');

      if (accessToken && refreshToken) {
        const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });

        if (sessionError) {
          throw new Error(sessionError.message);
        }

        await syncSession(sessionData.session);
        return;
      }

      throw new Error('Unable to complete sign in.');
    },
    [syncSession]
  );

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();

    if (error) {
      throw new Error(error.message);
    }

    syncRequestId.current += 1;
    setUser(null);
    setProfile(null);
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({
      hasAccount,
      isReady,
      profile,
      signIn,
      signInWithProvider,
      signOut,
      signUp,
      user,
    }),
    [hasAccount, isReady, profile, signIn, signInWithProvider, signOut, signUp, user]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);

  if (!context) {
    throw new Error('useSession must be used inside SessionProvider');
  }

  return context;
}

function readHasAccountFlag() {
  try {
    return globalThis.localStorage?.getItem(HAS_ACCOUNT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeHasAccountFlag(value: boolean) {
  try {
    globalThis.localStorage?.setItem(HAS_ACCOUNT_STORAGE_KEY, value ? '1' : '0');
  } catch {
    // Ignore local storage write failures and let auth session state drive the UI.
  }
}

/**
 * True when the access-token expiry the keyboard wrote into shared storage is
 * later than what's currently in supabase-js's AsyncStorage — meaning the
 * keyboard refreshed while the host was closed and we should adopt its tokens
 * before supabase-js tries (and fails) to use the now-rotated refresh_token.
 */
async function isSharedSessionNewer(sharedExpiresAtMs: number): Promise<boolean> {
  if (!sharedExpiresAtMs || sharedExpiresAtMs <= 0) {
    return false;
  }
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      return true;
    }
    const cachedExpiresMs =
      typeof session.expires_at === 'number' ? session.expires_at * 1000 : 0;
    // Strictly newer — equal timestamps mean the same session, no need to
    // call setSession and incur an extra AsyncStorage write.
    return sharedExpiresAtMs > cachedExpiresMs;
  } catch {
    return false;
  }
}
