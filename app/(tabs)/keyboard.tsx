import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  PermissionsAndroid,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AppScreen } from '@/components/app-screen';
import { Reveal } from '@/components/ui/reveal';
import { ScalePressable } from '@/components/ui/scale-pressable';
import { Fonts, Palette } from '@/constants/theme';
import {
  getChatmenKeyboardStatus,
  openChatmenKeyboardSettings,
  showChatmenKeyboardPicker,
  type ChatmenKeyboardStatus,
} from '@/utils/chatmen-keyboard';
import { useResponsiveMetrics } from '@/utils/responsive';

const androidTips = [
  'Enable Chatmen in Settings before it can appear in Change keyboard',
  'Use Android\'s Change keyboard menu to switch between Chatmen and your other keyboards',
  'Screenshot before opening the keyboard for more screen space',
  "Restart your app if the keyboard doesn't show up",
] as const;

const iosTips = [
  'Open Settings > General > Keyboard > Keyboards and add Chatmen Keyboard',
  'Enable Full Access for Chatmen so AI-generated replies can work inside the keyboard',
  'Open any text field, then touch and hold the globe key to switch to Chatmen',
  'Tap Chatmen inside the keyboard whenever you want reply suggestions for the current conversation',
] as const;

const initialKeyboardStatus: ChatmenKeyboardStatus = {
  active: false,
  enabled: false,
  fullAccess: false,
  id: null,
  supported: false,
};

export default function KeyboardScreen() {
  const keyboardInputRef = useRef<TextInput>(null);
  const ui = useResponsiveMetrics();
  const shouldStackStatusActions = ui.isCompact || ui.height < 760;
  const styles = getStyles(ui.scale, ui.vertical, shouldStackStatusActions);
  const [keyboardStatus, setKeyboardStatus] = useState(initialKeyboardStatus);
  const tips = Platform.OS === 'ios' ? iosTips : androidTips;

  const loadKeyboardStatus = useCallback(async () => {
    try {
      const status = await getChatmenKeyboardStatus();
      setKeyboardStatus(status);
    } catch {
      setKeyboardStatus(initialKeyboardStatus);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadKeyboardStatus();
    }, [loadKeyboardStatus])
  );

  const statusTitle =
    Platform.OS === 'ios'
      ? !keyboardStatus.enabled
        ? 'Not confirmed yet'
        : !keyboardStatus.fullAccess
          ? 'Full Access required'
          : 'Ready to switch'
      : keyboardStatus.enabled
        ? 'Enabled'
        : 'Not enabled';
  const statusCopy = useMemo(() => {
    if (Platform.OS === 'ios') {
      if (keyboardStatus.enabled && keyboardStatus.fullAccess) {
        return 'Chatmen keyboard was used recently. Open any text field, then touch and hold the globe key to switch back to Chatmen.';
      }

      if (keyboardStatus.enabled && !keyboardStatus.fullAccess) {
        return 'Chatmen keyboard was opened once, but Allow Full Access is still off. Open iPhone Settings, enable Full Access for Chatmen, then return here.';
      }

      return 'On iPhone, Chatmen is confirmed after you switch to it once in any text field. If you already added it and allowed Full Access, open any text field, switch with the globe key, then return here.';
    }

    if (Platform.OS !== 'android') {
      return 'Chatmen keyboard is only available on iOS and Android native builds.';
    }

    if (keyboardStatus.active) {
      return 'Chatmen keyboard is active and ready to use.';
    }

    if (keyboardStatus.enabled) {
      return 'Chatmen is enabled. Open any text field, then use Android\'s Change keyboard menu to switch.';
    }

    return 'Enable Chatmen in Settings > Language & input > On-screen keyboard.';
  }, [keyboardStatus.active, keyboardStatus.enabled, keyboardStatus.fullAccess]);

  const actionLabel =
    Platform.OS === 'ios'
      ? 'Open Settings'
      : keyboardStatus.enabled
        ? 'Switch Keyboard'
        : 'Enable Keyboard';

  const ensureScreenshotPermission = useCallback(async () => {
    if (Platform.OS !== 'android') {
      return;
    }

    const permission =
      Platform.Version >= 33
        ? PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES
        : PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE;

    const hasPermission = await PermissionsAndroid.check(permission);
    if (!hasPermission) {
      await PermissionsAndroid.request(permission);
    }
  }, []);

  const handleOpenKeyboard = async () => {
    await ensureScreenshotPermission();
    requestAnimationFrame(() => {
      keyboardInputRef.current?.focus();
    });
  };

  const handlePrimaryAction = async () => {
    try {
      if (Platform.OS === 'ios') {
        await openChatmenKeyboardSettings();
        return;
      }

      if (keyboardStatus.enabled) {
        await showChatmenKeyboardPicker();
        return;
      }

      await openChatmenKeyboardSettings();
    } finally {
      void loadKeyboardStatus();
    }
  };

  const handleSettingsPress = async () => {
    try {
      await openChatmenKeyboardSettings();
    } finally {
      void loadKeyboardStatus();
    }
  };

  return (
    <AppScreen contentStyle={styles.screenContent} scroll={false}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoiding}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <View style={styles.topSection}>
            <Reveal delay={40} duration={380} from="bottom">
              <View style={styles.statusCard}>
                <View style={styles.statusTopRow}>
                  <Text style={styles.statusTitle}>Keyboard status</Text>

                  <View style={styles.statusActions}>
                    <ScalePressable
                      onPress={handleSettingsPress}
                      scaleTo={0.96}
                      style={styles.settingsButton}>
                      <MaterialIcons name="settings" size={ui.scale(14)} color="#7B7B80" />
                    </ScalePressable>

                    <ScalePressable
                      onPress={handlePrimaryAction}
                      scaleTo={0.97}
                      style={styles.usageGuideButton}>
                      <Text style={styles.usageGuideText}>{actionLabel}</Text>
                      <MaterialIcons
                        name="arrow-forward"
                        size={ui.scale(13)}
                        color={Palette.accent}
                      />
                    </ScalePressable>
                  </View>
                </View>

                <View style={styles.statusEnabledRow}>
                  <View style={[styles.statusDot, !keyboardStatus.enabled && styles.statusDotOff]} />
                  <Text style={styles.statusEnabledText}>{statusTitle}</Text>
                </View>

                <Text style={styles.statusCopy}>{statusCopy}</Text>
              </View>
            </Reveal>

            <Reveal delay={100} duration={400} from="bottom">
              <View style={styles.tipsCard}>
                <View style={styles.tipsHeader}>
                  <MaterialIcons name="lightbulb-outline" size={ui.scale(18)} color={Palette.text} />
                  <Text style={styles.tipsTitle}>Pro Tips</Text>
                </View>

                <View style={styles.tipsDivider} />

                {tips.map((tip) => (
                  <View key={tip} style={styles.tipRow}>
                    <View style={styles.tipBulletSlot}>
                      <View style={styles.tipBullet}>
                        <MaterialIcons name="check" size={ui.scale(10.5)} color={Palette.text} />
                      </View>
                    </View>

                    <View style={styles.tipTextWrap}>
                      <Text style={styles.tipTextBlock}>{tip}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </Reveal>
          </View>

          <View style={styles.bottomSection}>
            <Reveal delay={150} duration={380} from="bottom">
              <ScalePressable
                onPress={handleOpenKeyboard}
                scaleTo={0.985}
                style={styles.openKeyboardButton}>
                <Text style={styles.openKeyboardText}>Open Keyboard</Text>
              </ScalePressable>
            </Reveal>
          </View>
        </ScrollView>

        <TextInput
          ref={keyboardInputRef}
          style={styles.keyboardAnchorInput}
          autoCorrect={false}
          spellCheck={false}
          blurOnSubmit={false}
          returnKeyType="done"
        />
      </KeyboardAvoidingView>
    </AppScreen>
  );
}

function getStyles(
  scale: (size: number, minFactor?: number, maxFactor?: number) => number,
  vertical: (size: number, minFactor?: number, maxFactor?: number) => number,
  shouldStackStatusActions: boolean
) {
  return StyleSheet.create({
    screenContent: {
      flex: 1,
      paddingBottom: 0,
      minHeight: 0,
    },
    keyboardAvoiding: {
      flex: 1,
    },
    scrollView: {
      flex: 1,
    },
    container: {
      flexGrow: 1,
      justifyContent: 'space-between',
      gap: vertical(18, 0.92, 1.02),
      paddingBottom: vertical(18, 0.9, 1.02),
    },
    topSection: {
      gap: vertical(10, 0.92, 1.02),
    },
    bottomSection: {
      paddingTop: vertical(6, 0.92, 1.02),
    },
    statusCard: {
      borderRadius: scale(16),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(14, 0.94, 1.02),
      paddingTop: vertical(14, 0.94, 1.02),
      paddingBottom: vertical(12, 0.94, 1.02),
    },
    statusTopRow: {
      flexDirection: 'row',
      alignItems: shouldStackStatusActions ? 'flex-start' : 'center',
      justifyContent: 'space-between',
      gap: scale(12),
      flexWrap: shouldStackStatusActions ? 'wrap' : 'nowrap',
    },
    statusTitle: {
      color: Palette.text,
      fontSize: scale(15, 0.94, 1.02),
      fontFamily: Fonts.display,
    },
    statusActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(8, 0.94, 1.02),
      flexWrap: shouldStackStatusActions ? 'wrap' : 'nowrap',
      width: shouldStackStatusActions ? '100%' : undefined,
    },
    settingsButton: {
      width: scale(24, 0.94, 1.02),
      height: scale(24, 0.94, 1.02),
      borderRadius: scale(8, 0.94, 1.02),
      backgroundColor: '#2B2B2F',
      alignItems: 'center',
      justifyContent: 'center',
    },
    usageGuideButton: {
      minHeight: vertical(34, 0.94, 1.02),
      borderRadius: scale(11, 0.94, 1.02),
      backgroundColor: '#4A2526',
      borderWidth: 1,
      borderColor: '#6A3031',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: scale(4, 0.94, 1.02),
      paddingHorizontal: scale(12, 0.94, 1.02),
      flexShrink: 1,
      maxWidth: '100%',
    },
    usageGuideText: {
      color: Palette.accent,
      fontSize: scale(13, 0.94, 1.02),
      fontFamily: Fonts.display,
      flexShrink: 1,
    },
    statusEnabledRow: {
      marginTop: vertical(14, 0.94, 1.02),
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(8, 0.94, 1.02),
    },
    statusDot: {
      width: scale(8, 0.94, 1.02),
      height: scale(8, 0.94, 1.02),
      borderRadius: scale(4, 0.94, 1.02),
      backgroundColor: Palette.success,
    },
    statusDotOff: {
      backgroundColor: Palette.accent,
    },
    statusEnabledText: {
      color: Palette.text,
      fontSize: scale(16, 0.94, 1.02),
      fontFamily: Fonts.display,
    },
    statusCopy: {
      marginTop: vertical(8, 0.94, 1.02),
      color: Palette.textMuted,
      fontSize: scale(14, 0.94, 1.02),
      lineHeight: scale(20, 0.94, 1.02),
      fontFamily: Fonts.sans,
    },
    tipsCard: {
      borderRadius: scale(16),
      backgroundColor: Palette.surface,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(14, 0.94, 1.02),
      paddingTop: vertical(14, 0.94, 1.02),
      paddingBottom: vertical(14, 0.94, 1.02),
    },
    tipsHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(8, 0.94, 1.02),
    },
    tipsTitle: {
      color: Palette.text,
      fontSize: scale(16, 0.94, 1.02),
      fontFamily: Fonts.display,
    },
    tipsDivider: {
      marginTop: vertical(12, 0.94, 1.02),
      marginBottom: vertical(12, 0.94, 1.02),
      height: 1,
      backgroundColor: Palette.line,
    },
    tipRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: scale(8, 0.94, 1.02),
      marginBottom: vertical(14, 0.94, 1.02),
    },
    tipBulletSlot: {
      width: scale(18, 0.94, 1.02),
      alignItems: 'center',
      paddingTop: vertical(5, 0.94, 1.02),
      flexShrink: 0,
    },
    tipBullet: {
      width: scale(15, 0.94, 1.02),
      height: scale(15, 0.94, 1.02),
      borderRadius: scale(7.5, 0.94, 1.02),
      backgroundColor: Palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tipTextWrap: {
      flex: 1,
      minWidth: 0,
    },
    tipTextBlock: {
      color: Palette.textMuted,
      fontSize: scale(14, 0.94, 1.02),
      lineHeight: scale(20, 0.94, 1.02),
      fontFamily: Fonts.sans,
      paddingRight: scale(6, 0.94, 1.02),
    },
    openKeyboardButton: {
      minHeight: vertical(54, 0.94, 1.02),
      borderRadius: scale(12, 0.94, 1.02),
      backgroundColor: Palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    openKeyboardText: {
      color: Palette.text,
      fontSize: scale(18, 0.94, 1.02),
      fontFamily: Fonts.display,
    },
    keyboardAnchorInput: {
      position: 'absolute',
      left: 0,
      bottom: 0,
      width: 1,
      height: 1,
      opacity: 0,
    },
  });
}
