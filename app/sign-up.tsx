import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { AntDesign, FontAwesome } from '@expo/vector-icons';

import { AuthScreen } from '@/components/auth-screen';
import { ScalePressable } from '@/components/ui/scale-pressable';
import { useSession } from '@/components/session-context';
import { Fonts, Palette } from '@/constants/theme';
import { useResponsiveMetrics } from '@/utils/responsive';

export default function SignUpScreen() {
  const router = useRouter();
  const { signInWithProvider } = useSession();
  const ui = useResponsiveMetrics();
  const styles = getStyles(ui.scale, ui.vertical);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleProviderSignIn = async (provider: 'google' | 'apple') => {
    setIsSubmitting(true);
    setError(null);

    try {
      await signInWithProvider(provider);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'לא ניתן להתחבר כרגע.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthScreen
      eyebrow="בוא/י נתחיל"
      title="יצירת חשבון"
      subtitle="המשך/י עם Google או Apple כדי להגדיר את פרופיל Chatmen שלך."
      footer={
        <View style={styles.footerRow}>
          <Text style={styles.footerCopy}>כבר יש לך חשבון?</Text>
          <ScalePressable
            onPress={() => router.replace('/sign-in')}
            scaleTo={0.97}
            style={styles.footerButton}>
            <Text style={styles.footerButtonText}>התחברות</Text>
          </ScalePressable>
        </View>
      }>
      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <ScalePressable
        disabled={isSubmitting}
        onPress={() => handleProviderSignIn('google')}
        scaleTo={0.985}
        style={[styles.primaryButton, isSubmitting && styles.primaryButtonDisabled]}>
        {isSubmitting ? (
          <ActivityIndicator color={Palette.text} size="small" />
        ) : (
          <View style={styles.buttonContent}>
            <AntDesign name="google" size={ui.scale(18)} color={Palette.text} />
            <Text style={styles.primaryButtonText}>המשך/י עם Google</Text>
          </View>
        )}
      </ScalePressable>

      <ScalePressable
        disabled={isSubmitting}
        onPress={() => handleProviderSignIn('apple')}
        scaleTo={0.985}
        style={[styles.secondaryButton, isSubmitting && styles.primaryButtonDisabled]}>
        {isSubmitting ? (
          <ActivityIndicator color={Palette.text} size="small" />
        ) : (
          <View style={styles.buttonContent}>
            <FontAwesome name="apple" size={ui.scale(20)} color={Palette.text} />
            <Text style={styles.secondaryButtonText}>המשך/י עם Apple</Text>
          </View>
        )}
      </ScalePressable>
    </AuthScreen>
  );
}

function getStyles(
  scale: (size: number, minFactor?: number, maxFactor?: number) => number,
  vertical: (size: number, minFactor?: number, maxFactor?: number) => number
) {
  return StyleSheet.create({
    errorBanner: {
      borderRadius: scale(16),
      backgroundColor: 'rgba(255,69,58,0.1)',
      borderWidth: 1,
      borderColor: 'rgba(255,69,58,0.22)',
      paddingHorizontal: scale(16),
      paddingVertical: vertical(13),
    },
    errorText: {
      color: Palette.accentStrong,
      fontSize: scale(14, 0.94, 1.02),
      lineHeight: scale(20, 0.94, 1.02),
      fontFamily: Fonts.sans,
    },
    primaryButton: {
      marginTop: vertical(10),
      minHeight: vertical(58, 0.94, 1.02),
      borderRadius: scale(20),
      backgroundColor: Palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
      shadowColor: Palette.accent,
      shadowOpacity: 0.28,
      shadowRadius: scale(18),
      shadowOffset: {
        width: 0,
        height: vertical(10, 0.92, 1.04),
      },
      elevation: 8,
    },
    secondaryButton: {
      marginTop: vertical(10),
      minHeight: vertical(58, 0.94, 1.02),
      borderRadius: scale(20),
      borderWidth: 1,
      borderColor: Palette.line,
      backgroundColor: Palette.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryButtonDisabled: {
      opacity: 0.72,
    },
    buttonContent: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      gap: scale(10),
    },
    primaryButtonText: {
      color: Palette.text,
      fontSize: scale(17, 0.94, 1.02),
      fontFamily: Fonts.display,
      lineHeight: scale(21, 0.94, 1.02),
      includeFontPadding: false,
    },
    secondaryButtonText: {
      color: Palette.text,
      fontSize: scale(17, 0.94, 1.02),
      fontFamily: Fonts.display,
      lineHeight: scale(21, 0.94, 1.02),
      includeFontPadding: false,
    },
    footerRow: {
      flexDirection: 'row-reverse',
      alignItems: 'center',
      justifyContent: 'center',
      gap: scale(10),
      flexWrap: 'wrap',
    },
    footerCopy: {
      color: Palette.textMuted,
      fontSize: scale(14, 0.94, 1.02),
      fontFamily: Fonts.sans,
    },
    footerButton: {
      paddingHorizontal: scale(6),
      paddingVertical: vertical(6),
    },
    footerButtonText: {
      color: Palette.accent,
      fontSize: scale(14, 0.94, 1.02),
      fontFamily: Fonts.display,
      lineHeight: scale(17, 0.94, 1.02),
      includeFontPadding: false,
    },
  });
}
