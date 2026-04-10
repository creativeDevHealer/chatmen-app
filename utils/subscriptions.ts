import { NativeModules, Platform } from 'react-native';
import Purchases, {
  CustomerInfo,
  LOG_LEVEL,
  PACKAGE_TYPE,
  PurchasesEntitlementInfo,
  PurchasesOffering,
  PurchasesPackage,
} from 'react-native-purchases';

import type { Database, Json } from '@/types/supabase';
import { supabase } from '@/utils/supabase';

export type BillingSubscription = Database['public']['Tables']['billing_subscriptions']['Row'];
export type BillingSubscriptionInsert =
  Database['public']['Tables']['billing_subscriptions']['Insert'];
export type BillingSubscriptionAccessLevel = BillingSubscription['access_level'];

export type SubscriptionOfferingOptions = {
  annual: PurchasesPackage | null;
  current: PurchasesOffering | null;
  monthly: PurchasesPackage | null;
};

const revenueCatIosApiKey = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY?.trim() || null;
const revenueCatAndroidApiKey =
  process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY?.trim() || null;
const revenueCatEntitlementId =
  process.env.EXPO_PUBLIC_REVENUECAT_ENTITLEMENT_ID?.trim() || 'chatmen_pro';
const revenueCatOfferingId = process.env.EXPO_PUBLIC_REVENUECAT_OFFERING_ID?.trim() || null;

let hasConfiguredRevenueCat = false;
let configuredRevenueCatUserId: string | null = null;
let hasAppliedRevenueCatLogLevel = false;

function hasRevenueCatNativeModule() {
  if (!isNativeSubscriptionPlatform()) {
    return false;
  }

  return Boolean(NativeModules.RNPurchases);
}

export function isNativeSubscriptionPlatform() {
  return Platform.OS === 'ios' || Platform.OS === 'android';
}

export function getRevenueCatEntitlementId() {
  return revenueCatEntitlementId;
}

export function getRevenueCatConfigurationError() {
  if (!isNativeSubscriptionPlatform()) {
    return null;
  }

  if (!getRevenueCatApiKey()) {
    return 'Missing RevenueCat API key. Add the iOS and Android public SDK keys to your env.';
  }

  if (!hasRevenueCatNativeModule()) {
    if (Platform.OS === 'ios') {
      return 'RevenueCat is not included in this iOS build. Reinstall pods on your Mac with `npx pod-install`, then rebuild the iOS app. Expo Go will not work for purchases.';
    }

    return 'RevenueCat is not included in this Android build. Rebuild the native app after installing react-native-purchases.';
  }

  return null;
}

export async function ensureRevenueCatConfigured(
  appUserId?: string | null,
  email?: string | null
) {
  if (!isNativeSubscriptionPlatform()) {
    return false;
  }

  const apiKey = getRevenueCatApiKey();

  if (!apiKey || !hasRevenueCatNativeModule()) {
    return false;
  }

  if (!hasConfiguredRevenueCat) {
    Purchases.configure({
      apiKey,
      appUserID: appUserId ?? undefined,
    });
    hasConfiguredRevenueCat = true;
    configuredRevenueCatUserId = appUserId ?? null;
  }

  if (!hasAppliedRevenueCatLogLevel) {
    hasAppliedRevenueCatLogLevel = true;
    await Purchases.setLogLevel(__DEV__ ? LOG_LEVEL.DEBUG : LOG_LEVEL.INFO).catch(() => {});
  }

  if (appUserId) {
    const currentUserId = await Purchases.getAppUserID().catch(() => configuredRevenueCatUserId);

    if (currentUserId !== appUserId) {
      await Purchases.logIn(appUserId);
    }

    configuredRevenueCatUserId = appUserId;

    if (email) {
      await Purchases.setEmail(email).catch(() => {});
    }
  }

  return true;
}

export async function resetRevenueCatCustomer() {
  if (!hasConfiguredRevenueCat || !isNativeSubscriptionPlatform()) {
    configuredRevenueCatUserId = null;
    return;
  }

  await Purchases.logOut().catch(() => {});
  configuredRevenueCatUserId = null;
}

export async function getBillingSubscription(userId: string): Promise<BillingSubscription | null> {
  const { data, error } = await supabase
    .from('billing_subscriptions')
    .select(
      [
        'user_id',
        'entitlement_id',
        'access_level',
        'is_active',
        'trial_active',
        'will_renew',
        'product_identifier',
        'store',
        'period_type',
        'expires_at',
        'trial_ends_at',
        'latest_purchase_at',
        'original_purchase_at',
        'revenuecat_original_app_user_id',
        'sync_source',
        'sync_payload',
        'created_at',
        'updated_at',
      ].join(', ')
    )
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data as BillingSubscription | null;
}

export async function syncRevenueCatSubscription(
  userId: string,
  customerInfo: CustomerInfo
): Promise<BillingSubscription> {
  const payload = buildBillingSubscriptionPayload(userId, customerInfo);

  const { data, error } = await supabase
    .from('billing_subscriptions')
    .upsert(payload, { onConflict: 'user_id' })
    .select(
      [
        'user_id',
        'entitlement_id',
        'access_level',
        'is_active',
        'trial_active',
        'will_renew',
        'product_identifier',
        'store',
        'period_type',
        'expires_at',
        'trial_ends_at',
        'latest_purchase_at',
        'original_purchase_at',
        'revenuecat_original_app_user_id',
        'sync_source',
        'sync_payload',
        'created_at',
        'updated_at',
      ].join(', ')
    )
    .single();

  if (error) {
    throw error;
  }

  return data as unknown as BillingSubscription;
}

export async function refreshRevenueCatSubscription(
  userId: string,
  email?: string | null
): Promise<BillingSubscription> {
  const configured = await ensureRevenueCatConfigured(userId, email);
  if (!configured) {
    throw new Error(getRevenueCatConfigurationError() ?? 'RevenueCat is not configured.');
  }
  const customerInfo = await Purchases.getCustomerInfo();
  return syncRevenueCatSubscription(userId, customerInfo);
}

export async function purchaseRevenueCatPackage(
  userId: string,
  selectedPackage: PurchasesPackage,
  email?: string | null
): Promise<BillingSubscription> {
  const configured = await ensureRevenueCatConfigured(userId, email);
  if (!configured) {
    throw new Error(getRevenueCatConfigurationError() ?? 'RevenueCat is not configured.');
  }
  const result = await Purchases.purchasePackage(selectedPackage);
  return syncRevenueCatSubscription(userId, result.customerInfo);
}

export async function restoreRevenueCatSubscription(
  userId: string,
  email?: string | null
): Promise<BillingSubscription> {
  const configured = await ensureRevenueCatConfigured(userId, email);
  if (!configured) {
    throw new Error(getRevenueCatConfigurationError() ?? 'RevenueCat is not configured.');
  }
  const customerInfo = await Purchases.restorePurchases();
  return syncRevenueCatSubscription(userId, customerInfo);
}

export async function showManageSubscriptions(): Promise<boolean> {
  if (!isNativeSubscriptionPlatform()) {
    return false;
  }

  if (!hasRevenueCatNativeModule()) {
    return false;
  }

  try {
    await Purchases.showManageSubscriptions();
    return true;
  } catch {
    return false;
  }
}

export async function getRevenueCatOfferingOptions() {
  if (!isNativeSubscriptionPlatform()) {
    return {
      annual: null,
      current: null,
      monthly: null,
    } satisfies SubscriptionOfferingOptions;
  }

  const configured = await ensureRevenueCatConfigured();

  if (!configured) {
    return {
      annual: null,
      current: null,
      monthly: null,
    } satisfies SubscriptionOfferingOptions;
  }

  const offerings = await Purchases.getOfferings();
  const current =
    (revenueCatOfferingId ? offerings.all[revenueCatOfferingId] ?? null : null) ?? offerings.current;

  return {
    annual:
      current?.annual ??
      current?.availablePackages.find((pkg) => pkg.packageType === PACKAGE_TYPE.ANNUAL) ??
      null,
    current,
    monthly:
      current?.monthly ??
      current?.availablePackages.find((pkg) => pkg.packageType === PACKAGE_TYPE.MONTHLY) ??
      null,
  } satisfies SubscriptionOfferingOptions;
}

export function getTrialLabel(selectedPackage: PurchasesPackage | null) {
  const introPrice = selectedPackage?.product.introPrice;

  if (!introPrice) {
    return null;
  }

  const unitCount = Math.max(introPrice.periodNumberOfUnits * Math.max(introPrice.cycles, 1), 1);
  const unitLabel = introPrice.periodUnit.toLowerCase();
  const prefix = introPrice.price === 0 ? 'Free trial' : 'Intro offer';

  return `${unitCount}-${unitLabel} ${prefix.toLowerCase()}`;
}

export function getPackageDisplayTitle(selectedPackage: PurchasesPackage | null) {
  switch (selectedPackage?.packageType) {
    case PACKAGE_TYPE.ANNUAL:
      return 'Yearly';
    case PACKAGE_TYPE.MONTHLY:
      return 'Monthly';
    default:
      return selectedPackage?.product.title?.trim() || 'Subscription';
  }
}

function getRevenueCatApiKey() {
  switch (Platform.OS) {
    case 'ios':
      return revenueCatIosApiKey;
    case 'android':
      return revenueCatAndroidApiKey;
    default:
      return null;
  }
}

function buildBillingSubscriptionPayload(
  userId: string,
  customerInfo: CustomerInfo
): BillingSubscriptionInsert {
  const entitlement = getTrackedEntitlement(customerInfo);
  const accessLevel = getAccessLevel(entitlement);

  return {
    access_level: accessLevel,
    entitlement_id: revenueCatEntitlementId,
    expires_at: entitlement?.expirationDate ?? null,
    is_active: entitlement?.isActive ?? false,
    latest_purchase_at: entitlement?.latestPurchaseDate ?? null,
    original_purchase_at: entitlement?.originalPurchaseDate ?? null,
    period_type: entitlement?.periodType ?? null,
    product_identifier: entitlement?.productIdentifier ?? null,
    revenuecat_original_app_user_id: customerInfo.originalAppUserId,
    store: entitlement?.store ?? null,
    sync_payload: buildSyncPayload(customerInfo, entitlement),
    sync_source: 'app',
    trial_active: entitlement?.isActive === true && entitlement?.periodType === 'TRIAL',
    trial_ends_at:
      entitlement?.isActive === true && entitlement?.periodType === 'TRIAL'
        ? entitlement.expirationDate
        : null,
    user_id: userId,
    will_renew: entitlement?.willRenew ?? false,
  };
}

function buildSyncPayload(
  customerInfo: CustomerInfo,
  entitlement: PurchasesEntitlementInfo | null
): Json {
  return {
    activeSubscriptions: customerInfo.activeSubscriptions,
    allPurchasedProductIdentifiers: customerInfo.allPurchasedProductIdentifiers,
    entitlement: entitlement
      ? {
          billingIssueDetectedAt: entitlement.billingIssueDetectedAt,
          expirationDate: entitlement.expirationDate,
          identifier: entitlement.identifier,
          isActive: entitlement.isActive,
          latestPurchaseDate: entitlement.latestPurchaseDate,
          ownershipType: entitlement.ownershipType,
          periodType: entitlement.periodType,
          productIdentifier: entitlement.productIdentifier,
          store: entitlement.store,
          unsubscribeDetectedAt: entitlement.unsubscribeDetectedAt,
          willRenew: entitlement.willRenew,
        }
      : null,
    latestExpirationDate: customerInfo.latestExpirationDate,
    originalAppUserId: customerInfo.originalAppUserId,
    requestDate: customerInfo.requestDate,
  };
}

function getTrackedEntitlement(customerInfo: CustomerInfo) {
  return (
    customerInfo.entitlements.active[revenueCatEntitlementId] ??
    customerInfo.entitlements.all[revenueCatEntitlementId] ??
    null
  );
}

function getAccessLevel(entitlement: PurchasesEntitlementInfo | null): BillingSubscriptionAccessLevel {
  if (!entitlement?.isActive) {
    return 'inactive';
  }

  return entitlement.periodType === 'TRIAL' ? 'trial' : 'active';
}
