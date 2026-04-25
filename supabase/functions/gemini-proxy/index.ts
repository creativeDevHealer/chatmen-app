import { createClient } from 'jsr:@supabase/supabase-js@2';

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const DEFAULT_MODEL = Deno.env.get('GEMINI_MODEL')?.trim() || 'gemini-3.1-pro-preview';
const ALLOWED_MODELS = new Set([
  'gemini-3.1-pro-preview',
  'gemini-2.5-pro',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-2.0-flash-exp',
  'gemini-1.5-pro',
  'gemini-1.5-flash',
]);

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function jsonResponse(payload: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(JSON.stringify(payload), { ...init, headers });
}

function getRequiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing env var ${name}`);
  return value;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (request.method !== 'POST') {
    return jsonResponse({ error: { message: 'Method not allowed.' } }, { status: 405 });
  }

  let payload: { model?: unknown; body?: unknown };
  try {
    payload = await request.json();
  } catch {
    return jsonResponse({ error: { message: 'Invalid JSON body.' } }, { status: 400 });
  }

  const requestedModel = typeof payload.model === 'string' ? payload.model.trim() : '';
  const model = requestedModel && ALLOWED_MODELS.has(requestedModel) ? requestedModel : DEFAULT_MODEL;
  const geminiBody =
    payload.body && typeof payload.body === 'object' && !Array.isArray(payload.body)
      ? (payload.body as Record<string, unknown>)
      : null;

  if (!geminiBody) {
    return jsonResponse({ error: { message: 'Missing Gemini request body.' } }, { status: 400 });
  }

  const authorization = request.headers.get('authorization') ?? '';
  const accessToken = authorization.replace(/^Bearer\s+/i, '').trim();
  if (!accessToken) {
    return jsonResponse({ error: { message: 'Missing access token.' } }, { status: 401 });
  }

  let supabaseUrl: string;
  let serviceRoleKey: string;
  let geminiApiKey: string;
  try {
    supabaseUrl = getRequiredEnv('SUPABASE_URL');
    serviceRoleKey = getRequiredEnv('SUPABASE_SERVICE_ROLE_KEY');
    geminiApiKey = getRequiredEnv('GEMINI_API_KEY');
  } catch (error) {
    return jsonResponse(
      { error: { message: error instanceof Error ? error.message : 'Server misconfigured.' } },
      { status: 500 }
    );
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const {
    data: { user },
    error: userError,
  } = await supabaseAdmin.auth.getUser(accessToken);

  if (userError || !user) {
    return jsonResponse({ error: { message: 'Unauthorized.' } }, { status: 401 });
  }

  const geminiResponse = await fetch(`${GEMINI_BASE_URL}/${model}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': geminiApiKey,
    },
    body: JSON.stringify(geminiBody),
  });

  const responseText = await geminiResponse.text();
  const passthroughHeaders = new Headers();
  passthroughHeaders.set(
    'Content-Type',
    geminiResponse.headers.get('Content-Type') ?? 'application/json; charset=utf-8'
  );
  for (const [key, value] of Object.entries(CORS_HEADERS)) {
    passthroughHeaders.set(key, value);
  }

  return new Response(responseText, {
    status: geminiResponse.status,
    headers: passthroughHeaders,
  });
});
