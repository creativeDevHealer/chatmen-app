import {
  createSupabaseAdmin,
  fetchRevenueCatSubscriber,
  insertWebhookEvent,
  isWebhookAuthorized,
  jsonResponse,
  markWebhookEventProcessed,
  resolveRevenueCatUserId,
  RevenueCatWebhookPayload,
  upsertBillingSubscription,
} from '../_shared/revenuecat.ts';

Deno.serve(async (request) => {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, { status: 405 });
  }

  try {
    if (!isWebhookAuthorized(request)) {
      return jsonResponse({ error: 'Unauthorized.' }, { status: 401 });
    }

    const payload = (await request.json()) as RevenueCatWebhookPayload;
    const event = payload.event;

    if (!event) {
      return jsonResponse({ error: 'Missing RevenueCat event payload.' }, { status: 400 });
    }

    const supabaseAdmin = createSupabaseAdmin();
    const isNewEvent = await insertWebhookEvent(supabaseAdmin, event);

    if (!isNewEvent) {
      return jsonResponse({ received: true, duplicate: true });
    }

    if (event.type === 'TEST') {
      await markWebhookEventProcessed(supabaseAdmin, event.id);
      return jsonResponse({ received: true, test: true });
    }

    const userId = await resolveRevenueCatUserId(supabaseAdmin, event);

    if (!userId) {
      await markWebhookEventProcessed(supabaseAdmin, event.id);
      return jsonResponse({ received: true, resolved: false }, { status: 202 });
    }

    const subscriber = await fetchRevenueCatSubscriber(userId);
    const subscription = await upsertBillingSubscription(
      supabaseAdmin,
      userId,
      subscriber,
      'webhook'
    );

    await markWebhookEventProcessed(supabaseAdmin, event.id);

    return jsonResponse({ received: true, resolved: true, subscription });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected webhook failure.';
    return jsonResponse({ error: message }, { status: 500 });
  }
});
