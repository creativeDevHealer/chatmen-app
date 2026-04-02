import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useIsFocused } from '@react-navigation/native';
import { PropsWithChildren, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useAppShell } from '@/components/app-shell';
import { BrandLogo } from '@/components/brand-logo';
import { MotionReplayProvider } from '@/components/ui/motion-context';
import { Reveal } from '@/components/ui/reveal';
import { ScalePressable } from '@/components/ui/scale-pressable';
import { Fonts, Palette } from '@/constants/theme';
import { useResponsiveMetrics } from '@/utils/responsive';

type AppScreenProps = PropsWithChildren<{
  contentStyle?: ViewStyle;
  scroll?: boolean;
}>;

export function AppScreen({ children, contentStyle, scroll = true }: AppScreenProps) {
  const { openMenu } = useAppShell();
  const isFocused = useIsFocused();
  const ui = useResponsiveMetrics();
  const showYearlyBadge = ui.width >= 360;
  const yearlyBadgeLabel = ui.isCompact ? 'Yearly' : 'Save with Yearly';
  const styles = getStyles(ui.width, ui.scale, ui.vertical, ui.isCompact);
  const replayKey = useScreenReplayKey(isFocused);

  return (
    <MotionReplayProvider value={replayKey}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.header}>
          <Reveal delay={30} duration={420} from="left" style={styles.brandReveal}>
            <View style={styles.brandRow}>
              <BrandLogo
                width={ui.scale(ui.isCompact ? 164 : 188, 0.9, 1.04)}
                height={ui.vertical(ui.isCompact ? 26 : 30, 0.92, 1.04)}
              />
            </View>
          </Reveal>

          <View style={styles.headerRight}>
            {showYearlyBadge ? (
              <Reveal delay={90} duration={420} from="top">
                <View style={styles.yearlyBadge}>
                  <MaterialIcons name="sell" size={ui.scale(14)} color={Palette.gold} />
                  <Text style={styles.yearlyText}>{yearlyBadgeLabel}</Text>
                </View>
              </Reveal>
            ) : null}
            <Reveal delay={120} duration={420} from="right">
              <ScalePressable
                onPress={openMenu}
                hitSlop={8}
                style={styles.menuButton}
                scaleTo={0.9}>
                <MaterialIcons name="menu" size={ui.scale(28)} color={Palette.text} />
              </ScalePressable>
            </Reveal>
          </View>
        </View>

        {scroll ? (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[styles.content, contentStyle]}>
            {children}
          </ScrollView>
        ) : (
          <View style={[styles.content, styles.staticContent, contentStyle]}>{children}</View>
        )}
      </SafeAreaView>
    </MotionReplayProvider>
  );
}

function useScreenReplayKey(isFocused: boolean) {
  const [replayKey, setReplayKey] = useState(0);
  const wasFocused = useRef(isFocused);

  useEffect(() => {
    if (isFocused && !wasFocused.current) {
      setReplayKey((value) => value + 1);
    }

    wasFocused.current = isFocused;
  }, [isFocused]);

  return replayKey;
}

function getStyles(
  width: number,
  scale: (size: number, minFactor?: number, maxFactor?: number) => number,
  vertical: (size: number, minFactor?: number, maxFactor?: number) => number,
  isCompact: boolean
) {
  const availableWidth = width - scale(40);
  const badgeMaxWidth = Math.max(availableWidth * 0.42, scale(148, 0.78, 1));

  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: Palette.background,
    },
    header: {
      paddingHorizontal: scale(20),
      paddingTop: vertical(8),
      paddingBottom: vertical(10),
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: scale(12),
    },
    brandRow: {
      flexDirection: 'row',
      alignItems: 'center',
      flex: 1,
    },
    brandReveal: {
      flex: 1,
    },
    headerRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(10),
      flexShrink: 0,
    },
    yearlyBadge: {
      maxWidth: badgeMaxWidth,
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(6),
      paddingHorizontal: scale(14),
      paddingVertical: vertical(10),
      borderRadius: 999,
      backgroundColor: Palette.goldSurface,
    },
    yearlyText: {
      color: Palette.gold,
      fontSize: scale(isCompact ? 10 : 11.5, 0.92, 1.04),
      fontFamily: Fonts.display,
      flexShrink: 1,
    },
    menuButton: {
      width: scale(32),
      height: scale(32),
      alignItems: 'center',
      justifyContent: 'center',
    },
    content: {
      paddingHorizontal: scale(20),
      paddingTop: vertical(14),
      paddingBottom: vertical(isCompact ? 104 : 118, 0.88, 1.04),
    },
    staticContent: {
      flex: 1,
    },
  });
}
