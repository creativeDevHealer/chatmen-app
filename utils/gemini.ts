import { PersonaLabel } from '@/constants/mock-data';
import { callChatmenReply } from '@/utils/chatmen-reply';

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

export async function requestChatmenReply({
  history,
  personaLabel,
  prompt,
  screenshots,
  userName,
}: RequestChatmenReplyOptions) {
  const { text } = await callChatmenReply({
    mode: 'chat',
    persona: personaLabel ?? null,
    userName,
    prompt,
    history: history.map((turn) => ({
      role: turn.role,
      text: turn.text,
      personaLabel: turn.personaLabel ?? null,
      attachmentCount: turn.attachmentCount,
    })),
    screenshots: screenshots.map((screenshot) => ({
      mimeType: screenshot.mimeType,
      base64: screenshot.base64,
    })),
  });

  if (!text) {
    throw new Error('Assistant returned an empty response.');
  }

  return text;
}
