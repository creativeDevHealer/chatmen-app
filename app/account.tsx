import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { AppScreen } from '@/components/app-screen';
import { useSession } from '@/components/session-context';
import { useSubscription } from '@/components/subscription-context';
import { Reveal } from '@/components/ui/reveal';
import { ScalePressable } from '@/components/ui/scale-pressable';
import { Fonts, Palette } from '@/constants/theme';
import { useResponsiveMetrics } from '@/utils/responsive';
import { createStripePortalUrl, getSubscriptionSource } from '@/utils/subscriptions';

const FALLBACK_ANDROID_PACKAGE = 'com.dply.chatmen';

export default function AccountScreen() {
  const ui = useResponsiveMetrics();
  const styles = getStyles(ui.scale, ui.vertical);
  const router = useRouter();
  const { signOut, profile, user } = useSession();
  const {
    configurationError,
    error,
    hasActiveSubscription,
    isRefreshing,
    isRestoring,
    refresh,
    restorePurchases,
    subscription,
  } = useSubscription();

  const subscriptionSource = useMemo(() => getSubscriptionSource(subscription), [subscription]);
  const isStripeSubscription = subscriptionSource === 'stripe';
  const isTranzilaSubscription = subscriptionSource === 'tranzila';
  const [isOpeningPortal, setIsOpeningPortal] = useState(false);
  const [portalError, setPortalError] = useState<string | null>(null);

  const subscriptionStatus = useMemo(() => {
    if (configurationError) {
      return 'המנוי לא מוגדר';
    }

    if (hasActiveSubscription) {
      return 'פעיל';
    }

    return 'לא פעיל';
  }, [configurationError, hasActiveSubscription]);

  const storeManageUrl = useMemo(() => {
    if (subscriptionSource === 'apple') {
      return 'https://apps.apple.com/account/subscriptions';
    }

    if (subscriptionSource === 'google') {
      const packageName =
        Constants.expoConfig?.android?.package ?? FALLBACK_ANDROID_PACKAGE;
      return `https://play.google.com/store/account/subscriptions?package=${packageName}`;
    }

    if (subscriptionSource === 'unknown') {
      if (Platform.OS === 'ios') {
        return 'https://apps.apple.com/account/subscriptions';
      }

      if (Platform.OS === 'android') {
        const packageName =
          Constants.expoConfig?.android?.package ?? FALLBACK_ANDROID_PACKAGE;
        return `https://play.google.com/store/account/subscriptions?package=${packageName}`;
      }
    }

    return null;
  }, [subscriptionSource]);

  const handleManagePress = async () => {
    if (isStripeSubscription) {
      setPortalError(null);
      setIsOpeningPortal(true);
      try {
        const url = await createStripePortalUrl();
        await WebBrowser.openBrowserAsync(url, {
          presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
        });
        // Refresh on return so cancellation/upgrade reflect immediately.
        await refresh();
      } catch (nextError) {
        setPortalError(
          nextError instanceof Error ? nextError.message : 'לא הצלחנו לפתוח את עמוד ניהול המנוי.'
        );
      } finally {
        setIsOpeningPortal(false);
      }
      return;
    }

    if (storeManageUrl) {
      await Linking.openURL(storeManageUrl);
    }
  };

  const manageButtonDisabled = isStripeSubscription
    ? isOpeningPortal
    : !storeManageUrl;

  const handleRestorePress = async () => {
    await restorePurchases();
  };

  const handleRefreshPress = async () => {
    await refresh();
  };

  const handleSignOut = async () => {
    await signOut();
  };

  const statusDate = subscription?.expires_at;
  const renewalLabel = subscription?.will_renew === false && statusDate
    ? `מסתיים ב־${new Date(statusDate).toLocaleDateString()}`
    : statusDate
      ? `מתחדש עד ${new Date(statusDate).toLocaleDateString()}`
      : null;
  const statusDetail = renewalLabel
    ? renewalLabel
    : subscription?.product_identifier
      ? `תוכנית: ${subscription.product_identifier}`
      : isStripeSubscription
        ? 'המנוי מנוהל דרך Chatmen Web (Stripe)'
        : isTranzilaSubscription
          ? 'המנוי מנוהל דרך רכישת הווב של Chatmen'
          : 'אין תוכנית פעילה';

  const accountEmail = profile?.email ?? user?.email ?? 'אין כתובת אימייל';

  return (
    <AppScreen scroll showBack onBack={() => router.back()}>
      <Reveal delay={40} duration={360} from="left">
        <View style={styles.header}>
          <Text style={styles.title}>חשבון</Text>
          <Text style={styles.subtitle}>ניהול המנוי וסטטוס החשבון שלך.</Text>
        </View>
      </Reveal>

      <Reveal delay={80} duration={360} from="bottom">
        <View style={styles.card}>
          <View style={styles.row}>
            <MaterialIcons
              name="account-circle"
              size={ui.scale(22)}
              color={Palette.text}
            />
            <View style={styles.rowContent}>
              <Text style={styles.label}>מחובר/ת כ</Text>
              <Text style={styles.value}>{accountEmail}</Text>
            </View>
          </View>

          <View style={styles.separator} />

          <View style={styles.row}>
            <MaterialIcons
              name="workspace-premium"
              size={ui.scale(22)}
              color={Palette.accent}
            />
            <View style={styles.rowContent}>
              <Text style={styles.label}>סטטוס מנוי</Text>
              <Text style={styles.value}>{subscriptionStatus}</Text>
              <Text style={styles.meta}>{statusDetail}</Text>
            </View>
          </View>
        </View>
      </Reveal>

      {(error || configurationError || portalError) && (
        <Reveal delay={110} duration={320} from="bottom">
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{portalError ?? error ?? configurationError}</Text>
          </View>
        </Reveal>
      )}

      <Reveal delay={130} duration={340} from="bottom">
        <View style={styles.actions}>
          {isStripeSubscription ? (
            <>
              <ScalePressable
                onPress={handleManagePress}
                disabled={manageButtonDisabled}
                scaleTo={0.985}
                style={[styles.primaryButton, manageButtonDisabled && styles.buttonDisabled]}>
                {isOpeningPortal ? (
                  <ActivityIndicator color={Palette.text} size="small" />
                ) : (
                  <Text style={styles.primaryButtonText}>ניהול מנוי</Text>
                )}
              </ScalePressable>

              <View style={styles.noticeBanner}>
                <Text style={styles.noticeText}>
                  לחיצה על &quot;ניהול מנוי&quot; פותחת את עמוד הניהול המאובטח של Stripe
                  שבו תוכל/י לבטל מנוי, להחליף תוכנית או לעדכן אמצעי תשלום.
                </Text>
              </View>
            </>
          ) : isTranzilaSubscription ? (
            <View style={styles.noticeBanner}>
              <Text style={styles.noticeText}>
                המנוי שלך מנוהל דרך רכישת הווב של Chatmen ואין צורך בשחזור רכישות מחנות
                האפליקציות.
              </Text>
            </View>
          ) : (
            <>
              <ScalePressable
                onPress={handleManagePress}
                disabled={manageButtonDisabled}
                scaleTo={0.985}
                style={[styles.primaryButton, manageButtonDisabled && styles.buttonDisabled]}>
                <Text style={styles.primaryButtonText}>ניהול מנוי</Text>
              </ScalePressable>

              <ScalePressable
                onPress={handleRestorePress}
                disabled={isRestoring}
                scaleTo={0.985}
                style={[styles.secondaryButton, isRestoring && styles.buttonDisabled]}>
                {isRestoring ? (
                  <ActivityIndicator color={Palette.text} size="small" />
                ) : (
                  <Text style={styles.secondaryButtonText}>שחזור רכישות</Text>
                )}
              </ScalePressable>
            </>
          )}

          <ScalePressable
            onPress={handleRefreshPress}
            disabled={isRefreshing}
            scaleTo={0.985}
            style={[styles.secondaryButton, isRefreshing && styles.buttonDisabled]}>
            {isRefreshing ? (
              <ActivityIndicator color={Palette.text} size="small" />
            ) : (
              <Text style={styles.secondaryButtonText}>רענון סטטוס</Text>
            )}
          </ScalePressable>

          <ScalePressable onPress={handleSignOut} scaleTo={0.985} style={styles.linkButton}>
            <Text style={styles.linkButtonText}>התנתקות</Text>
          </ScalePressable>
        </View>
      </Reveal>
    </AppScreen>
  );
}

function getStyles(
  scale: (size: number, minFactor?: number, maxFactor?: number) => number,
  vertical: (size: number, minFactor?: number, maxFactor?: number) => number
) {
  return StyleSheet.create({
    header: {
      gap: vertical(6),
      marginBottom: vertical(18),
    },
    title: {
      color: Palette.text,
      fontSize: scale(28, 0.92, 1.02),
      lineHeight: scale(34, 0.92, 1.02),
      fontFamily: Fonts.display,
      includeFontPadding: false,
      textAlign: 'left',
    },
    subtitle: {
      color: Palette.textMuted,
      fontSize: scale(15, 0.94, 1.02),
      lineHeight: scale(21, 0.94, 1.02),
      fontFamily: Fonts.sans,
      textAlign: 'left',
    },
    card: {
      borderRadius: scale(18),
      backgroundColor: Palette.surfaceElevated,
      borderWidth: 1,
      borderColor: Palette.line,
      paddingHorizontal: scale(16),
      paddingVertical: vertical(16),
      gap: vertical(16),
    },
    row: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: scale(12),
    },
    rowContent: {
      flex: 1,
      minWidth: 0,
      gap: vertical(4),
    },
    label: {
      color: Palette.textMuted,
      fontSize: scale(12, 0.94, 1.02),
      letterSpacing: scale(0.8, 0.92, 1.04),
      textTransform: 'uppercase',
      fontFamily: Fonts.display,
      includeFontPadding: false,
      textAlign: 'left',
    },
    value: {
      color: Palette.text,
      fontSize: scale(16, 0.94, 1.02),
      lineHeight: scale(22, 0.94, 1.02),
      fontFamily: Fonts.display,
      includeFontPadding: false,
      textAlign: 'left',
    },
    meta: {
      color: Palette.textMuted,
      fontSize: scale(13, 0.94, 1.02),
      lineHeight: scale(18, 0.94, 1.02),
      fontFamily: Fonts.sans,
      textAlign: 'left',
    },
    separator: {
      height: 1,
      backgroundColor: Palette.line,
      opacity: 0.6,
    },
    errorBanner: {
      borderRadius: scale(14),
      backgroundColor: 'rgba(255,69,58,0.1)',
      borderWidth: 1,
      borderColor: 'rgba(255,69,58,0.24)',
      paddingHorizontal: scale(14),
      paddingVertical: vertical(12),
      marginTop: vertical(16),
    },
    errorText: {
      color: Palette.accentStrong,
      fontSize: scale(14, 0.94, 1.02),
      lineHeight: scale(20, 0.94, 1.02),
      fontFamily: Fonts.sans,
      textAlign: 'left',
    },
    noticeBanner: {
      borderRadius: scale(14),
      backgroundColor: 'rgba(255,255,255,0.05)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.08)',
      paddingHorizontal: scale(14),
      paddingVertical: vertical(12),
    },
    noticeText: {
      color: Palette.textMuted,
      fontSize: scale(14, 0.94, 1.02),
      lineHeight: scale(20, 0.94, 1.02),
      fontFamily: Fonts.sans,
      textAlign: 'left',
    },
    actions: {
      marginTop: vertical(20),
      gap: vertical(12),
    },
    primaryButton: {
      minHeight: vertical(54, 0.94, 1.02),
      borderRadius: scale(18),
      backgroundColor: Palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    primaryButtonText: {
      color: Palette.text,
      fontSize: scale(16, 0.94, 1.02),
      lineHeight: scale(20, 0.94, 1.02),
      fontFamily: Fonts.display,
      includeFontPadding: false,
      textAlign: 'left',
    },
    secondaryButton: {
      minHeight: vertical(50, 0.94, 1.02),
      borderRadius: scale(16),
      borderWidth: 1,
      borderColor: Palette.line,
      backgroundColor: Palette.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    secondaryButtonText: {
      color: Palette.text,
      fontSize: scale(15, 0.94, 1.02),
      lineHeight: scale(19, 0.94, 1.02),
      fontFamily: Fonts.display,
      includeFontPadding: false,
      textAlign: 'left',
    },
    linkButton: {
      minHeight: vertical(44, 0.94, 1.02),
      alignItems: 'center',
      justifyContent: 'center',
    },
    linkButtonText: {
      color: Palette.textMuted,
      fontSize: scale(14, 0.94, 1.02),
      lineHeight: scale(18, 0.94, 1.02),
      fontFamily: Fonts.display,
      includeFontPadding: false,
      textAlign: 'left',
    },
    buttonDisabled: {
      opacity: 0.7,
    },
  });
}
