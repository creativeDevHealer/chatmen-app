import { useURL } from 'expo-linking';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Palette, Fonts } from '@/constants/theme';
import { supabase } from '@/utils/supabase';
import { useResponsiveMetrics } from '@/utils/responsive';

export default function AuthCallbackScreen() {
  const url = useURL();
  const router = useRouter();
  const ui = useResponsiveMetrics();
  const styles = getStyles(ui.scale, ui.vertical);

  useEffect(() => {
    if (!url) return;

    const parsed = new URL(url);
    const searchParams = parsed.searchParams;
    const hashParams = new URLSearchParams(parsed.hash.replace('#', ''));

    const code = searchParams.get('code') ?? hashParams.get('code');

    if (code) {
      supabase.auth.exchangeCodeForSession(code).then(({ error }) => {
        if (!error) {
          router.replace('/(tabs)');
        }
      });
      return;
    }

    const accessToken = searchParams.get('access_token') ?? hashParams.get('access_token');
    const refreshToken = searchParams.get('refresh_token') ?? hashParams.get('refresh_token');

    if (accessToken && refreshToken) {
      supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken }).then(
        ({ error }) => {
          if (!error) {
            router.replace('/(tabs)');
          }
        }
      );
    }
  }, [url, router]);

  return (
    <View style={styles.container}>
      <ActivityIndicator color={Palette.text} size="large" />
      <Text style={styles.label}>משלים התחברות…</Text>
    </View>
  );
}

function getStyles(
  scale: (size: number, minFactor?: number, maxFactor?: number) => number,
  vertical: (size: number, minFactor?: number, maxFactor?: number) => number
) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: Palette.background,
      alignItems: 'center',
      justifyContent: 'center',
      gap: vertical(12),
    },
    label: {
      color: Palette.textMuted,
      fontSize: scale(14, 0.94, 1.02),
      lineHeight: scale(18, 0.94, 1.02),
      fontFamily: Fonts.sans,
    },
  });
}
