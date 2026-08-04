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
  weekly: PurchasesPackage | null;
};

type RevenueCatSyncResponse = {
  subscription: BillingSubscription | null;
};

type SubscribeSimulateResponse = {
  subscription: BillingSubscription | null;
};

const revenueCatIosApiKey = process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY?.trim() || null;
const revenueCatAndroidApiKey =
  process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY?.trim() || null;
const revenueCatEntitlementId =
  process.env.EXPO_PUBLIC_REVENUECAT_ENTITLEMENT_ID?.trim() || 'chatmen';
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
        'stripe_customer_id',
        'stripe_subscription_id',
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

export type SubscriptionSource =
  | 'apple'
  | 'google'
  | 'stripe'
  | 'tranzila'
  | 'payplus'
  | 'cardcom'
  | 'unknown';

/** Stores billed on the web, never through RevenueCat. */
/**
 * Stores billed on the web, never through RevenueCat.
 *
 * Tranzila takes all new signups. PayPlus stays because subscribers created
 * during the PayPlus period still hold live recurring orders — dropping it
 * would strip their cancel button and leave them billed with no way to stop.
 */
const WEB_MANAGED_STORES = new Set(['stripe', 'tranzila', 'payplus', 'cardcom']);

export function getSubscriptionSource(
  subscription: BillingSubscription | null
): SubscriptionSource {
  if (!subscription) {
    return 'unknown';
  }

  if (subscription.stripe_customer_id || subscription.stripe_subscription_id) {
    return 'stripe';
  }

  const store = subscription.store?.trim().toLowerCase() ?? '';

  if (store === 'stripe') return 'stripe';
  if (store === 'tranzila') return 'tranzila';
  if (store === 'payplus') return 'payplus';
  if (store === 'cardcom') return 'cardcom';
  if (store.includes('app') || store.includes('ios') || store === 'mac_app_store') {
    return 'apple';
  }
  if (store.includes('play') || store.includes('android') || store.includes('google')) {
    return 'google';
  }

  return 'unknown';
}

export function isStripeManagedSubscription(subscription: BillingSubscription | null) {
  return getSubscriptionSource(subscription) === 'stripe';
}

export function hasBillingAccess(subscription: BillingSubscription | null) {
  return getBillingAccessRank(subscription) > 0;
}

export function isRevenueCatManagedSubscription(subscription: BillingSubscription | null) {
  if (!subscription) {
    return false;
  }

  if (WEB_MANAGED_STORES.has(subscription.store?.trim().toLowerCase() ?? '')) {
    return false;
  }

  if (subscription.revenuecat_original_app_user_id) {
    return true;
  }

  const payload = isRecord(subscription.sync_payload) ? subscription.sync_payload : null;

  return Boolean(payload?.subscription || payload?.entitlement_id || payload?.original_app_user_id);
}

export function shouldRefreshRevenueCatSubscription(subscription: BillingSubscription | null) {
  return !subscription || !hasBillingAccess(subscription) || isRevenueCatManagedSubscription(subscription);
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
  return syncRevenueCatSubscriptionState(userId, customerInfo);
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
  return syncRevenueCatSubscriptionState(userId, result.customerInfo);
}

// QA / Play review bypass: returns a simulated active subscription when the
// Supabase project has ANDROID_SIMULATE_SUBSCRIBE_KEY set, otherwise null so
// the caller falls through to the real RevenueCat purchase flow.
export async function simulateAndroidSubscribe(): Promise<BillingSubscription | null> {
  if (Platform.OS !== 'android') {
    return null;
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    return null;
  }

  const { data, error } = await supabase.functions.invoke<SubscribeSimulateResponse>(
    'subscribe-simulate',
    {
      body: {},
      headers: { Authorization: `Bearer ${session.access_token}` },
    }
  );

  if (error) {
    type WithStatus = { context?: { response?: Response } };
    const status = (error as WithStatus).context?.response?.status;
    if (status === 403) {
      return null;
    }
    return null;
  }

  return data?.subscription ?? null;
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
  return syncRevenueCatSubscriptionState(userId, customerInfo);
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

export async function getRevenueCatOfferingOptions(
  appUserId?: string | null,
  email?: string | null
) {
  if (!isNativeSubscriptionPlatform()) {
    return {
      annual: null,
      current: null,
      weekly: null,
    } satisfies SubscriptionOfferingOptions;
  }

  const configured = await ensureRevenueCatConfigured(appUserId, email);

  if (!configured) {
    return {
      annual: null,
      current: null,
      weekly: null,
    } satisfies SubscriptionOfferingOptions;
  }

  const offerings = await Purchases.getOfferings();
  const configuredOffering = revenueCatOfferingId
    ? offerings.all[revenueCatOfferingId] ?? null
    : null;
  const current = configuredOffering ?? offerings.current;

  return {
    annual:
      current?.annual ??
      current?.availablePackages.find((pkg) => pkg.packageType === PACKAGE_TYPE.ANNUAL) ??
      null,
    current,
    weekly:
      current?.weekly ??
      current?.availablePackages.find((pkg) => pkg.packageType === PACKAGE_TYPE.WEEKLY) ??
      null,
  } satisfies SubscriptionOfferingOptions;
}

export function getPackageDisplayTitle(selectedPackage: PurchasesPackage | null) {
  switch (selectedPackage?.packageType) {
    case PACKAGE_TYPE.ANNUAL:
      return 'שנתי';
    case PACKAGE_TYPE.WEEKLY:
      return 'שבועי';
    default:
      return selectedPackage?.product.title?.trim() || 'מנוי';
  }
}

export function getPackageBillingLabel(selectedPackage: PurchasesPackage | null) {
  switch (selectedPackage?.packageType) {
    case PACKAGE_TYPE.ANNUAL:
      return 'חיוב שנתי';
    case PACKAGE_TYPE.WEEKLY:
      return 'חיוב שבועי';
    default:
      return 'חיוב מנוי';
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
  customerInfo: CustomerInfo,
  syncSource: BillingSubscription['sync_source'] = 'app'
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
    sync_source: syncSource,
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

async function syncRevenueCatSubscriptionState(
  userId: string,
  customerInfo: CustomerInfo
): Promise<BillingSubscription> {
  const snapshot = buildBillingSubscriptionSnapshot(userId, customerInfo);

  try {
    const syncedSubscription = await syncRevenueCatSubscriptionWithServer();
    return pickPreferredBillingSubscription(snapshot, syncedSubscription);
  } catch {
    return snapshot;
  }
}

function buildBillingSubscriptionSnapshot(
  userId: string,
  customerInfo: CustomerInfo
): BillingSubscription {
  const payload = buildBillingSubscriptionPayload(userId, customerInfo, 'app');
  const now = new Date().toISOString();

  return {
    access_level: payload.access_level ?? 'inactive',
    created_at: now,
    entitlement_id: payload.entitlement_id,
    expires_at: payload.expires_at ?? null,
    is_active: payload.is_active ?? false,
    latest_purchase_at: payload.latest_purchase_at ?? null,
    original_purchase_at: payload.original_purchase_at ?? null,
    period_type: payload.period_type ?? null,
    product_identifier: payload.product_identifier ?? null,
    revenuecat_original_app_user_id: payload.revenuecat_original_app_user_id ?? null,
    store: payload.store ?? null,
    stripe_customer_id: null,
    stripe_subscription_id: null,
    sync_payload: payload.sync_payload ?? {},
    sync_source: payload.sync_source ?? 'app',
    trial_active: payload.trial_active ?? false,
    trial_ends_at: payload.trial_ends_at ?? null,
    updated_at: now,
    user_id: payload.user_id,
    will_renew: payload.will_renew ?? false,
  } satisfies BillingSubscription;
}

async function syncRevenueCatSubscriptionWithServer() {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    return null;
  }

  const { data, error } = await supabase.functions.invoke<RevenueCatSyncResponse>(
    'revenuecat-sync',
    {
      body: {},
      headers: {
        Authorization: `Bearer ${session.access_token}`,
      },
    }
  );

  if (error) {
    throw new Error(error.message);
  }

  return data?.subscription ?? null;
}

function pickPreferredBillingSubscription(
  snapshot: BillingSubscription,
  syncedSubscription: BillingSubscription | null
) {
  if (!syncedSubscription) {
    return snapshot;
  }

  const snapshotRank = getBillingAccessRank(snapshot);
  const syncedRank = getBillingAccessRank(syncedSubscription);

  if (snapshotRank !== syncedRank) {
    return snapshotRank > syncedRank ? snapshot : syncedSubscription;
  }

  if (
    isRevenueCatManagedSubscription(snapshot) &&
    !isRevenueCatManagedSubscription(syncedSubscription) &&
    snapshotRank > 0
  ) {
    return snapshot;
  }

  if (isAfter(snapshot.latest_purchase_at, syncedSubscription.latest_purchase_at)) {
    return snapshot;
  }

  return syncedSubscription;
}

function isAfter(candidate: string | null, baseline: string | null) {
  if (!candidate) {
    return false;
  }

  if (!baseline) {
    return true;
  }

  const candidateTime = Date.parse(candidate);
  const baselineTime = Date.parse(baseline);

  if (Number.isNaN(candidateTime) || Number.isNaN(baselineTime)) {
    return false;
  }

  return candidateTime > baselineTime;
}

function getBillingAccessRank(subscription: BillingSubscription | null) {
  switch (normalizeBillingAccessLevel(subscription)) {
    case 'active':
      return 2;
    case 'trial':
      return 1;
    default:
      return 0;
  }
}

function normalizeBillingAccessLevel(
  subscription: Pick<
    BillingSubscription,
    'access_level' | 'expires_at' | 'is_active' | 'trial_active' | 'trial_ends_at'
  > | null
) {
  if (!subscription) {
    return 'inactive' as const;
  }

  if (
    (subscription.access_level === 'trial' || subscription.trial_active) &&
    isFutureTimestamp(subscription.trial_ends_at ?? subscription.expires_at)
  ) {
    return 'trial' as const;
  }

  if (
    (subscription.access_level === 'active' || subscription.is_active) &&
    isFutureOrMissingTimestamp(subscription.expires_at)
  ) {
    return 'active' as const;
  }

  return 'inactive' as const;
}

function isFutureTimestamp(value: string | null | undefined) {
  if (!value) {
    return false;
  }

  const parsed = Date.parse(value);

  if (Number.isNaN(parsed)) {
    return false;
  }

  return parsed > Date.now();
}

function isFutureOrMissingTimestamp(value: string | null | undefined) {
  if (!value) {
    return true;
  }

  return isFutureTimestamp(value);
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

function isRecord(value: Json): value is Record<string, Json | undefined> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

type SubscriptionMutationResponse = {
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: number | null;
};

export async function cancelStripeSubscription(): Promise<SubscriptionMutationResponse> {
  return invokeSubscriptionMutation('cancel-stripe-subscription', 'לא הצלחנו לבטל את המנוי.');
}

export async function resumeStripeSubscription(): Promise<SubscriptionMutationResponse> {
  return invokeSubscriptionMutation('resume-stripe-subscription', 'לא הצלחנו לחדש את המנוי.');
}

export async function cancelPayplusSubscription(): Promise<SubscriptionMutationResponse> {
  return invokeSubscriptionMutation('cancel-payplus-subscription', 'לא הצלחנו לבטל את המנוי.');
}

export async function resumePayplusSubscription(): Promise<SubscriptionMutationResponse> {
  return invokeSubscriptionMutation('resume-payplus-subscription', 'לא הצלחנו לחדש את המנוי.');
}

export async function cancelTranzilaSubscription(): Promise<SubscriptionMutationResponse> {
  return invokeSubscriptionMutation('cancel-tranzila-subscription', 'לא הצלחנו לבטל את המנוי.');
}

export async function resumeTranzilaSubscription(): Promise<SubscriptionMutationResponse> {
  return invokeSubscriptionMutation('resume-tranzila-subscription', 'לא הצלחנו לחדש את המנוי.');
}

export async function cancelCardcomSubscription(): Promise<SubscriptionMutationResponse> {
  return invokeSubscriptionMutation('cancel-cardcom-subscription', 'לא הצלחנו לבטל את המנוי.');
}

export async function resumeCardcomSubscription(): Promise<SubscriptionMutationResponse> {
  return invokeSubscriptionMutation('resume-cardcom-subscription', 'לא הצלחנו לחדש את המנוי.');
}

/**
 * Cancel/resume handlers for each web-billed provider.
 *
 * Cardcom takes all new signups. Tranzila / PayPlus / Stripe remain to service
 * subscribers created while those providers were active — each still holds a
 * live recurring order or self-driven renewal, so removing a branch here would
 * leave those customers billed with no way to cancel from the app.
 */
export function getSubscriptionMutations(source: SubscriptionSource): {
  cancel: () => Promise<SubscriptionMutationResponse>;
  resume: () => Promise<SubscriptionMutationResponse>;
} | null {
  switch (source) {
    case 'cardcom':
      return { cancel: cancelCardcomSubscription, resume: resumeCardcomSubscription };
    case 'tranzila':
      return { cancel: cancelTranzilaSubscription, resume: resumeTranzilaSubscription };
    case 'payplus':
      return { cancel: cancelPayplusSubscription, resume: resumePayplusSubscription };
    case 'stripe':
      return { cancel: cancelStripeSubscription, resume: resumeStripeSubscription };
    default:
      return null;
  }
}

async function invokeSubscriptionMutation(
  functionName:
    | 'cancel-stripe-subscription'
    | 'resume-stripe-subscription'
    | 'cancel-payplus-subscription'
    | 'resume-payplus-subscription'
    | 'cancel-tranzila-subscription'
    | 'resume-tranzila-subscription'
    | 'cancel-cardcom-subscription'
    | 'resume-cardcom-subscription',
  fallbackMessage: string
): Promise<SubscriptionMutationResponse> {
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new Error('Sign in to manage your subscription.');
  }

  const { data, error } = await supabase.functions.invoke<SubscriptionMutationResponse>(
    functionName,
    {
      body: {},
      headers: { Authorization: `Bearer ${session.access_token}` },
    }
  );

  if (error) {
    throw new Error(await extractFunctionsError(error, fallbackMessage));
  }

  if (!data) {
    throw new Error(fallbackMessage);
  }

  return data;
}

// supabase.functions.invoke wraps non-2xx responses in a FunctionsHttpError that
// hides the JSON body. Read the body off the underlying Response so the SPA
// surfaces the actual server error instead of "non-2xx status code".
async function extractFunctionsError(error: unknown, fallback: string): Promise<string> {
  type WithContext = { message?: string; context?: { response?: Response } };
  const candidate = error as WithContext;
  const response = candidate.context?.response;

  if (response) {
    try {
      const cloned = response.clone();
      const text = await cloned.text();
      if (text) {
        try {
          const parsed = JSON.parse(text) as { error?: string };
          if (parsed.error) return parsed.error;
        } catch {
          return text;
        }
      }
    } catch {
      // fall through to fallback below
    }
  }

  return candidate.message || fallback;
}
