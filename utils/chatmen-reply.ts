// Thin client for the `chatmen-reply` Supabase Edge Function. All Gemini
// requests in the app go through here so the Gemini API key never ships in
// the client bundle.

import { supabase } from '@/utils/supabase';

const FUNCTION_NAME = 'chatmen-reply';

export type InlineImage = { mimeType: string; base64: string };

export type ChatHistoryTurn = {
  role: 'assistant' | 'user';
  text: string;
  personaLabel?: string | null;
  attachmentCount?: number;
};

type ChatRequest = {
  mode: 'chat';
  persona: string | null;
  userName: string;
  prompt: string;
  history: ChatHistoryTurn[];
  screenshots: InlineImage[];
};

type RosterRequest = {
  mode: 'roster';
  userName: string;
  screenshots: InlineImage[];
};

type KeyboardScreenshotRequest = {
  mode: 'kb-screenshot';
  persona: string | null;
  context: string | null;
  screenshot: InlineImage;
};

type KeyboardConversationRequest = {
  mode: 'kb-conversation';
  persona: string | null;
  context: string;
};

export type ChatmenRequest =
  | ChatRequest
  | RosterRequest
  | KeyboardScreenshotRequest
  | KeyboardConversationRequest;

type ChatResponse = { text: string };
type StructuredResponse = { rawText: string };

export async function callChatmenReply(request: ChatRequest): Promise<ChatResponse>;
export async function callChatmenReply(
  request: RosterRequest | KeyboardScreenshotRequest | KeyboardConversationRequest,
): Promise<StructuredResponse>;
export async function callChatmenReply(
  request: ChatmenRequest,
): Promise<ChatResponse | StructuredResponse> {
  const { data, error } = await supabase.functions.invoke<ChatResponse | StructuredResponse>(
    FUNCTION_NAME,
    { body: request },
  );

  if (error) {
    throw new Error(extractFunctionErrorMessage(error));
  }

  if (!data) {
    throw new Error('Assistant returned an empty response.');
  }

  return data;
}

function extractFunctionErrorMessage(error: unknown): string {
  if (!error) return 'Assistant request failed.';

  if (typeof error === 'object' && error !== null) {
    const anyError = error as {
      message?: string;
      context?: { error?: string; status?: number; body?: unknown };
    };

    const ctxBody = anyError.context?.body;
    if (typeof ctxBody === 'object' && ctxBody !== null) {
      const message = (ctxBody as { error?: string }).error;
      if (typeof message === 'string' && message.trim()) {
        if (message === 'subscription_required') {
          return 'מקלדת Chatmen זמינה למנויים בלבד.';
        }
        return message;
      }
    }

    if (anyError.context?.status === 401) {
      return 'Sign in to use the assistant.';
    }
    if (anyError.context?.status === 402) {
      return 'מקלדת Chatmen זמינה למנויים בלבד.';
    }
    if (typeof anyError.message === 'string' && anyError.message.trim()) {
      return anyError.message;
    }
  }

  return String(error);
}
