import { useRouter } from 'expo-router';
import { useState } from 'react';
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

export default function SignUpScreen() {
  const router = useRouter();
  const { signUp } = useSession();
  const ui = useResponsiveMetrics();
  const styles = getStyles(ui.scale, ui.vertical);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSignUp = async () => {
    const normalizedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedPassword = password.trim();
    const normalizedConfirmPassword = confirmPassword.trim();

    if (!normalizedName || !normalizedEmail || !normalizedPassword || !normalizedConfirmPassword) {
      setError('Complete all fields before continuing.');
      return;
    }

    if (!normalizedEmail.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }

    if (normalizedPassword.length < 6) {
      setError('Use at least 6 characters for your password.');
      return;
    }

    if (normalizedPassword !== normalizedConfirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const result = await signUp(normalizedName, normalizedEmail, normalizedPassword);

      if (result.requiresEmailConfirmation) {
        router.replace({
          pathname: '/sign-in',
          params: {
            email: normalizedEmail,
            notice: 'check-email',
          },
        });
      }
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : 'Unable to create account.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthScreen
      eyebrow="Get Started"
      title="Create account"
      subtitle="Set up your Chatmen identity and move straight into the keyboard setup and messaging flow."
      footer={
        <View style={styles.footerRow}>
          <Text style={styles.footerCopy}>Already created one?</Text>
          <ScalePressable
            onPress={() => router.replace('/sign-in')}
            scaleTo={0.97}
            style={styles.footerButton}>
            <Text style={styles.footerButtonText}>Sign in</Text>
          </ScalePressable>
        </View>
      }>
      <View style={styles.fieldBlock}>
        <Text style={styles.fieldLabel}>Name</Text>
        <View style={styles.fieldShell}>
          <TextInput
            autoCapitalize="words"
            autoCorrect={false}
            onChangeText={setName}
            placeholder="Your name"
            placeholderTextColor={placeholderColor}
            style={styles.fieldInput}
            textContentType="name"
            value={name}
          />
        </View>
      </View>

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
            placeholder="Create a password"
            placeholderTextColor={placeholderColor}
            secureTextEntry
            style={styles.fieldInput}
            textContentType="newPassword"
            value={password}
          />
        </View>
      </View>

      <View style={styles.fieldBlock}>
        <Text style={styles.fieldLabel}>Confirm Password</Text>
        <View style={styles.fieldShell}>
          <TextInput
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setConfirmPassword}
            placeholder="Re-enter your password"
            placeholderTextColor={placeholderColor}
            secureTextEntry
            style={styles.fieldInput}
            textContentType="newPassword"
            value={confirmPassword}
          />
        </View>
      </View>

      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <ScalePressable
        disabled={isSubmitting}
        onPress={handleSignUp}
        scaleTo={0.985}
        style={[styles.primaryButton, isSubmitting && styles.primaryButtonDisabled]}>
        {isSubmitting ? (
          <ActivityIndicator color={Palette.text} size="small" />
        ) : (
          <Text style={styles.primaryButtonText}>Create Account</Text>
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
