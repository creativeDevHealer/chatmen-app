import { supabase } from '@/utils/supabase';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.1-pro-preview';

export type GeminiProxyResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
    finishReason?: string;
  }>;
  error?: {
    message?: string;
  };
  promptFeedback?: {
    blockReason?: string;
  };
};

export async function callGeminiProxy(
  geminiBody: Record<string, unknown>,
  options?: { model?: string }
): Promise<GeminiProxyResponse> {
  const model =
    options?.model?.trim() ||
    process.env.EXPO_PUBLIC_GEMINI_MODEL?.trim() ||
    DEFAULT_GEMINI_MODEL;

  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new Error('Not signed in.');
  }

  const { data, error } = await supabase.functions.invoke<GeminiProxyResponse>('gemini-proxy', {
    body: { model, body: geminiBody },
    headers: {
      Authorization: `Bearer ${session.access_token}`,
    },
  });

  if (error) {
    const message =
      (data as GeminiProxyResponse | null)?.error?.message ||
      error.message ||
      'Assistant request failed.';
    throw new Error(message);
  }

  return data ?? {};
}
