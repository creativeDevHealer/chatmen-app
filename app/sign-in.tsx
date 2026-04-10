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

export default function SignInScreen() {
  const router = useRouter();
  const { signInWithProvider } = useSession();
  const ui = useResponsiveMetrics();
  const styles = getStyles(ui.scale, ui.vertical);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeProvider, setActiveProvider] = useState<'google' | 'apple' | null>(null);

  const handleProviderSignIn = async (provider: 'google' | 'apple') => {
    setIsSubmitting(true);
    setActiveProvider(provider);
    setError(null);

    try {
      await signInWithProvider(provider);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Unable to sign in.');
    } finally {
      setIsSubmitting(false);
      setActiveProvider(null);
    }
  };

  return (
    <AuthScreen
      eyebrow="Welcome Back"
      title="Sign in"
      subtitle="Continue with Google or Apple to access your Chatmen account."
      footer={<View style={styles.footerSpacer} />}>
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
        {isSubmitting && activeProvider === 'google' ? (
          <ActivityIndicator color={Palette.text} size="small" />
        ) : (
          <View style={styles.buttonContent}>
            <AntDesign name="google" size={ui.scale(18)} color={Palette.text} />
            <Text style={styles.primaryButtonText}>Continue with Google</Text>
          </View>
        )}
      </ScalePressable>

      <ScalePressable
        disabled={isSubmitting}
        onPress={() => handleProviderSignIn('apple')}
        scaleTo={0.985}
        style={[styles.secondaryButton, isSubmitting && styles.primaryButtonDisabled]}>
        {isSubmitting && activeProvider === 'apple' ? (
          <ActivityIndicator color={Palette.text} size="small" />
        ) : (
          <View style={styles.buttonContent}>
            <FontAwesome name="apple" size={ui.scale(20)} color={Palette.text} />
            <Text style={styles.secondaryButtonText}>Continue with Apple</Text>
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
      flexDirection: 'row',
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
    footerSpacer: {
      height: vertical(2),
    },
  });
}
