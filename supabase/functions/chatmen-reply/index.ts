// Single proxy endpoint for every Gemini-backed Chatmen feature: in-app chat,
// roster analysis, and the iOS/Android keyboard reply generators. Holds the
// Gemini API key in a server-side secret, gates on a verified Supabase
// session + active subscription, and centralises every prompt.

import { jsonResponse } from '../_shared/revenuecat.ts';
import { requireSubscribedUser } from '../_shared/auth.ts';
import { callGemini, extractGeminiText } from '../_shared/gemini.ts';
import {
  ChatHistoryTurn,
  KEYBOARD_CONVERSATION_RESPONSE_SCHEMA,
  KEYBOARD_SCREENSHOT_RESPONSE_SCHEMA,
  ROSTER_RESPONSE_SCHEMA,
  ROSTER_SYSTEM_INSTRUCTION,
  buildChatContents,
  buildChatSystemInstruction,
  buildKeyboardConversationSystemInstruction,
  buildKeyboardConversationUserPrompt,
  buildKeyboardScreenshotSystemInstruction,
  buildKeyboardScreenshotUserPrompt,
  buildRosterPrompt,
} from './prompts.ts';

type InlineImage = { mimeType: string; base64: string };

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

type ChatmenRequest =
  | ChatRequest
  | RosterRequest
  | KeyboardScreenshotRequest
  | KeyboardConversationRequest;

Deno.serve(async (request) => {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, { status: 405 });
  }

  const auth = await requireSubscribedUser(request);
  if ('response' in auth) return auth.response;

  let payload: ChatmenRequest;
  try {
    payload = (await request.json()) as ChatmenRequest;
  } catch {
    return jsonResponse({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  try {
    switch (payload.mode) {
      case 'chat':
        return jsonResponse(await handleChat(payload));
      case 'roster':
        return jsonResponse(await handleRoster(payload));
      case 'kb-screenshot':
        return jsonResponse(await handleKeyboardScreenshot(payload));
      case 'kb-conversation':
        return jsonResponse(await handleKeyboardConversation(payload));
      default:
        return jsonResponse({ error: 'Unknown mode.' }, { status: 400 });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Assistant request failed.';
    return jsonResponse({ error: message }, { status: 500 });
  }
});

async function handleChat(req: ChatRequest) {
  const data = await callGemini({
    systemInstruction: {
      parts: [{ text: buildChatSystemInstruction(req.persona, req.userName) }],
    },
    contents: buildChatContents(req.history ?? [], req.prompt ?? '', req.screenshots ?? [], req.persona),
  });

  return { text: normalizeAssistantText(extractGeminiText(data)) };
}

async function handleRoster(req: RosterRequest) {
  const screenshots = req.screenshots ?? [];

  const data = await callGemini({
    systemInstruction: { parts: [{ text: ROSTER_SYSTEM_INSTRUCTION }] },
    contents: [
      {
        role: 'user',
        parts: [
          { text: buildRosterPrompt(req.userName, screenshots.length) },
          ...screenshots.flatMap((screenshot, index) => [
            { text: `צילום מסך ${index + 1}` },
            { inline_data: { mime_type: screenshot.mimeType, data: screenshot.base64 } },
          ]),
        ],
      },
    ],
    generationConfig: {
      temperature: 0.45,
      responseMimeType: 'application/json',
      responseSchema: ROSTER_RESPONSE_SCHEMA,
    },
  });

  const rawText = extractGeminiText(data);
  return { rawText };
}

async function handleKeyboardScreenshot(req: KeyboardScreenshotRequest) {
  if (!req.screenshot?.base64) {
    throw new Error('Missing screenshot data.');
  }

  const data = await callGemini({
    systemInstruction: {
      parts: [{ text: buildKeyboardScreenshotSystemInstruction(req.persona ?? null) }],
    },
    generationConfig: {
      temperature: 0.7,
      topP: 0.92,
      candidateCount: 1,
      maxOutputTokens: 3072,
      responseMimeType: 'application/json',
      responseSchema: KEYBOARD_SCREENSHOT_RESPONSE_SCHEMA,
      thinkingConfig: { thinkingBudget: 2048 },
    },
    contents: [
      {
        role: 'user',
        parts: [
          { text: buildKeyboardScreenshotUserPrompt(req.context) },
          {
            inline_data: {
              mime_type: req.screenshot.mimeType,
              data: req.screenshot.base64,
            },
          },
        ],
      },
    ],
  });

  return { rawText: reverseOptionsInRawJson(extractGeminiText(data)) };
}

/**
 * Empirically, gemini-2.5-flash places its strongest screenshot replies LAST in
 * the `options` array (the chain-of-thought through `vibeRead`/`lastIncomingMessage`
 * seems to commit to the obvious safe replies first and explore stronger ones
 * later). Users see the first suggestion first, so reverse the array here so
 * "best" sits at the top of the keyboard's vertical list. This is a single
 * point of control for both iOS and Android keyboards.
 */
function reverseOptionsInRawJson(rawText: string): string {
  const withoutFences = rawText.replace(/```json|```/gi, '').trim();
  const firstBrace = withoutFences.indexOf('{');
  const lastBrace = withoutFences.lastIndexOf('}');

  if (firstBrace === -1 || lastBrace <= firstBrace) {
    return rawText;
  }

  try {
    const parsed = JSON.parse(withoutFences.slice(firstBrace, lastBrace + 1));
    if (Array.isArray(parsed?.options)) {
      parsed.options = [...parsed.options].reverse();
    }
    return JSON.stringify(parsed);
  } catch {
    return rawText;
  }
}

async function handleKeyboardConversation(req: KeyboardConversationRequest) {
  const data = await callGemini({
    systemInstruction: {
      parts: [{ text: buildKeyboardConversationSystemInstruction(req.persona ?? null) }],
    },
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: KEYBOARD_CONVERSATION_RESPONSE_SCHEMA,
      temperature: 0.85,
      candidateCount: 1,
      maxOutputTokens: 1024,
      thinkingConfig: { thinkingBudget: 0 },
    },
    contents: [
      {
        role: 'user',
        parts: [{ text: buildKeyboardConversationUserPrompt(req.context) }],
      },
    ],
  });

  return { rawText: extractGeminiText(data) };
}

function normalizeAssistantText(text: string) {
  return text
    .replace(/\r/g, '')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
