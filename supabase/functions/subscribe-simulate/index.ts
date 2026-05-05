import { createSupabaseAdmin, jsonResponse } from '../_shared/revenuecat.ts';

// QA / Play Console review aid: when ANDROID_SIMULATE_SUBSCRIBE_KEY is set on
// the Supabase project, the Android paywall can grant an active subscription
// without going through Google Play. Unset the secret in production runs to
// disable the bypass entirely (the function returns 403 and the client falls
// back to the real RevenueCat purchase flow).

const SIMULATION_DURATION_DAYS = 365;

const entitlementId =
  Deno.env.get('REVENUECAT_ENTITLEMENT_ID')?.trim() ||
  Deno.env.get('EXPO_PUBLIC_REVENUECAT_ENTITLEMENT_ID')?.trim() ||
  'chatmen';

Deno.serve(async (request) => {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, { status: 405 });
  }

  const simulationKey = Deno.env.get('ANDROID_SIMULATE_SUBSCRIBE_KEY')?.trim();

  if (!simulationKey) {
    return jsonResponse(
      { error: 'Subscription simulation disabled.', disabled: true },
      { status: 403 }
    );
  }

  try {
    const authorization = request.headers.get('authorization') ?? '';
    const accessToken = authorization.replace(/^Bearer\s+/i, '').trim();

    if (!accessToken) {
      return jsonResponse({ error: 'Missing access token.' }, { status: 401 });
    }

    const supabaseAdmin = createSupabaseAdmin();
    const {
      data: { user },
      error: userError,
    } = await supabaseAdmin.auth.getUser(accessToken);

    if (userError || !user) {
      return jsonResponse({ error: 'Unauthorized.' }, { status: 401 });
    }

    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + SIMULATION_DURATION_DAYS * 24 * 60 * 60 * 1000
    );

    // Carefully avoid keys that the client treats as RevenueCat markers
    // (subscription / entitlement_id / original_app_user_id at payload root).
    // Otherwise shouldRefreshRevenueCatSubscription would overwrite this row
    // on the next app launch with the real, empty RevenueCat customer.
    const row = {
      access_level: 'active' as const,
      entitlement_id: entitlementId,
      expires_at: expiresAt.toISOString(),
      is_active: true,
      latest_purchase_at: now.toISOString(),
      original_purchase_at: now.toISOString(),
      period_type: 'NORMAL',
      product_identifier: 'chatmen.simulation.android',
      revenuecat_original_app_user_id: null,
      store: 'simulation',
      sync_payload: {
        provider: 'simulation',
        platform: 'android',
        issued_at: now.toISOString(),
      },
      sync_source: 'manual' as const,
      trial_active: false,
      trial_ends_at: null,
      user_id: user.id,
      will_renew: false,
    };

    const { data, error } = await supabaseAdmin
      .from('billing_subscriptions')
      .upsert(row, { onConflict: 'user_id' })
      .select('*')
      .single();

    if (error) {
      return jsonResponse({ error: error.message }, { status: 500 });
    }

    return jsonResponse({ subscription: data });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Unexpected simulation failure.';
    return jsonResponse({ error: message }, { status: 500 });
  }
});
