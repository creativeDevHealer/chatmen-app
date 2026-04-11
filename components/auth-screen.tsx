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

type AuthScreenProps = PropsWithChildren<{
  eyebrow: string;
  footer?: ReactNode;
  subtitle: string;
  title: string;
}>;

export function AuthScreen({
  children,
  eyebrow,
  footer,
  subtitle,
  title,
}: AuthScreenProps) {
  const ui = useResponsiveMetrics();
  const styles = getStyles(ui.width, ui.scale, ui.vertical);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <View pointerEvents="none" style={styles.backgroundLayer}>
        <View style={styles.glowTop} />
        <View style={styles.glowBottom} />
        <View style={styles.gridOverlay} />
      </View>

      <KeyboardAvoidingView
        style={styles.keyboardAvoiding}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <Reveal delay={30} duration={360} from="top">
            <View style={styles.logoWrap}>
              <BrandLogo
                width={ui.scale(254, 0.92, 1.08)}
                height={ui.vertical(46, 0.92, 1.08)}
              />
            </View>
          </Reveal>

          <View style={styles.copyBlock}>
            <Text style={styles.eyebrow}>{eyebrow}</Text>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
          </View>

          <Reveal delay={130} duration={420} from="bottom">
            <View style={styles.form}>{children}</View>
          </Reveal>

          {footer ? (
            <Reveal delay={170} duration={360} from="bottom">
              <View style={styles.footer}>{footer}</View>
            </Reveal>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function getStyles(
  width: number,
  scale: (size: number, minFactor?: number, maxFactor?: number) => number,
  vertical: (size: number, minFactor?: number, maxFactor?: number) => number
) {
  const horizontalPadding = scale(24);

  return StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: Palette.background,
    },
    backgroundLayer: {
      ...StyleSheet.absoluteFillObject,
      overflow: 'hidden',
    },
    glowTop: {
      position: 'absolute',
      top: vertical(-70),
      right: scale(-10),
      width: scale(210),
      height: scale(210),
      borderRadius: scale(105),
      backgroundColor: 'rgba(255,69,58,0.16)',
    },
    glowBottom: {
      position: 'absolute',
      bottom: vertical(-120),
      left: scale(-50),
      width: scale(260),
      height: scale(260),
      borderRadius: scale(130),
      backgroundColor: 'rgba(255,107,94,0.1)',
    },
    gridOverlay: {
      ...StyleSheet.absoluteFillObject,
      opacity: 0.16,
      borderTopWidth: 1,
      borderTopColor: 'rgba(255,255,255,0.03)',
    },
    keyboardAvoiding: {
      flex: 1,
    },
    scroll: {
      flex: 1,
      width: width,
    },
    content: {
      flexGrow: 1,
      paddingHorizontal: horizontalPadding,
      paddingTop: vertical(20),
      paddingBottom: vertical(28),
    },
    logoWrap: {
      alignItems: 'flex-end',
    },
    copyBlock: {
      marginTop: vertical(34),
      gap: vertical(10),
    },
    eyebrow: {
      color: Palette.accentStrong,
      fontSize: scale(12, 0.94, 1.02),
      letterSpacing: scale(1.1, 0.92, 1.04),
      textTransform: 'uppercase',
      fontFamily: Fonts.display,
      textAlign: 'left',
      writingDirection: 'rtl',
    },
    title: {
      color: Palette.text,
      fontSize: scale(38, 0.84, 1.02),
      lineHeight: scale(43, 0.84, 1.02),
      fontFamily: Fonts.display,
      textAlign: 'left',
      writingDirection: 'rtl',
    },
    subtitle: {
      color: Palette.textMuted,
      fontSize: scale(16.5, 0.92, 1.02),
      lineHeight: scale(25, 0.92, 1.02),
      fontFamily: Fonts.sans,
      textAlign: 'left',
      writingDirection: 'rtl',
    },
    form: {
      marginTop: vertical(34),
      gap: vertical(18),
    },
    footer: {
      marginTop: vertical(28),
      paddingBottom: vertical(6),
    },
  });
}
