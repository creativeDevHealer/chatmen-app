import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  PermissionsAndroid,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { StartupScreen } from '@/components/startup-screen';
import { useKeyboardStatus } from '@/components/keyboard-status-context';
import { ScalePressable } from '@/components/ui/scale-pressable';
import { Fonts, Palette } from '@/constants/theme';
import { useResponsiveMetrics } from '@/utils/responsive';

const androidSetupSteps = [
  'פתחו את הגדרות המקלדת ב-Android',
  "הפעילו את Chatmen תחת 'ניהול מקלדות'",
  'חזרו לאפליקציה והמשיכו',
] as const;

const iosSetupSteps = [
  'לחצו על פתיחת הגדרות כדי לפתוח את הגדרות ה-iPhone',
  'עברו אל כללי > מקלדת > מקלדות > הוספת מקלדת חדשה',
  'הוסיפו את Chatmen Keyboard',
  'פתחו את Chatmen Keyboard והפעילו גישה מלאה',
  'פתחו פעם אחת שדה טקסט ועברו ל-Chatmen עם כפתור הגלובוס',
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

  // Android-only: the keyboard service needs READ_MEDIA_IMAGES (or
  // READ_EXTERNAL_STORAGE on API < 33) to observe MediaStore for new
  // screenshots. The service is not an Activity so it can't request
  // permissions itself — the host app has to ask.
  useEffect(() => {
    if (Platform.OS !== 'android') {
      return;
    }

    const apiLevel = typeof Platform.Version === 'number' ? Platform.Version : 0;
    const target =
      apiLevel >= 33
        ? PermissionsAndroid.PERMISSIONS.READ_MEDIA_IMAGES
        : PermissionsAndroid.PERMISSIONS.READ_EXTERNAL_STORAGE;

    let cancelled = false;

    void (async () => {
      try {
        const already = await PermissionsAndroid.check(target);
        if (already || cancelled) {
          return;
        }
        await PermissionsAndroid.request(target, {
          title: 'גישה לתמונות',
          message:
            'מקלדת Chatmen צריכה גישה לתמונות כדי לזהות צילומי מסך אוטומטית.',
          buttonPositive: 'אישור',
          buttonNegative: 'ביטול',
        });
      } catch {
        // Permission request can fail on misconfigured devices; the keyboard
        // simply won't auto-detect screenshots until granted via Settings.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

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
      ? 'המקלדת עדיין לא אומתה'
      : isIos && !hasFullAccess
        ? 'גישה מלאה לא מופעלת'
        : isEnabled
          ? 'המקלדת פעילה'
          : 'המקלדת לא פעילה';
  const statusCopy = isEnabled
    ? isIos
      ? hasFullAccess
        ? 'Chatmen הופעלה לאחרונה עם גישה מלאה. אפשר לעבור אליה עם כפתור הגלובוס בכל שדה טקסט.'
        : 'Chatmen נפתחה פעם אחת, אבל גישה מלאה עדיין כבויה. הפעילו גישה מלאה בהגדרות iPhone וחזרו לכאן.'
      : 'Chatmen פעילה. חזרו לכאן אחרי שבחרתם אותה בהגדרות המקלדת של Android.'
    : isIos
      ? 'ב-iPhone, Chatmen מאומתת רק אחרי מעבר ראשון אליה בשדה טקסט. אם כבר הוספתם והפעלתם גישה מלאה, עברו פעם אחת עם כפתור הגלובוס וחזרו לכאן.'
      : 'פתחו הגדרות, הפעילו את Chatmen, ואז חזרו לאפליקציה.';

  return (
    <StartupScreen
      title="הפעלת מקלדת Chatmen"
      subtitle={
        isIntroOnly
          ? 'הגדירו קודם את מקלדת ה-iPhone ואז המשיכו להתחברות. תמיד אפשר להשלים את המעבר אחר כך בלשונית המקלדת.'
          : isIos
          ? 'צריך להוסיף את Chatmen בהגדרות המקלדת של iPhone ולהפעיל גישה מלאה לפני פתיחת שאר האפליקציה.'
          : 'צריך להפעיל את מקלדת Chatmen בהגדרות Android לפני פתיחת שאר האפליקציה.'
      }
      footer={
        <View style={styles.footerNote}>
          <Text style={styles.footerNoteText}>
            {isIntroOnly
              ? 'ב-iPhone אמיתי האפליקציה פותחת קודם את ההגדרות. משם ממשיכים לכללי > מקלדת כדי להוסיף את Chatmen ולהפעיל גישה מלאה.'
              : 'ב-iPhone האפליקציה פותחת הגדרות אוטומטית בפעם הראשונה שמסך זה מופיע, ואז משלימים שם את שלבי המקלדת.'}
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
              <Text style={styles.primaryButtonText}>פתיחת הגדרות</Text>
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
              {isIntroOnly ? 'סיימתי את ההגדרה' : 'רענון סטטוס'}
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
