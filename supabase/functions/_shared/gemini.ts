// Shared Gemini caller used by every Chatmen request mode. Holds the API key
// (Supabase secret), retry/timeout policy, and a single place to update the
// generateContent contract.

const DEFAULT_MODEL = 'gemini-2.5-flash';
const REQUEST_TIMEOUT_MS = 60_000;
const RETRY_DELAYS_MS = [0, 600, 1500];

export type GeminiInlineImage = {
  mimeType: string;
  base64: string;
};

export type GeminiResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    finishReason?: string;
  }>;
  error?: { message?: string };
  promptFeedback?: { blockReason?: string };
};

export async function callGemini(body: Record<string, unknown>): Promise<GeminiResponse> {
  const apiKey = Deno.env.get('GEMINI_API_KEY')?.trim();
  if (!apiKey) {
    throw new Error('Server missing GEMINI_API_KEY.');
  }

  const model = (Deno.env.get('GEMINI_MODEL')?.trim() || DEFAULT_MODEL).trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:generateContent`;
  const payload = JSON.stringify(body);
  let lastError: Error | undefined;

  for (let attempt = 0; attempt < RETRY_DELAYS_MS.length; attempt += 1) {
    const delayMs = RETRY_DELAYS_MS[attempt];
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }

    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: payload,
        signal: controller.signal,
      });

      const data = (await response.json().catch(() => ({}))) as GeminiResponse;

      if (response.ok) {
        return data;
      }

      const isRetryable = response.status === 429 || response.status >= 500;
      const message = buildErrorMessage(response.status, data, model);
      const error = new Error(message);

      if (isRetryable && attempt < RETRY_DELAYS_MS.length - 1) {
        lastError = error;
        continue;
      }

      throw error;
    } catch (error) {
      const isAbort = error instanceof Error && error.name === 'AbortError';
      if (isAbort && attempt < RETRY_DELAYS_MS.length - 1) {
        lastError = new Error('Gemini request timed out.');
        continue;
      }
      if (lastError && error === lastError) throw error;
      throw error instanceof Error ? error : new Error(String(error));
    } finally {
      clearTimeout(timeoutHandle);
    }
  }

  throw lastError ?? new Error('Gemini request failed.');
}

export function extractGeminiText(data: GeminiResponse): string {
  const text = data.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? '')
    .join('')
    .trim();

  if (!text) {
    if (data.promptFeedback?.blockReason) {
      throw new Error(`Gemini blocked this request: ${data.promptFeedback.blockReason}.`);
    }
    throw new Error('Gemini returned an empty response.');
  }

  return text;
}

export function inlineImageParts(images: GeminiInlineImage[]) {
  return images.map((image) => ({
    inline_data: {
      mime_type: image.mimeType,
      data: image.base64,
    },
  }));
}

function buildErrorMessage(status: number, data: GeminiResponse, model: string) {
  const googleMessage = data.error?.message?.trim();
  if (googleMessage) return googleMessage;
  if (status === 404) return `Gemini model '${model}' not available.`;
  if (status === 401 || status === 403) return `Gemini API key is invalid or restricted.`;
  if (status === 429) return 'Gemini rate limit reached.';
  if (status >= 500) return `Gemini service is temporarily unavailable (HTTP ${status}).`;
  return `Gemini request failed (HTTP ${status}).`;
}
