import { Image } from 'expo-image';
import { PropsWithChildren, ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BrandLogo } from '@/components/brand-logo';
import { Reveal } from '@/components/ui/reveal';
import { Fonts, Palette } from '@/constants/theme';
import { useResponsiveMetrics } from '@/utils/responsive';

type StartupScreenProps = PropsWithChildren<{
  footer?: ReactNode;
  subtitle: string;
  title: string;
}>;

const logoIconSource = require('../assets/images/logo-icon.png');

export function StartupScreen({
  children,
  footer,
  subtitle,
  title,
}: StartupScreenProps) {
  const ui = useResponsiveMetrics();
  const styles = getStyles(ui.scale, ui.vertical);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoiding}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <Reveal delay={30} duration={360} from="top">
            <View style={styles.heroRow}>
              <View style={styles.logoIconWrap}>
                <Image
                  source={logoIconSource}
                  contentFit="contain"
                  style={styles.logoIcon}
                />
              </View>
              <BrandLogo
                width={ui.scale(200, 0.9, 1.04)}
                height={ui.vertical(34, 0.92, 1.04)}
              />
            </View>
          </Reveal>

          <Reveal delay={90} duration={380} from="left">
            <View style={styles.copyBlock}>
              <Text style={styles.title}>{title}</Text>
              <Text style={styles.subtitle}>{subtitle}</Text>
            </View>
          </Reveal>

          <Reveal delay={140} duration={420} from="bottom" style={styles.cardReveal}>
            <View style={styles.card}>{children}</View>
          </Reveal>

          {footer ? (
            <Reveal delay={180} duration={360} from="bottom">
              <View style={styles.footer}>{footer}</View>
            </Reveal>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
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
    keyboardAvoiding: {
      flex: 1,
    },
    content: {
      flexGrow: 1,
      paddingHorizontal: scale(22),
      paddingTop: vertical(22),
      paddingBottom: vertical(28),
    },
    heroRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(14),
    },
    logoIconWrap: {
      width: scale(58),
      height: scale(58),
      borderRadius: scale(20),
      backgroundColor: '#1C1C1F',
      borderWidth: 1,
      borderColor: '#2A2A2E',
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: Palette.shadow,
      shadowOpacity: 1,
      shadowRadius: scale(18),
      shadowOffset: {
        width: 0,
        height: scale(10),
      },
      elevation: 8,
    },
    logoIcon: {
      width: scale(34),
      height: scale(34),
    },
    copyBlock: {
      marginTop: vertical(28),
      gap: vertical(10),
    },
    title: {
      color: Palette.text,
      fontSize: scale(34, 0.86, 1.02),
      lineHeight: scale(40, 0.86, 1.02),
      fontFamily: Fonts.display,
    },
    subtitle: {
      color: Palette.textMuted,
      fontSize: scale(17, 0.9, 1.02),
      lineHeight: scale(26, 0.9, 1.02),
      fontFamily: Fonts.sans,
      maxWidth: '92%',
    },
    cardReveal: {
      marginTop: vertical(28),
    },
    card: {
      borderRadius: scale(22),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(18),
      paddingTop: vertical(18),
      paddingBottom: vertical(18),
      gap: vertical(14),
    },
    footer: {
      marginTop: vertical(20),
    },
  });
}
