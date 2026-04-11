import { PersonaLabel, personaDetails } from '@/constants/mock-data';

export type GeminiConversationTurn = {
  attachmentCount?: number;
  personaLabel?: PersonaLabel | null;
  role: 'assistant' | 'user';
  text: string;
};

export type GeminiInlineImage = {
  base64: string;
  fileName: string;
  mimeType: string;
};

type RequestChatmenReplyOptions = {
  history: GeminiConversationTurn[];
  personaLabel: PersonaLabel | null;
  prompt: string;
  screenshots: GeminiInlineImage[];
  userName: string;
};

type GeminiResponse = {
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

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

export async function requestChatmenReply({
  history,
  personaLabel,
  prompt,
  screenshots,
  userName,
}: RequestChatmenReplyOptions) {
  const apiKey = process.env.EXPO_PUBLIC_GEMINI_API_KEY?.trim();
  const model = process.env.EXPO_PUBLIC_GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;

  if (!apiKey) {
    throw new Error('Missing EXPO_PUBLIC_GEMINI_API_KEY.');
  }

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        system_instruction: {
          parts: [
            {
              text: buildSystemInstruction(personaLabel, userName),
            },
          ],
        },
        contents: buildContents(history, prompt, screenshots, personaLabel),
      }),
    }
  );

  const data = (await response.json()) as GeminiResponse;

  if (!response.ok) {
    throw new Error(data.error?.message || 'Gemini request failed.');
  }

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

  return normalizeAssistantText(text);
}

function buildContents(
  history: GeminiConversationTurn[],
  prompt: string,
  screenshots: GeminiInlineImage[],
  personaLabel: PersonaLabel | null
) {
  const normalizedHistory = trimLeadingAssistantTurns(history);
  const historyContents = normalizedHistory.map((turn) => ({
    role: turn.role === 'assistant' ? 'model' : 'user',
    parts: [
      {
        text: formatConversationTurn(turn),
      },
    ],
  }));

  const currentPromptParts = [
    {
      text: prependCurrentPersonaNote(prompt, personaLabel),
    },
    ...screenshots.map((screenshot) => ({
      inline_data: {
        mime_type: screenshot.mimeType,
        data: screenshot.base64,
      },
    })),
  ];

  return [
    ...historyContents,
    {
      role: 'user',
      parts: currentPromptParts,
    },
  ];
}

function trimLeadingAssistantTurns(history: GeminiConversationTurn[]) {
  const firstUserIndex = history.findIndex((turn) => turn.role === 'user');

  if (firstUserIndex === -1) {
    return [];
  }

  if (firstUserIndex === 0) {
    return history;
  }

  return history.slice(firstUserIndex);
}

function appendAttachmentNote(text: string, attachmentCount?: number) {
  if (!attachmentCount) {
    return text;
  }

  const attachmentNote = `[Shared ${attachmentCount} screenshot${attachmentCount === 1 ? '' : 's'}]`;
  const trimmedText = text.trim();

  if (!trimmedText) {
    return attachmentNote;
  }

  return `${trimmedText}\n\n${attachmentNote}`;
}

function prependCurrentPersonaNote(text: string, personaLabel: PersonaLabel | null) {
  const personaNote = personaLabel
    ? `[Current persona for this message: ${personaLabel}]`
    : '[Current persona for this message: Auto]';

  const body = text.trim();
  return body ? `${personaNote}\n${body}` : personaNote;
}

function formatConversationTurn(turn: GeminiConversationTurn) {
  const annotations: string[] = [];

  if (turn.personaLabel) {
    annotations.push(
      turn.role === 'assistant'
        ? `[Assistant replied in the ${turn.personaLabel} persona]`
        : `[User selected the ${turn.personaLabel} persona for this message]`
    );
  }

  annotations.push(appendAttachmentNote(turn.text, turn.attachmentCount));

  return annotations.filter(Boolean).join('\n');
}

function buildSystemInstruction(personaLabel: PersonaLabel | null, userName: string) {
  const personaInstruction = personaLabel
    ? `Adopt the "${personaLabel}" persona. ${personaDetails[personaLabel].description}`
    : 'Auto-pick the tone that will most likely get the user a confident, attractive, and natural result.';

  return [
    `You are Chatmen, ${userName}'s personal dating coach and texting assistant.`,
    'Help with dating chats, social conversations, profile analysis, screenshot analysis, and reply writing.',
    'If screenshots are provided, extract the important context before answering. If text in the screenshot is unclear, say that briefly and then work with what is visible.',
    'Different messages in the same thread can use different personas. Always follow the persona selected for the current message, not the previous one.',
    personaInstruction,
    'Be concise, specific, and actionable.',
    'When the user asks what to say next, give: a quick vibe read, 3 reply options, and one short strategy note.',
    'Avoid robotic language, moralizing, or long essays.',
    'Do not use markdown formatting, no bold markers, no headings, and no code fences.',
    'IMPORTANT: Always respond in the same language the user wrote their message in. If the user writes in Hebrew, respond entirely in Hebrew. If the user writes in English, respond entirely in English.',
  ].join(' ');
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
