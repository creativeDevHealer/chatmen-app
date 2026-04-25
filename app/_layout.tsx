import { DarkTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import { I18nManager, Text, TextInput } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import 'react-native-reanimated';

import { AppShellProvider } from '@/components/app-shell';
import { ChatIntentProvider } from '@/components/chat-intent-context';
import { KeyboardStatusProvider, useKeyboardStatus } from '@/components/keyboard-status-context';
import { PersonaProvider } from '@/components/persona-context';
import { RosterProfileProvider } from '@/components/roster-profile-context';
import { SessionProvider, useSession } from '@/components/session-context';
import { SubscriptionProvider, useSubscription } from '@/components/subscription-context';
import { Colors } from '@/constants/theme';
import { syncChatmenKeyboardAccess, syncChatmenKeyboardRuntimeConfig } from '@/utils/chatmen-keyboard';
import { supabase } from '@/utils/supabase';

void SplashScreen.preventAutoHideAsync();

configureGlobalTextRendering();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    'TalentFS-Light': require('../assets/fonts/TalentFS-Light.ttf'),
    'TalentFS-Regular': require('../assets/fonts/TalentFS-Regular.ttf'),
  });
  const appAssetsReady = fontsLoaded || !!fontError;

  const navigationTheme = {
    ...DarkTheme,
    colors: {
      ...DarkTheme.colors,
      background: Colors.dark.background,
      card: Colors.dark.card,
      border: Colors.dark.border,
      notification: Colors.dark.notification,
      primary: Colors.dark.tint,
      text: Colors.dark.text,
    },
  };

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={navigationTheme}>
        <SessionProvider>
          <KeyboardStatusProvider>
            <SubscriptionProvider>
              <ChatIntentProvider>
                <RosterProfileProvider>
                  <PersonaProvider>
                    <AppShellProvider>
                      <SplashVisibilityController appAssetsReady={appAssetsReady} />
                      <KeyboardRuntimeSync />
                      <RootGate />
                      <Stack screenOptions={{ headerShown: false }}>
                        <Stack.Screen name="keyboard-setup" />
                        <Stack.Screen name="auth/callback" />
                        <Stack.Screen name="sign-in" />
                        <Stack.Screen name="account" />
                        <Stack.Screen name="subscribe" />
                        <Stack.Screen name="(tabs)" />
                        <Stack.Screen name="new-chat" />
                        <Stack.Screen name="chat/[threadId]" />
                        <Stack.Screen name="roster-profile" />
                        <Stack.Screen name="roster-person/[personId]" />
                      </Stack>
                    </AppShellProvider>
                  </PersonaProvider>
                </RosterProfileProvider>
              </ChatIntentProvider>
            </SubscriptionProvider>
          </KeyboardStatusProvider>
        </SessionProvider>
        <StatusBar style="light" />
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}

function configureGlobalTextRendering() {
  if (!I18nManager.isRTL) {
    I18nManager.allowRTL(true);
    I18nManager.forceRTL(true);
  }

  const textComponent = Text as typeof Text & {
    defaultProps?: {
      allowFontScaling?: boolean;
    };
  };
  const textInputComponent = TextInput as typeof TextInput & {
    defaultProps?: {
      allowFontScaling?: boolean;
    };
  };

  textComponent.defaultProps = textComponent.defaultProps ?? {};
  textComponent.defaultProps.allowFontScaling = false;

  textInputComponent.defaultProps = textInputComponent.defaultProps ?? {};
  textInputComponent.defaultProps.allowFontScaling = false;
}

function SplashVisibilityController({ appAssetsReady }: { appAssetsReady: boolean }) {
  const segments = useSegments();
  const { isReady: isSessionReady } = useSession();
  const { isReady: isKeyboardReady } = useKeyboardStatus();
  const { isReady: isSubscriptionReady } = useSubscription();
  const hasHiddenSplashRef = useRef(false);
  const hasResolvedRoute = segments.length > 0;

  useEffect(() => {
    if (
      hasHiddenSplashRef.current ||
      !appAssetsReady ||
      !isSessionReady ||
      !isKeyboardReady ||
      !isSubscriptionReady ||
      !hasResolvedRoute
    ) {
      return;
    }

    hasHiddenSplashRef.current = true;

    const timeout = setTimeout(() => {
      void SplashScreen.hideAsync();
    }, 0);

    return () => {
      clearTimeout(timeout);
    };
  }, [appAssetsReady, hasResolvedRoute, isKeyboardReady, isSessionReady, isSubscriptionReady]);

  return null;
}

function RootGate() {
  const router = useRouter();
  const segments = useSegments();
  const { isReady: isSessionReady, user } = useSession();
  const {
    isReady: isKeyboardReady,
    requiresSetup,
    shouldShowSetupIntro,
  } = useKeyboardStatus();
  const { isReady: isSubscriptionReady } = useSubscription();
  const firstSegment = segments[0];
  const isKeyboardSetupRoute = firstSegment === 'keyboard-setup';
  const isSignInRoute = firstSegment === 'sign-in';
  const isAuthCallbackRoute = firstSegment === 'auth';
  const isSubscribeRoute = firstSegment === 'subscribe';
  const isReady = isSessionReady && isKeyboardReady && isSubscriptionReady;
  const shouldRouteToKeyboardSetup = requiresSetup || (!user && shouldShowSetupIntro);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    if (shouldRouteToKeyboardSetup) {
      if (!isKeyboardSetupRoute) {
        router.replace('/keyboard-setup');
      }

      return;
    }

    if (user) {
      if (isKeyboardSetupRoute || isSignInRoute || isAuthCallbackRoute || isSubscribeRoute) {
        router.replace('/(tabs)');
      }

      return;
    }

    if (isSignInRoute || isAuthCallbackRoute) {
      return;
    }

    router.replace('/sign-in');
  }, [
    isAuthCallbackRoute,
    isKeyboardSetupRoute,
    isKeyboardReady,
    isReady,
    isSessionReady,
    isSignInRoute,
    isSubscribeRoute,
    requiresSetup,
    router,
    shouldRouteToKeyboardSetup,
    shouldShowSetupIntro,
    user,
  ]);

  return null;
}

function KeyboardRuntimeSync() {
  const { user, isReady: isSessionReady } = useSession();
  const { isReady: isSubscriptionReady } = useSubscription();
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() || null;
  const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_KEY?.trim() || null;
  const modelFromEnv = process.env.EXPO_PUBLIC_GEMINI_MODEL?.trim() || 'gemini-3.1-pro-preview';

  useEffect(() => {
    if (!isSessionReady || !isSubscriptionReady) {
      void syncChatmenKeyboardRuntimeConfig(null).catch(() => {});
      void syncChatmenKeyboardAccess(false).catch(() => {});
      return;
    }

    const eligible = Boolean(user?.id);

    const push = (accessToken: string | null) => {
      void syncChatmenKeyboardRuntimeConfig(
        eligible && accessToken
          ? {
              accessToken,
              model: modelFromEnv,
              supabaseAnonKey,
              supabaseUrl,
            }
          : null
      ).catch(() => {});
      void syncChatmenKeyboardAccess(eligible && Boolean(accessToken)).catch(() => {});
    };

    if (!eligible) {
      push(null);
      return;
    }

    void supabase.auth
      .getSession()
      .then(({ data }) => push(data.session?.access_token ?? null))
      .catch(() => push(null));

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      push(session?.access_token ?? null);
    });

    return () => {
      subscription.subscription.unsubscribe();
    };
  }, [
    isSessionReady,
    isSubscriptionReady,
    modelFromEnv,
    supabaseAnonKey,
    supabaseUrl,
    user?.id,
  ]);

  return null;
}
