import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { Palette, Fonts } from '@/constants/theme';
import { useResponsiveMetrics } from '@/utils/responsive';

export default function AuthCallbackScreen() {
  const ui = useResponsiveMetrics();
  const styles = getStyles(ui.scale, ui.vertical);

  return (
    <View style={styles.container}>
      <ActivityIndicator color={Palette.text} size="large" />
      <Text style={styles.label}>Finishing sign in…</Text>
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
