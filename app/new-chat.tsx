import { Stack, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { usePersona } from '@/components/persona-context';
import { useSession } from '@/components/session-context';
import { ScalePressable } from '@/components/ui/scale-pressable';
import { Fonts, Palette } from '@/constants/theme';
import { createChatThreadWithGreeting } from '@/utils/chat-service';
import { useResponsiveMetrics } from '@/utils/responsive';

export default function NewChatRoute() {
  const router = useRouter();
  const { activePersonaLabel } = usePersona();
  const { user } = useSession();
  const ui = useResponsiveMetrics();
  const styles = getStyles(ui.scale, ui.vertical);
  const didStart = useRef(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const bootstrapThread = useCallback(async () => {
    if (!user) {
      return;
    }

    setErrorMessage(null);

    try {
      const thread = await createChatThreadWithGreeting({
        activePersonaLabel,
        source: 'manual',
        userId: user.id,
        userName: user.name,
      });

      router.replace({
        pathname: '/chat/[threadId]',
        params: { threadId: thread.id },
      });
    } catch (error) {
      didStart.current = false;
      setErrorMessage(getErrorMessage(error));
    }
  }, [activePersonaLabel, router, user]);

  useEffect(() => {
    if (!user || didStart.current) {
      return;
    }

    didStart.current = true;

    void bootstrapThread();
  }, [activePersonaLabel, bootstrapThread, user]);

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.centerWrap}>
          <ActivityIndicator color={Palette.accent} size="small" />
          <Text style={styles.title}>פותח צ׳אט חדש...</Text>
          {errorMessage ? (
            <>
              <Text style={styles.errorText}>{errorMessage}</Text>
              <ScalePressable onPress={() => void bootstrapThread()} style={styles.retryButton}>
                <Text style={styles.retryText}>לנסות שוב</Text>
              </ScalePressable>
            </>
          ) : null}
        </View>
      </SafeAreaView>
    </>
  );
}

function getStyles(
  scale: (size: number, minFactor?: number, maxFactor?: number) => number,
  vertical: (size: number, minFactor?: number, maxFactor?: number) => number
) {
  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: Palette.background,
    },
    centerWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: scale(28),
      gap: vertical(14),
    },
    title: {
      color: Palette.text,
      fontSize: scale(16, 0.92, 1.04),
      fontFamily: Fonts.display,
      textAlign: 'right',
    },
    errorText: {
      color: Palette.accentStrong,
      fontSize: scale(14, 0.92, 1.02),
      lineHeight: scale(20, 0.92, 1.02),
      fontFamily: Fonts.sans,
      textAlign: 'center',
      maxWidth: scale(280),
    },
    retryButton: {
      marginTop: vertical(8),
      height: vertical(44),
      borderRadius: scale(22),
      backgroundColor: Palette.accent,
      paddingHorizontal: scale(20),
      alignItems: 'center',
      justifyContent: 'center',
    },
    retryText: {
      color: Palette.text,
      fontSize: scale(15, 0.92, 1.02),
      fontFamily: Fonts.display,
      textAlign: 'right',
    },
  });
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }

  return "לא ניתן ליצור צ'אט חדש.";
}
