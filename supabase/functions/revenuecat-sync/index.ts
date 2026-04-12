import {
  createSupabaseAdmin,
  fetchRevenueCatSubscriber,
  jsonResponse,
  upsertBillingSubscription,
} from '../_shared/revenuecat.ts';

Deno.serve(async (request) => {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, { status: 405 });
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

    const subscriber = await fetchRevenueCatSubscriber(user.id);
    const subscription = await upsertBillingSubscription(
      supabaseAdmin,
      user.id,
      subscriber,
      'manual'
    );

    return jsonResponse({ subscription });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected sync failure.';
    return jsonResponse({ error: message }, { status: 500 });
  }
});
