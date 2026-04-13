import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { PurchasesPackage } from 'react-native-purchases';

import { useSession } from '@/components/session-context';
import { StartupScreen } from '@/components/startup-screen';
import { useSubscription } from '@/components/subscription-context';
import { ScalePressable } from '@/components/ui/scale-pressable';
import { Fonts, Palette } from '@/constants/theme';
import { useResponsiveMetrics } from '@/utils/responsive';
import { getPackageDisplayTitle, getTrialLabel } from '@/utils/subscriptions';

export default function SubscribeScreen() {
  const ui = useResponsiveMetrics();
  const styles = getStyles(ui.scale, ui.vertical);
  const { signOut } = useSession();
  const {
    annualPackage,
    configurationError,
    error,
    isPurchasing,
    isRestoring,
    monthlyPackage,
    restorePurchases,
    subscribe,
  } = useSubscription();
  const [selectedPackageIdentifier, setSelectedPackageIdentifier] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const planOptions = useMemo(
    () => [annualPackage, monthlyPackage].filter(Boolean) as PurchasesPackage[],
    [annualPackage, monthlyPackage]
  );

  const selectedPackage =
    planOptions.find((pkg) => pkg.identifier === selectedPackageIdentifier) ??
    annualPackage ??
    monthlyPackage ??
    null;

  useEffect(() => {
    if (!selectedPackage) {
      setSelectedPackageIdentifier(null);
      return;
    }

    if (!selectedPackageIdentifier || !planOptions.some((pkg) => pkg.identifier === selectedPackageIdentifier)) {
      setSelectedPackageIdentifier(selectedPackage.identifier);
    }
  }, [planOptions, selectedPackage, selectedPackageIdentifier]);

  const selectedTrialLabel = getTrialLabel(selectedPackage);
  const paywallHeadline =
    selectedTrialLabel && selectedTrialLabel.toLowerCase().includes('3-days')
      ? 'התחילו ניסיון חינם ל-3 ימים'
      : selectedTrialLabel
        ? `התחילו ${selectedTrialLabel.toLowerCase()}`
        : 'פתיחת Chatmen Pro';
  const combinedError = actionError ?? error ?? configurationError;

  const handleSubscribe = async () => {
    if (!selectedPackage) {
      setActionError('מוצרי המנוי עדיין לא זמינים. נסו לרענן.');
      return;
    }

    setActionError(null);

    try {
      await subscribe(selectedPackage);
    } catch (nextError) {
      setActionError(
        nextError instanceof Error ? nextError.message : 'לא ניתן להתחיל את המנוי כרגע.'
      );
    }
  };

  const handleRestore = async () => {
    setActionError(null);

    try {
      await restorePurchases();
    } catch (nextError) {
      setActionError(
        nextError instanceof Error ? nextError.message : 'לא ניתן לשחזר רכישות כרגע.'
      );
    }
  };

  const handleSignOut = async () => {
    setActionError(null);

    try {
      await signOut();
    } catch (nextError) {
      setActionError(nextError instanceof Error ? nextError.message : 'לא ניתן להתנתק כרגע.');
    }
  };

  return (
    <StartupScreen
      title={paywallHeadline}
      subtitle=""
      footer={
        <View style={styles.footerActions}>
          <ScalePressable onPress={handleSignOut} scaleTo={0.985} style={styles.signOutButton}>
            <Text style={styles.signOutButtonText}>התנתקות</Text>
          </ScalePressable>
        </View>
      }>
      <View style={styles.heroCard}>
        <Text style={styles.heroEyebrow}>נדרש מנוי</Text>
        <Text style={styles.heroBody}>
          {selectedTrialLabel
            ? `${selectedTrialLabel} לפני תחילת החיוב, ואז ממשיכים עם התכנית שתבחרו למטה.`
            : 'בחרו את התכנית שמתאימה לכם ושמרו על גישה מלאה ל-Chatmen.'}
        </Text>
      </View>

      <View style={styles.featureList}>
        {[
          'ניתוח צילומי מסך עם Gemini',
          'הצעות תגובה ופרסונות בזמן אמת',
          'הצעות מקלדת לאורך כל השיחות שלכם',
        ].map((feature) => (
          <View key={feature} style={styles.featureRow}>
            <View style={styles.featureDot} />
            <Text style={styles.featureText}>{feature}</Text>
          </View>
        ))}
      </View>

      <ScrollView
        contentContainerStyle={styles.planList}
        horizontal
        showsHorizontalScrollIndicator={false}>
        {planOptions.map((plan) => {
          const isSelected = selectedPackage?.identifier === plan.identifier;
          const trialLabel = getTrialLabel(plan);

          return (
            <ScalePressable
              key={plan.identifier}
              onPress={() => setSelectedPackageIdentifier(plan.identifier)}
              scaleTo={0.985}
              style={[styles.planCard, isSelected && styles.planCardSelected]}>
              <View style={styles.planHeaderRow}>
                <Text style={styles.planTitle}>{getPackageDisplayTitle(plan)}</Text>
                {trialLabel ? (
                  <View style={styles.planBadge}>
                    <Text style={styles.planBadgeText}>{trialLabel}</Text>
                  </View>
                ) : null}
              </View>

              <Text style={styles.planPrice}>{plan.product.priceString}</Text>
              <Text style={styles.planMeta}>
                {plan.product.subscriptionPeriod
                  ? `${plan.product.subscriptionPeriod.replace('P', '').toLowerCase()} חיוב`
                  : 'מנוי'}
              </Text>
              <Text style={styles.planDescription}>
                {plan.product.description?.trim() ||
                  `${getPackageDisplayTitle(plan)} access for Chatmen.`}
              </Text>
            </ScalePressable>
          );
        })}
      </ScrollView>

      {combinedError ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{combinedError}</Text>
        </View>
      ) : null}

      {Platform.OS === 'web' ? (
        <View style={styles.noticeBanner}>
          <Text style={styles.noticeText}>
            רכישות זמינות באפליקציות Native של iOS ו-Android. התחברו במובייל כדי להפעיל תכנית.
          </Text>
        </View>
      ) : null}

      <ScalePressable
        disabled={!selectedPackage || isPurchasing || !!configurationError}
        onPress={handleSubscribe}
        scaleTo={0.985}
        style={[
          styles.primaryButton,
          (!selectedPackage || isPurchasing || configurationError) && styles.buttonDisabled,
        ]}>
        {isPurchasing ? (
          <ActivityIndicator color={Palette.text} size="small" />
        ) : (
          <Text style={styles.primaryButtonText}>המשך</Text>
        )}
      </ScalePressable>

      <ScalePressable
        disabled={isRestoring || !!configurationError}
        onPress={handleRestore}
        scaleTo={0.985}
        style={[styles.secondaryButton, (isRestoring || configurationError) && styles.buttonDisabled]}>
        {isRestoring ? (
          <ActivityIndicator color={Palette.text} size="small" />
        ) : (
          <Text style={styles.secondaryButtonText}>שחזור רכישות</Text>
        )}
      </ScalePressable>
    </StartupScreen>
  );
}

function getStyles(
  scale: (size: number, minFactor?: number, maxFactor?: number) => number,
  vertical: (size: number, minFactor?: number, maxFactor?: number) => number
) {
  return StyleSheet.create({
    heroCard: {
      borderRadius: scale(18),
      backgroundColor: Palette.surfaceElevated,
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.06)',
      paddingHorizontal: scale(16),
      paddingVertical: vertical(16),
      gap: vertical(8),
      textAlign:'left'
    },
    heroEyebrow: {
      color: Palette.gold,
      fontSize: scale(12, 0.94, 1.02),
      letterSpacing: scale(1, 0.92, 1.04),
      textTransform: 'uppercase',
      fontFamily: Fonts.display,
      lineHeight: scale(15, 0.94, 1.02),
      includeFontPadding: false,
      textAlign:'left'
    },
    heroBody: {
      color: Palette.text,
      fontSize: scale(15, 0.94, 1.02),
      lineHeight: scale(22, 0.94, 1.02),
      fontFamily: Fonts.sans,
      textAlign: 'left'
    },
    featureList: {
      gap: vertical(10),
      paddingTop: vertical(4),
    },
    featureRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: scale(10),
    },
    featureDot: {
      width: scale(8),
      height: scale(8),
      borderRadius: scale(4),
      backgroundColor: Palette.accent,
      flexShrink: 0,
    },
    featureText: {
      flex: 1,
      color: Palette.text,
      fontSize: scale(14.5, 0.94, 1.02),
      lineHeight: scale(20, 0.94, 1.02),
      fontFamily: Fonts.sans,
      textAlign:'left'
    },
    planList: {
      gap: scale(12),
      paddingRight: scale(4),
    },
    planCard: {
      width: scale(228, 0.9, 1.04),
      borderRadius: scale(18),
      borderWidth: 1,
      borderColor: Palette.line,
      backgroundColor: '#151518',
      paddingHorizontal: scale(16),
      paddingVertical: vertical(16),
      gap: vertical(8),
    },
    planCardSelected: {
      borderColor: Palette.accent,
      backgroundColor: 'rgba(255,69,58,0.08)',
    },
    planHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: scale(10),
    },
    planTitle: {
      color: Palette.text,
      fontSize: scale(17, 0.94, 1.02),
      fontFamily: Fonts.display,
      lineHeight: scale(21, 0.94, 1.02),
      includeFontPadding: false,
      textAlign:'left'
    },
    planBadge: {
      borderRadius: scale(999),
      backgroundColor: Palette.goldSurface,
      paddingHorizontal: scale(10),
      paddingVertical: vertical(6),
    },
    planBadgeText: {
      color: Palette.gold,
      fontSize: scale(11.5, 0.94, 1.02),
      fontFamily: Fonts.display,
      lineHeight: scale(14, 0.94, 1.02),
      includeFontPadding: false,
      textAlign:'left'
    },
    planPrice: {
      color: Palette.text,
      fontSize: scale(28, 0.9, 1.02),
      lineHeight: scale(32, 0.9, 1.02),
      fontFamily: Fonts.display,
      includeFontPadding: false,
      textAlign:'left'
    },
    planMeta: {
      color: Palette.textMuted,
      fontSize: scale(13, 0.94, 1.02),
      lineHeight: scale(16, 0.94, 1.02),
      textTransform: 'uppercase',
      letterSpacing: scale(0.9, 0.92, 1.04),
      fontFamily: Fonts.display,
      textAlign:'left',
      includeFontPadding: false,
    },
    planDescription: {
      color: Palette.textMuted,
      fontSize: scale(14, 0.94, 1.02),
      lineHeight: scale(20, 0.94, 1.02),
      fontFamily: Fonts.sans,
      textAlign:'left'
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
      backgroundColor: 'rgba(255,255,255,0.05)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.08)',
      paddingHorizontal: scale(16),
      paddingVertical: vertical(13),
    },
    noticeText: {
      color: Palette.textMuted,
      fontSize: scale(14, 0.94, 1.02),
      lineHeight: scale(20, 0.94, 1.02),
      fontFamily: Fonts.sans,
    },
    primaryButton: {
      minHeight: vertical(56, 0.94, 1.02),
      borderRadius: scale(18),
      backgroundColor: Palette.accent,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: vertical(4),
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
    buttonDisabled: {
      opacity: 0.7,
    },
    primaryButtonText: {
      color: Palette.text,
      fontSize: scale(16, 0.94, 1.02),
      fontFamily: Fonts.display,
      lineHeight: scale(20, 0.94, 1.02),
      includeFontPadding: false,
    },
    secondaryButtonText: {
      color: Palette.text,
      fontSize: scale(15, 0.94, 1.02),
      fontFamily: Fonts.display,
      lineHeight: scale(19, 0.94, 1.02),
      includeFontPadding: false,
    },
    footerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: scale(10),
      flexWrap: 'wrap',
    },
    signOutButton: {
      minHeight: vertical(40, 0.94, 1.02),
      borderRadius: scale(999),
      paddingHorizontal: scale(10),
      alignItems: 'center',
      justifyContent: 'center',
    },
    signOutButtonText: {
      color: Palette.textMuted,
      fontSize: scale(14, 0.94, 1.02),
      fontFamily: Fonts.display,
      lineHeight: scale(17, 0.94, 1.02),
      includeFontPadding: false,
    },
  });
}
