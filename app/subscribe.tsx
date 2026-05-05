import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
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
import { getPackageBillingLabel, getPackageDisplayTitle } from '@/utils/subscriptions';

// Required by Apple Guideline 3.1.2 and Google Play subscription policy: terms
// and privacy policy must be reachable from the paywall.
const APPLE_TERMS_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';
const GOOGLE_TERMS_URL = 'https://chatmen-info.vercel.app/he/terms.html';
const TERMS_URL = Platform.OS === 'android' ? GOOGLE_TERMS_URL : APPLE_TERMS_URL;
const PRIVACY_URL = 'https://chatmen-info.vercel.app/he/privacy.html';

const APPLE_DISCLOSURE =
  'המנוי הוא מנוי בחידוש אוטומטי. התשלום יחויב לחשבון ה-Apple ID שלך עם אישור הרכישה. ' +
  'המנוי מתחדש אוטומטית באותו מחיר ובאותה תקופה אלא אם מבטלים אותו לפחות 24 שעות לפני ' +
  'תום התקופה הנוכחית. החשבון יחויב על החידוש בתוך 24 השעות שלפני תום התקופה. ' +
  'ניתן לנהל ולבטל את המנוי בהגדרות חשבון Apple ID במכשיר לאחר הרכישה.';

const GOOGLE_DISCLOSURE =
  'המנוי הוא מנוי בחידוש אוטומטי. התשלום יחויב לחשבון Google Play שלך עם אישור הרכישה. ' +
  'המנוי מתחדש אוטומטית באותו מחיר ובאותה תקופה אלא אם מבטלים אותו לפני תום התקופה הנוכחית. ' +
  'ניתן לנהל ולבטל את המנוי בכל עת דרך Google Play (חשבון → תשלומים ומנויים → מנויים).';

const SUBSCRIPTION_DISCLOSURE = Platform.OS === 'android' ? GOOGLE_DISCLOSURE : APPLE_DISCLOSURE;

function computeAnnualSavingsPercent(
  annual: PurchasesPackage | null,
  weekly: PurchasesPackage | null
): number | null {
  const annualPrice = annual?.product.price;
  const weeklyPrice = weekly?.product.price;

  if (!annualPrice || !weeklyPrice) {
    return null;
  }

  const equivalentAnnualAtWeeklyRate = weeklyPrice * 52;

  if (annualPrice >= equivalentAnnualAtWeeklyRate) {
    return null;
  }

  return Math.round((1 - annualPrice / equivalentAnnualAtWeeklyRate) * 100);
}

// Reuses the currency symbol/separator from a RevenueCat priceString so the
// derived per-week amount renders consistently with the storefront locale.
function formatPriceLike(template: string, value: number): string {
  const match = template.match(/-?[\d.,]+/);

  if (!match || match.index == null) {
    return value.toFixed(2);
  }

  const number = match[0];
  const usesCommaDecimal = number.includes(',') && !number.includes('.');
  const formatted = value.toFixed(2);
  const replacement = usesCommaDecimal ? formatted.replace('.', ',') : formatted;

  return `${template.slice(0, match.index)}${replacement}${template.slice(
    match.index + number.length
  )}`;
}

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
    weeklyPackage,
    restorePurchases,
    subscribe,
  } = useSubscription();
  const [selectedPackageIdentifier, setSelectedPackageIdentifier] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const planOptions = useMemo(
    () => [annualPackage, weeklyPackage].filter(Boolean) as PurchasesPackage[],
    [annualPackage, weeklyPackage]
  );

  const selectedPackage =
    planOptions.find((pkg) => pkg.identifier === selectedPackageIdentifier) ??
    annualPackage ??
    weeklyPackage ??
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
      title="הירשמו לצ'אטמן"
      subtitle=""
      footer={
        <View style={styles.footerActions}>
          <ScalePressable onPress={handleSignOut} scaleTo={0.985} style={styles.signOutButton}>
            <Text style={styles.signOutButtonText}>התנתקות</Text>
          </ScalePressable>
        </View>
      }>
      <View style={styles.featureList}>
        {[
          'ניתוח צילומי מסך חכם',
          'הצעות תגובה ופרסונות בזמן אמת',
          'הצעות מקלדת לאורך כל השיחות שלכם',
        ].map((feature) => (
          <View key={feature} style={styles.featureRow}>
            <View style={styles.featureDot} />
            <Text style={styles.featureText}>{feature}</Text>
          </View>
        ))}
      </View>

      <View style={styles.planList}>
        {planOptions.map((plan) => {
          const isSelected = selectedPackage?.identifier === plan.identifier;
          const isAnnual = plan.identifier === annualPackage?.identifier;
          const savingsPercent = isAnnual
            ? computeAnnualSavingsPercent(annualPackage, weeklyPackage)
            : null;
          const weeklyEquivalent = isAnnual ? plan.product.price / 52 : null;
          const headlinePrice =
            weeklyEquivalent != null
              ? formatPriceLike(plan.product.priceString, weeklyEquivalent)
              : plan.product.priceString;
          const showStrikethrough =
            isAnnual && savingsPercent != null && weeklyPackage != null;
          const billingLine = isAnnual
            ? `${getPackageBillingLabel(plan)} ${plan.product.priceString}`
            : getPackageBillingLabel(plan);

          return (
            <ScalePressable
              key={plan.identifier}
              onPress={() => setSelectedPackageIdentifier(plan.identifier)}
              scaleTo={0.985}
              style={[styles.planCard, isSelected && styles.planCardSelected]}>
              {isAnnual ? (
                <View pointerEvents="none" style={styles.planBadgeWrap}>
                  <View style={styles.planBadge}>
                    <Text style={styles.planBadgeText}>
                      {savingsPercent != null ? `חסכו ${savingsPercent}%` : 'מומלץ'}
                    </Text>
                  </View>
                </View>
              ) : null}

              <View style={styles.planHeaderRow}>
                <Text style={styles.planTitle}>{getPackageDisplayTitle(plan)}</Text>
              </View>

              <View style={styles.planPriceRow}>
                <Text style={styles.pricePeriod}>לשבוע</Text>
                <Text style={styles.priceCurrent}>{headlinePrice}</Text>
                {showStrikethrough ? (
                  <Text style={styles.priceStruck}>
                    {weeklyPackage.product.priceString}
                  </Text>
                ) : null}
              </View>
              <Text style={styles.planMeta}>{billingLine}</Text>
            </ScalePressable>
          );
        })}
      </View>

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

      <View style={styles.disclosure}>
        <Text style={styles.disclosureText}>{SUBSCRIPTION_DISCLOSURE}</Text>
        <View style={styles.disclosureLinks}>
          <ScalePressable
            onPress={() => void Linking.openURL(TERMS_URL)}
            scaleTo={0.96}
            style={styles.linkButton}>
            <Text style={styles.linkButtonText}>תנאי שימוש</Text>
          </ScalePressable>
          <Text style={styles.linkSeparator}>·</Text>
          <ScalePressable
            onPress={() => void Linking.openURL(PRIVACY_URL)}
            scaleTo={0.96}
            style={styles.linkButton}>
            <Text style={styles.linkButtonText}>מדיניות פרטיות</Text>
          </ScalePressable>
        </View>
      </View>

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
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: scale(12),
    },
    planCard: {
      flex: 1,
      minWidth: 0,
      borderRadius: scale(18),
      borderWidth: 1,
      borderColor: Palette.line,
      backgroundColor: '#151518',
      paddingHorizontal: scale(14),
      paddingVertical: vertical(16),
      gap: vertical(8),
    },
    planCardSelected: {
      borderColor: Palette.accent,
      backgroundColor: 'rgba(255,69,58,0.08)',
    },
    planBadgeWrap: {
      position: 'absolute',
      top: -scale(11),
      left: 0,
      right: 0,
      alignItems: 'center',
      zIndex: 1,
    },
    planBadge: {
      borderRadius: scale(999),
      backgroundColor: Palette.accent,
      paddingHorizontal: scale(10),
      paddingVertical: vertical(3),
      borderWidth: 1,
      borderColor: Palette.background,
    },
    planBadgeText: {
      color: Palette.text,
      fontSize: scale(11, 0.94, 1.02),
      lineHeight: scale(14, 0.94, 1.02),
      letterSpacing: scale(0.6, 0.92, 1.04),
      textTransform: 'uppercase',
      fontFamily: Fonts.display,
      includeFontPadding: false,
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
    planPriceRow: {
      flexDirection: 'row',
      alignItems: 'baseline',
      flexWrap: 'wrap',
      gap: scale(6),
    },
    pricePeriod: {
      color: Palette.textMuted,
      fontSize: scale(13, 0.94, 1.02),
      lineHeight: scale(18, 0.94, 1.02),
      fontFamily: Fonts.sans,
      includeFontPadding: false,
    },
    priceCurrent: {
      color: Palette.text,
      fontSize: scale(24, 0.9, 1.02),
      lineHeight: scale(28, 0.9, 1.02),
      fontFamily: Fonts.display,
      includeFontPadding: false,
    },
    priceStruck: {
      color: Palette.textMuted,
      fontSize: scale(15, 0.94, 1.02),
      lineHeight: scale(18, 0.94, 1.02),
      fontFamily: Fonts.sans,
      textDecorationLine: 'line-through',
      includeFontPadding: false,
    },
    planMeta: {
      color: Palette.textMuted,
      fontSize: scale(13, 0.94, 1.02),
      lineHeight: scale(18, 0.94, 1.02),
      fontFamily: Fonts.sans,
      textAlign: 'left',
      includeFontPadding: false,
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
    disclosure: {
      gap: vertical(8),
      paddingTop: vertical(8),
    },
    disclosureText: {
      color: Palette.textMuted,
      fontSize: scale(13, 0.94, 1.02),
      lineHeight: scale(18, 0.94, 1.02),
      fontFamily: Fonts.sans,
      textAlign: 'left',
    },
    disclosureLinks: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: scale(8),
    },
    linkButton: {
      paddingVertical: vertical(2),
      paddingHorizontal: scale(2),
    },
    linkButtonText: {
      color: Palette.text,
      fontSize: scale(12, 0.94, 1.02),
      lineHeight: scale(16, 0.94, 1.02),
      fontFamily: Fonts.display,
      includeFontPadding: false,
      textDecorationLine: 'underline',
    },
    linkSeparator: {
      color: Palette.textMuted,
      fontSize: scale(12, 0.94, 1.02),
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
