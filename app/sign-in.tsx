import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AuthScreen } from '@/components/auth-screen';
import { ScalePressable } from '@/components/ui/scale-pressable';
import { useSession } from '@/components/session-context';
import { Fonts, Palette } from '@/constants/theme';
import { useResponsiveMetrics } from '@/utils/responsive';

const placeholderColor = 'rgba(255,255,255,0.28)';

export default function SignInScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string; notice?: string }>();
  const { signIn } = useSession();
  const ui = useResponsiveMetrics();
  const styles = getStyles(ui.scale, ui.vertical);
  const [email, setEmail] = useState(typeof params.email === 'string' ? params.email : '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(
    params.notice === 'check-email'
      ? 'Check your email to confirm your account, then sign in.'
      : null
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (typeof params.email === 'string') {
      setEmail(params.email);
    }

    if (params.notice === 'check-email') {
      setNotice('Check your email to confirm your account, then sign in.');
    }
  }, [params.email, params.notice]);

  const handleSignIn = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedPassword = password.trim();

    if (!normalizedEmail || !normalizedPassword) {
      setError('Enter your email and password.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    setNotice(null);

    try {
      await signIn(normalizedEmail, normalizedPassword);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Unable to sign in.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthScreen
      eyebrow="Welcome Back"
      title="Sign in"
      subtitle="Pick up where you left off and get back into the keyboard-first Chatmen flow."
      footer={
        <View style={styles.footerRow}>
          <Text style={styles.footerCopy}>Need a new account?</Text>
          <ScalePressable
            onPress={() => router.replace('/sign-up')}
            scaleTo={0.97}
            style={styles.footerButton}>
            <Text style={styles.footerButtonText}>Create one</Text>
          </ScalePressable>
        </View>
      }>
      <View style={styles.fieldBlock}>
        <Text style={styles.fieldLabel}>Email</Text>
        <View style={styles.fieldShell}>
          <TextInput
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor={placeholderColor}
            style={styles.fieldInput}
            textContentType="emailAddress"
            value={email}
          />
        </View>
      </View>

      <View style={styles.fieldBlock}>
        <Text style={styles.fieldLabel}>Password</Text>
        <View style={styles.fieldShell}>
          <TextInput
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setPassword}
            placeholder="Enter your password"
            placeholderTextColor={placeholderColor}
            secureTextEntry
            style={styles.fieldInput}
            textContentType="password"
            value={password}
          />
        </View>
      </View>

      {notice ? (
        <View style={styles.noticeBanner}>
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      ) : null}

      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <ScalePressable
        disabled={isSubmitting}
        onPress={handleSignIn}
        scaleTo={0.985}
        style={[styles.primaryButton, isSubmitting && styles.primaryButtonDisabled]}>
        {isSubmitting ? (
          <ActivityIndicator color={Palette.text} size="small" />
        ) : (
          <Text style={styles.primaryButtonText}>Sign In</Text>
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
    fieldBlock: {
      gap: vertical(9),
    },
    fieldLabel: {
      color: 'rgba(255,255,255,0.64)',
      fontSize: scale(12.5, 0.94, 1.02),
      letterSpacing: scale(0.9, 0.92, 1.04),
      textTransform: 'uppercase',
      fontFamily: Fonts.display,
      lineHeight: scale(15, 0.94, 1.02),
      includeFontPadding: false,
    },
    fieldShell: {
      minHeight: vertical(58, 0.94, 1.02),
      borderRadius: scale(18),
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.08)',
      backgroundColor: 'rgba(255,255,255,0.04)',
      justifyContent: 'center',
      paddingHorizontal: scale(16),
    },
    fieldInput: {
      color: Palette.text,
      fontSize: scale(16, 0.94, 1.02),
      fontFamily: Fonts.sans,
      paddingVertical: 0,
    },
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
    noticeBanner: {
      borderRadius: scale(16),
      backgroundColor: 'rgba(48,209,88,0.1)',
      borderWidth: 1,
      borderColor: 'rgba(48,209,88,0.22)',
      paddingHorizontal: scale(16),
      paddingVertical: vertical(13),
    },
    noticeText: {
      color: Palette.text,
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
    primaryButtonDisabled: {
      opacity: 0.72,
    },
    primaryButtonText: {
      color: Palette.text,
      fontSize: scale(17, 0.94, 1.02),
      fontFamily: Fonts.display,
      lineHeight: scale(21, 0.94, 1.02),
      includeFontPadding: false,
    },
    footerRow: {
      flexDirection: 'row',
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
