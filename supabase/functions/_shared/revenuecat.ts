import { createClient } from 'jsr:@supabase/supabase-js@2';

type RevenueCatEntitlement = {
  expires_date?: string | null;
  grace_period_expires_date?: string | null;
  product_identifier?: string | null;
  purchase_date?: string | null;
  store?: string | null;
};

type RevenueCatSubscription = {
  billing_issues_detected_at?: string | null;
  expires_date?: string | null;
  grace_period_expires_date?: string | null;
  is_sandbox?: boolean;
  original_purchase_date?: string | null;
  ownership_type?: string | null;
  period_type?: string | null;
  purchase_date?: string | null;
  refunded_at?: string | null;
  store?: string | null;
  unsubscribe_detected_at?: string | null;
};

type RevenueCatSubscriber = {
  aliases?: string[];
  entitlements?: Record<string, RevenueCatEntitlement>;
  first_seen?: string | null;
  management_url?: string | null;
  original_app_user_id?: string | null;
  subscriptions?: Record<string, RevenueCatSubscription>;
};

type RevenueCatSubscriberResponse = {
  subscriber?: RevenueCatSubscriber;
};

type RevenueCatWebhookEvent = {
  aliases?: string[];
  app_user_id?: string | null;
  id?: string | null;
  original_app_user_id?: string | null;
  type?: string | null;
};

export type RevenueCatWebhookPayload = {
  event?: RevenueCatWebhookEvent;
};

type BillingSubscriptionRow = {
  access_level: 'active' | 'inactive' | 'trial';
  created_at: string;
  entitlement_id: string;
  expires_at: string | null;
  is_active: boolean;
  latest_purchase_at: string | null;
  original_purchase_at: string | null;
  period_type: string | null;
  product_identifier: string | null;
  revenuecat_original_app_user_id: string | null;
  store: string | null;
  sync_payload: Record<string, unknown>;
  sync_source: BillingSyncSource;
  trial_active: boolean;
  trial_ends_at: string | null;
  updated_at: string;
  user_id: string;
  will_renew: boolean;
};

/**
 * Every value the sync_source CHECK constraint allows. Rows can be written by
 * the PayPlus cancel/resume functions in the onboarding project, so reads must
 * expect more than the two values this module itself writes.
 */
type BillingSyncSource =
  | 'app'
  | 'webhook'
  | 'manual'
  | 'app_cancel'
  | 'app_resume'
  | 'trial_charge'
  | 'renewal_charge';

/** The subset this module is allowed to write. */
type RevenueCatSyncSource = Extract<BillingSyncSource, 'manual' | 'webhook'>;

/**
 * A row as we construct it for an upsert — created_at and updated_at are filled
 * by column defaults and the updated_at trigger, so we never send them.
 */
type BillingSubscriptionWriteRow = Omit<BillingSubscriptionRow, 'created_at' | 'updated_at'>;

const billingSubscriptionSelect = [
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
].join(', ');

const revenueCatEntitlementId =
  Deno.env.get('REVENUECAT_ENTITLEMENT_ID')?.trim() ||
  Deno.env.get('EXPO_PUBLIC_REVENUECAT_ENTITLEMENT_ID')?.trim() ||
  'chatmen';

const revenueCatSecretApiKey = Deno.env.get('REVENUECAT_SECRET_API_KEY')?.trim() || null;

export function createSupabaseAdmin() {
  const supabaseUrl = getRequiredEnv('SUPABASE_URL');
  const supabaseServiceRoleKey = getRequiredEnv('SUPABASE_SERVICE_ROLE_KEY');

  return createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export async function fetchRevenueCatSubscriber(appUserId: string) {
  if (!revenueCatSecretApiKey) {
    throw new Error('Missing REVENUECAT_SECRET_API_KEY.');
  }

  const response = await fetch(
    `https://api.revenuecat.com/v1/subscribers/${encodeURIComponent(appUserId)}`,
    {
      headers: {
        Authorization: `Bearer ${revenueCatSecretApiKey}`,
        'Content-Type': 'application/json',
      },
    }
  );

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`RevenueCat subscriber lookup failed (${response.status}): ${body}`);
  }

  const payload = (await response.json()) as RevenueCatSubscriberResponse;
  return payload.subscriber ?? null;
}

export async function upsertBillingSubscription(
  supabaseAdmin: ReturnType<typeof createSupabaseAdmin>,
  userId: string,
  subscriber: RevenueCatSubscriber | null,
  syncSource: RevenueCatSyncSource
) {
  const row = buildBillingSubscriptionRow(userId, subscriber, syncSource);
  const { data: existingRow, error: existingError } = await supabaseAdmin
    .from('billing_subscriptions')
    .select(billingSubscriptionSelect)
    .eq('user_id', userId)
    .maybeSingle();

  if (existingError) {
    throw existingError;
  }

  if (!shouldReplaceBillingSubscription(existingRow as unknown as BillingSubscriptionRow | null, row)) {
    return existingRow as unknown as BillingSubscriptionRow;
  }

  const { data, error } = await supabaseAdmin
    .from('billing_subscriptions')
    .upsert(row, { onConflict: 'user_id' })
    .select(billingSubscriptionSelect)
    .single();

  if (error) {
    throw error;
  }

  return data as unknown as BillingSubscriptionRow;
}

export async function resolveRevenueCatUserId(
  supabaseAdmin: ReturnType<typeof createSupabaseAdmin>,
  event: RevenueCatWebhookEvent
) {
  const candidates = uniqueStrings([
    event.app_user_id,
    event.original_app_user_id,
    ...(event.aliases ?? []),
  ]).filter(isUuid);

  if (!candidates.length) {
    return null;
  }

  const { data, error } = await supabaseAdmin.from('profiles').select('id').in('id', candidates);

  if (error) {
    throw error;
  }

  const knownIds = new Set((data ?? []).map((entry) => entry.id));
  return candidates.find((candidate) => knownIds.has(candidate)) ?? null;
}

export async function insertWebhookEvent(
  supabaseAdmin: ReturnType<typeof createSupabaseAdmin>,
  event: RevenueCatWebhookEvent
) {
  if (!event.id) {
    return true;
  }

  const { error } = await supabaseAdmin.from('revenuecat_webhook_events').insert({
    app_user_id: event.app_user_id ?? event.original_app_user_id ?? null,
    event_id: event.id,
    event_type: event.type ?? 'UNKNOWN',
    payload: event,
  });

  if (!error) {
    return true;
  }

  if (error.code === '23505') {
    return false;
  }

  throw error;
}

export async function markWebhookEventProcessed(
  supabaseAdmin: ReturnType<typeof createSupabaseAdmin>,
  eventId: string | null | undefined
) {
  if (!eventId) {
    return;
  }

  const { error } = await supabaseAdmin
    .from('revenuecat_webhook_events')
    .update({ processed_at: new Date().toISOString() })
    .eq('event_id', eventId);

  if (error) {
    throw error;
  }
}

export function isWebhookAuthorized(request: Request) {
  const expectedAuthorization = Deno.env.get('REVENUECAT_WEBHOOK_AUTH')?.trim();

  if (!expectedAuthorization) {
    throw new Error('Missing REVENUECAT_WEBHOOK_AUTH.');
  }

  const receivedAuthorization = request.headers.get('authorization')?.trim() ?? '';

  return (
    receivedAuthorization === expectedAuthorization ||
    receivedAuthorization === `Bearer ${expectedAuthorization}`
  );
}

export function jsonResponse(payload: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  headers.set('Content-Type', 'application/json; charset=utf-8');

  return new Response(JSON.stringify(payload), {
    ...init,
    headers,
  });
}

function buildBillingSubscriptionRow(
  userId: string,
  subscriber: RevenueCatSubscriber | null,
  syncSource: RevenueCatSyncSource
): BillingSubscriptionWriteRow {
  const entitlement = subscriber?.entitlements?.[revenueCatEntitlementId] ?? null;
  const productIdentifier = entitlement?.product_identifier ?? null;
  const subscription = productIdentifier
    ? subscriber?.subscriptions?.[productIdentifier] ?? null
    : null;
  const expiresAt = normalizeDate(entitlement?.expires_date ?? subscription?.expires_date ?? null);
  const periodType = normalizePeriodType(subscription?.period_type ?? null);
  const isActive = Boolean(entitlement) && isFutureOrNull(expiresAt);
  const trialActive = isActive && periodType === 'TRIAL';

  return {
    access_level: isActive ? (trialActive ? 'trial' : 'active') : 'inactive',
    entitlement_id: revenueCatEntitlementId,
    expires_at: expiresAt,
    is_active: isActive,
    latest_purchase_at: normalizeDate(subscription?.purchase_date ?? entitlement?.purchase_date ?? null),
    original_purchase_at: normalizeDate(
      subscription?.original_purchase_date ?? entitlement?.purchase_date ?? null
    ),
    period_type: periodType,
    product_identifier: productIdentifier,
    revenuecat_original_app_user_id: subscriber?.original_app_user_id ?? null,
    store: subscription?.store ?? entitlement?.store ?? null,
    sync_payload: {
      aliases: subscriber?.aliases ?? [],
      entitlement,
      entitlement_id: revenueCatEntitlementId,
      first_seen: subscriber?.first_seen ?? null,
      management_url: subscriber?.management_url ?? null,
      original_app_user_id: subscriber?.original_app_user_id ?? null,
      subscription,
    },
    sync_source: syncSource,
    trial_active: trialActive,
    trial_ends_at: trialActive ? expiresAt : null,
    user_id: userId,
    will_renew: deriveWillRenew(subscription, isActive),
  };
}

function shouldReplaceBillingSubscription(
  existingRow: BillingSubscriptionRow | null,
  nextRow: BillingSubscriptionWriteRow
) {
  if (!existingRow) {
    return true;
  }

  const existingProvider = getBillingProvider(existingRow);
  const nextProvider = getBillingProvider(nextRow);

  if (existingProvider === nextProvider && nextProvider !== 'unknown') {
    return true;
  }

  const existingRank = getBillingAccessRank(existingRow);
  const nextRank = getBillingAccessRank(nextRow);

  if (existingRank !== nextRank) {
    return nextRank > existingRank;
  }

  const existingExpiry = timestampValue(existingRow.trial_ends_at ?? existingRow.expires_at);
  const nextExpiry = timestampValue(nextRow.trial_ends_at ?? nextRow.expires_at);

  if (existingExpiry !== nextExpiry) {
    return nextExpiry >= existingExpiry;
  }

  const existingPurchase = timestampValue(existingRow.latest_purchase_at);
  const nextPurchase = timestampValue(nextRow.latest_purchase_at);

  if (existingPurchase !== nextPurchase) {
    return nextPurchase >= existingPurchase;
  }

  return !hasBillingAccess(existingRow) && hasBillingAccess(nextRow);
}

function deriveWillRenew(subscription: RevenueCatSubscription | null, isActive: boolean) {
  if (!isActive || !subscription) {
    return false;
  }

  if (subscription.refunded_at || subscription.unsubscribe_detected_at) {
    return false;
  }

  return true;
}

function hasBillingAccess(subscription: BillingSubscriptionWriteRow | null) {
  return getBillingAccessRank(subscription) > 0;
}

function getBillingAccessRank(subscription: BillingSubscriptionWriteRow | null) {
  switch (normalizeBillingAccessLevel(subscription)) {
    case 'active':
      return 2;
    case 'trial':
      return 1;
    default:
      return 0;
  }
}

function normalizeBillingAccessLevel(subscription: BillingSubscriptionWriteRow | null) {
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

function normalizeDate(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) {
    return null;
  }

  return new Date(timestamp).toISOString();
}

function timestampValue(value: string | null | undefined) {
  if (!value) {
    return 0;
  }

  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function normalizePeriodType(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  return value.toUpperCase();
}

function isFutureOrNull(value: string | null) {
  if (!value) {
    return true;
  }

  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) {
    return false;
  }

  return timestamp > Date.now();
}

function isFutureTimestamp(value: string | null | undefined) {
  if (!value) {
    return false;
  }

  const timestamp = Date.parse(value);

  if (Number.isNaN(timestamp)) {
    return false;
  }

  return timestamp > Date.now();
}

function isFutureOrMissingTimestamp(value: string | null | undefined) {
  if (!value) {
    return true;
  }

  return isFutureTimestamp(value);
}

function uniqueStrings(values: Array<string | null | undefined>) {
  return [...new Set(values.map((value) => value?.trim()).filter(Boolean))] as string[];
}

function getBillingProvider(row: BillingSubscriptionWriteRow) {
  const store = row.store?.trim().toLowerCase();

  if (store === 'cardcom') {
    return 'cardcom' as const;
  }

  if (store === 'tranzila') {
    return 'tranzila' as const;
  }

  if (store === 'payplus') {
    return 'payplus' as const;
  }

  if (row.revenuecat_original_app_user_id) {
    return 'revenuecat' as const;
  }

  const payload = isRecord(row.sync_payload) ? row.sync_payload : null;
  const provider = payload?.provider;

  if (
    provider === 'cardcom' ||
    provider === 'tranzila' ||
    provider === 'payplus' ||
    provider === 'revenuecat'
  ) {
    return provider;
  }

  if (payload?.subscription || payload?.entitlement_id || payload?.original_app_user_id) {
    return 'revenuecat' as const;
  }

  return 'unknown' as const;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
}

function getRequiredEnv(name: string) {
  const value = Deno.env.get(name)?.trim();

  if (!value) {
    throw new Error(`Missing ${name}.`);
  }

  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
