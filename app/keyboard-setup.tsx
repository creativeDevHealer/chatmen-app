import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';

import { StartupScreen } from '@/components/startup-screen';
import { useKeyboardStatus } from '@/components/keyboard-status-context';
import { ScalePressable } from '@/components/ui/scale-pressable';
import { Fonts, Palette } from '@/constants/theme';
import { useResponsiveMetrics } from '@/utils/responsive';

const androidSetupSteps = [
  'Open Android keyboard settings',
  'Enable Chatmen under Manage keyboards',
  'Return to the app and continue',
] as const;

const iosSetupSteps = [
  'Tap Open Settings to open iPhone Settings',
  'Go to General > Keyboard > Keyboards > Add New Keyboard',
  'Add Chatmen Keyboard',
  'Open Chatmen Keyboard and turn on Allow Full Access',
  'Open any text field once and switch to Chatmen with the globe key',
] as const;

export default function KeyboardSetupScreen() {
  const ui = useResponsiveMetrics();
  const styles = getStyles(ui.scale, ui.vertical);
  const {
    dismissSetupIntro,
    openSettings,
    refreshStatus,
    requiresSetup,
    shouldShowSetupIntro,
    status,
  } = useKeyboardStatus();
  const didAutoOpenRef = useRef(false);
  const [isOpeningSettings, setIsOpeningSettings] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const isIos = Platform.OS === 'ios';
  const isIntroOnly = isIos && shouldShowSetupIntro && !requiresSetup;
  const setupSteps = isIos ? iosSetupSteps : androidSetupSteps;

  const handleOpenSettings = useCallback(async () => {
    setIsOpeningSettings(true);

    try {
      await openSettings();
    } finally {
      setIsOpeningSettings(false);
    }
  }, [openSettings]);

  useFocusEffect(
    useCallback(() => {
      if ((!requiresSetup && !isIntroOnly) || didAutoOpenRef.current) {
        return;
      }

      didAutoOpenRef.current = true;

      const timeout = setTimeout(() => {
        void handleOpenSettings();
      }, 260);

      return () => {
        clearTimeout(timeout);
      };
    }, [handleOpenSettings, isIntroOnly, requiresSetup])
  );

  const handleRefresh = useCallback(async () => {
    setIsRefreshing(true);

    try {
      await refreshStatus();
      if (isIntroOnly) {
        dismissSetupIntro();
      }
    } finally {
      setIsRefreshing(false);
    }
  }, [dismissSetupIntro, isIntroOnly, refreshStatus]);

  const isEnabled = status.enabled;
  const hasFullAccess = status.fullAccess;
  const statusTitle =
    isIos && !isEnabled
      ? 'Keyboard not confirmed yet'
      : isIos && !hasFullAccess
        ? 'Full Access not enabled'
        : isEnabled
          ? 'Keyboard enabled'
          : 'Keyboard not enabled';
  const statusCopy = isEnabled
    ? isIos
      ? hasFullAccess
        ? 'Chatmen was used recently with Full Access enabled. You can now switch to it with the globe key in any text field.'
        : 'Chatmen was opened once, but Full Access is still off. Turn on Allow Full Access in iPhone Settings and return here.'
      : 'Chatmen is enabled. Return here after selecting it from Android keyboard settings.'
    : isIos
      ? 'On iPhone, Chatmen is confirmed only after you switch to it once in any text field. If you already added it and allowed Full Access, open any text field, switch to Chatmen with the globe key, then return here.'
      : 'Open settings, turn on Chatmen, then come back to the app.';

  return (
    <StartupScreen
      title="Enable Chatmen Keyboard"
      subtitle={
        isIntroOnly
          ? 'Set up the iPhone keyboard first, then continue into sign in. You can always finish the switch later from the Keyboard tab.'
          : isIos
          ? 'Chatmen needs to be added in iPhone keyboard settings and Allow Full Access must be enabled before the rest of the app can open.'
          : 'Chatmen needs its keyboard enabled in Android settings before the rest of the app can open.'
      }
      footer={
        <View style={styles.footerNote}>
          <Text style={styles.footerNoteText}>
            {isIntroOnly
              ? 'On a real iPhone, the app opens the Settings app first. From there, continue to General > Keyboard to add Chatmen and enable Full Access.'
              : 'On iPhone, the app opens Settings automatically the first time this screen appears, then you complete the Keyboard steps there.'}
          </Text>
        </View>
      }>
      <View style={styles.statusCard}>
        <View style={styles.statusRow}>
          <View style={[styles.statusDot, isEnabled && styles.statusDotEnabled]} />
          <Text style={styles.statusTitle}>{statusTitle}</Text>
        </View>
        <Text style={styles.statusCopy}>{statusCopy}</Text>
      </View>

      <View style={styles.stepsCard}>
        {setupSteps.map((step, index) => (
          <View key={step} style={styles.stepRow}>
            <View style={styles.stepBadge}>
              <Text style={styles.stepBadgeText}>{index + 1}</Text>
            </View>
            <Text style={styles.stepText}>{step}</Text>
          </View>
        ))}
      </View>

      <View style={styles.actions}>
        <ScalePressable
          disabled={isOpeningSettings}
          onPress={handleOpenSettings}
          scaleTo={0.985}
          style={[styles.primaryButton, isOpeningSettings && styles.primaryButtonDisabled]}>
          {isOpeningSettings ? (
            <ActivityIndicator color={Palette.text} size="small" />
          ) : (
            <>
              <MaterialIcons
                name="settings"
                size={ui.scale(18, 0.94, 1.02)}
                color={Palette.text}
              />
              <Text style={styles.primaryButtonText}>Open Settings</Text>
            </>
          )}
        </ScalePressable>

        <ScalePressable
          disabled={isRefreshing}
          onPress={handleRefresh}
          scaleTo={0.985}
          style={[styles.secondaryButton, isRefreshing && styles.secondaryButtonDisabled]}>
          {isRefreshing ? (
            <ActivityIndicator color={Palette.text} size="small" />
          ) : (
            <Text style={styles.secondaryButtonText}>
              {isIntroOnly ? 'I Finished Setup' : 'Refresh Status'}
            </Text>
          )}
        </ScalePressable>
      </View>
    </StartupScreen>
  );
}

function getStyles(
  scale: (size: number, minFactor?: number, maxFactor?: number) => number,
  vertical: (size: number, minFactor?: number, maxFactor?: number) => number
) {
  return StyleSheet.create({
    statusCard: {
      borderRadius: scale(18),
      backgroundColor: Palette.surfaceElevated,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(16),
      paddingVertical: vertical(16),
      gap: vertical(10),
    },
    statusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(10),
    },
    statusDot: {
      width: scale(10),
      height: scale(10),
      borderRadius: scale(5),
      backgroundColor: Palette.accent,
    },
    statusDotEnabled: {
      backgroundColor: Palette.success,
    },
    statusTitle: {
      color: Palette.text,
      fontSize: scale(16, 0.94, 1.02),
      fontFamily: Fonts.display,
      lineHeight: scale(20, 0.94, 1.02),
      includeFontPadding: false,
    },
    statusCopy: {
      color: Palette.textMuted,
      fontSize: scale(15, 0.94, 1.02),
      lineHeight: scale(22, 0.94, 1.02),
      fontFamily: Fonts.sans,
    },
    stepsCard: {
      gap: vertical(12),
      borderRadius: scale(18),
      backgroundColor: '#141417',
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(16),
      paddingVertical: vertical(16),
    },
    stepRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(12),
    },
    stepBadge: {
      width: scale(28),
      height: scale(28),
      borderRadius: scale(14),
      backgroundColor: 'rgba(255,69,58,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(255,69,58,0.26)',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    stepBadgeText: {
      color: Palette.accent,
      fontSize: scale(13, 0.94, 1.02),
      fontFamily: Fonts.display,
      lineHeight: scale(15, 0.94, 1.02),
      includeFontPadding: false,
    },
    stepText: {
      flex: 1,
      color: Palette.text,
      fontSize: scale(15, 0.94, 1.02),
      lineHeight: scale(22, 0.94, 1.02),
      fontFamily: Fonts.sans,
    },
    actions: {
      marginTop: vertical(6),
      gap: vertical(10),
    },
    primaryButton: {
      minHeight: vertical(56, 0.94, 1.02),
      borderRadius: scale(18),
      backgroundColor: Palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      gap: scale(8),
    },
    primaryButtonDisabled: {
      opacity: 0.72,
    },
    primaryButtonText: {
      color: Palette.text,
      fontSize: scale(16, 0.94, 1.02),
      fontFamily: Fonts.display,
      lineHeight: scale(20, 0.94, 1.02),
      includeFontPadding: false,
    },
    secondaryButton: {
      minHeight: vertical(52, 0.94, 1.02),
      borderRadius: scale(16),
      borderWidth: 1,
      borderColor: Palette.line,
      backgroundColor: Palette.surfaceElevated,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryButtonDisabled: {
      opacity: 0.72,
    },
    secondaryButtonText: {
      color: Palette.text,
      fontSize: scale(15, 0.94, 1.02),
      fontFamily: Fonts.display,
      lineHeight: scale(19, 0.94, 1.02),
      includeFontPadding: false,
    },
    footerNote: {
      alignItems: 'center',
      paddingHorizontal: scale(10),
    },
    footerNoteText: {
      color: Palette.textMuted,
      fontSize: scale(13, 0.94, 1.02),
      lineHeight: scale(20, 0.94, 1.02),
      textAlign: 'center',
      fontFamily: Fonts.sans,
    },
  });
}
