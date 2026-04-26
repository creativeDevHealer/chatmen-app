// Shared auth + subscription gate for all Chatmen Edge Functions that perform
// privileged work on behalf of a signed-in user.

import { createSupabaseAdmin, jsonResponse } from './revenuecat.ts';

export type AuthedUser = {
  id: string;
  email: string | null;
};

export type AuthFailure = { response: Response };
export type AuthSuccess = { user: AuthedUser; admin: ReturnType<typeof createSupabaseAdmin> };
export type AuthResult = AuthFailure | AuthSuccess;

export async function requireSubscribedUser(request: Request): Promise<AuthResult> {
  const authorization = request.headers.get('authorization') ?? '';
  const accessToken = authorization.replace(/^Bearer\s+/i, '').trim();

  if (!accessToken) {
    return { response: jsonResponse({ error: 'Missing access token.' }, { status: 401 }) };
  }

  const admin = createSupabaseAdmin();
  const {
    data: { user },
    error: userError,
  } = await admin.auth.getUser(accessToken);

  if (userError || !user) {
    return { response: jsonResponse({ error: 'Unauthorized.' }, { status: 401 }) };
  }

  // Subscription gate temporarily disabled — any signed-in user can call the
  // assistant. To re-enable, restore the `billing_subscriptions` lookup +
  // `hasActiveAccess` check that returned `subscription_required` (HTTP 402).
  return { user: { id: user.id, email: user.email ?? null }, admin };
}

type SubscriptionRow = {
  access_level: 'active' | 'inactive' | 'trial' | string;
  is_active: boolean | null;
  trial_active: boolean | null;
  expires_at: string | null;
  trial_ends_at: string | null;
} | null;

function hasActiveAccess(row: SubscriptionRow): boolean {
  if (!row) return false;

  if (
    (row.access_level === 'trial' || row.trial_active) &&
    isFutureTimestamp(row.trial_ends_at ?? row.expires_at)
  ) {
    return true;
  }

  if (
    (row.access_level === 'active' || row.is_active) &&
    isFutureOrMissingTimestamp(row.expires_at)
  ) {
    return true;
  }

  return false;
}

function isFutureTimestamp(value: string | null | undefined): boolean {
  if (!value) return false;
  const timestamp = Date.parse(value);
  return !Number.isNaN(timestamp) && timestamp > Date.now();
}

function isFutureOrMissingTimestamp(value: string | null | undefined): boolean {
  if (!value) return true;
  return isFutureTimestamp(value);
}
