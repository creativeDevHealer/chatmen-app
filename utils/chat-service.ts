import { decode } from 'base64-arraybuffer';

import { PersonaLabel } from '@/constants/mock-data';
import type { Database, Json } from '@/types/supabase';
import { PickedDeviceImage } from '@/utils/device-gallery';
import { requestChatmenReply } from '@/utils/gemini';
import { supabase } from '@/utils/supabase';

const CHAT_SCREENSHOT_BUCKET = 'chat-screenshots';
const DEFAULT_NEW_CHAT_TITLE = 'New Chat';
const DEFAULT_SCREENSHOT_PROMPT =
  'Analyze these screenshots and tell me what I should say next. Give me a quick read on the situation and 3 reply options.';
const MAX_GEMINI_HISTORY_MESSAGES = 12;
const MAX_INLINE_SCREENSHOT_BYTES = 18 * 1024 * 1024;

type ChatThreadRow = Database['public']['Tables']['chat_threads']['Row'];
type ChatMessageRow = Database['public']['Tables']['chat_messages']['Row'];

export type ChatSource = ChatThreadRow['source'];

export type StoredChatAttachment = {
  fileName: string;
  height: number | null;
  mimeType: string;
  path: string;
  width: number | null;
};

export type ChatAttachment = StoredChatAttachment & {
  url: string | null;
};

export type ChatThread = ChatThreadRow;

export type ChatMessage = Omit<ChatMessageRow, 'attachments'> & {
  attachments: ChatAttachment[];
};

type CreateChatThreadOptions = {
  activePersonaLabel: PersonaLabel | null;
  includeGreeting?: boolean;
  source: ChatSource;
  userId: string;
  userName: string;
};

type SendChatMessageOptions = {
  attachments: PickedDeviceImage[];
  personaLabel: PersonaLabel | null;
  text: string;
  thread: ChatThread;
  userId: string;
  userName: string;
};

export async function createChatThreadWithGreeting({
  activePersonaLabel,
  includeGreeting = true,
  source,
  userId,
  userName,
}: CreateChatThreadOptions) {
  const { data: thread, error } = await supabase
    .from('chat_threads')
    .insert({
      active_persona: activePersonaLabel,
      source,
      title: DEFAULT_NEW_CHAT_TITLE,
      user_id: userId,
    })
    .select(
      'id, user_id, title, source, active_persona, last_message_preview, last_message_at, created_at, updated_at'
    )
    .single();

  if (error) {
    throw error;
  }

  if (!includeGreeting) {
    return thread;
  }

  const greeting = buildAssistantGreeting(userName);
  const timestamp = new Date().toISOString();

  const { error: greetingError } = await supabase.from('chat_messages').insert({
    attachments: [],
    content: greeting,
    created_at: timestamp,
    persona_label: null,
    role: 'assistant',
    thread_id: thread.id,
    user_id: userId,
  });

  if (greetingError) {
    throw greetingError;
  }

  return await updateThreadState(thread.id, {
    active_persona: activePersonaLabel,
    last_message_at: timestamp,
    last_message_preview: compactPreview(greeting),
  });
}

export async function listChatThreads(userId: string) {
  const { data, error } = await supabase
    .from('chat_threads')
    .select(
      'id, user_id, title, source, active_persona, last_message_preview, last_message_at, created_at, updated_at'
    )
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });

  if (error) {
    throw error;
  }

  return data;
}

export async function getChatThread(threadId: string, userId: string) {
  const { data, error } = await supabase
    .from('chat_threads')
    .select(
      'id, user_id, title, source, active_persona, last_message_preview, last_message_at, created_at, updated_at'
    )
    .eq('id', threadId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data;
}

export async function listChatMessages(threadId: string, userId: string) {
  const { data, error } = await supabase
    .from('chat_messages')
    .select('id, thread_id, user_id, role, content, attachments, persona_label, created_at')
    .eq('thread_id', threadId)
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error) {
    throw error;
  }

  return await addSignedAttachmentUrls(data);
}

export async function deleteChatThread(threadId: string, userId: string) {
  const { data: messages, error: messageLookupError } = await supabase
    .from('chat_messages')
    .select('attachments')
    .eq('thread_id', threadId)
    .eq('user_id', userId);

  if (messageLookupError) {
    throw messageLookupError;
  }

  const attachmentPaths = [...new Set(messages.flatMap((message) => parseStoredAttachments(message.attachments).map((attachment) => attachment.path)))];

  if (attachmentPaths.length) {
    const { error: storageError } = await supabase.storage
      .from(CHAT_SCREENSHOT_BUCKET)
      .remove(attachmentPaths);

    if (storageError) {
      throw storageError;
    }
  }

  const { error: deleteError } = await supabase
    .from('chat_threads')
    .delete()
    .eq('id', threadId)
    .eq('user_id', userId);

  if (deleteError) {
    throw deleteError;
  }
}

export async function sendChatMessage({
  attachments,
  personaLabel,
  text,
  thread,
  userId,
  userName,
}: SendChatMessageOptions) {
  const trimmedText = text.trim();
  const prompt = buildPrompt(trimmedText, attachments.length);
  const displayContent = trimmedText;
  const personaForMessage = personaLabel;
  const uploadedAttachments = await uploadChatAttachments({
    attachments,
    threadId: thread.id,
    userId,
  });
  const history = await listPromptHistory(thread.id, userId);
  const timestamp = new Date().toISOString();
  const nextTitle = deriveThreadTitle(thread.title, prompt, attachments.length);

  const { error: userMessageError } = await supabase.from('chat_messages').insert({
    attachments: uploadedAttachments,
    content: displayContent,
    created_at: timestamp,
    persona_label: personaForMessage,
    role: 'user',
    thread_id: thread.id,
    user_id: userId,
  });

  if (userMessageError) {
    throw userMessageError;
  }

  await updateThreadState(thread.id, {
    active_persona: personaForMessage,
    last_message_at: timestamp,
    last_message_preview: compactPreview(getThreadPreview(displayContent, attachments.length)),
    title: nextTitle,
  });

  const assistantReply = await requestChatmenReply({
    history,
    personaLabel: personaForMessage,
    prompt,
    screenshots: attachments
      .filter((attachment) => attachment.base64)
      .map((attachment) => ({
        base64: attachment.base64 as string,
        fileName: attachment.fileName,
        mimeType: attachment.mimeType,
      })),
    userName,
  });

  const assistantTimestamp = new Date().toISOString();

  const { error: assistantMessageError } = await supabase.from('chat_messages').insert({
    attachments: [],
    content: assistantReply,
    created_at: assistantTimestamp,
    persona_label: personaForMessage,
    role: 'assistant',
    thread_id: thread.id,
    user_id: userId,
  });

  if (assistantMessageError) {
    throw assistantMessageError;
  }

  await updateThreadState(thread.id, {
    active_persona: personaForMessage,
    last_message_at: assistantTimestamp,
    last_message_preview: compactPreview(assistantReply),
    title: nextTitle,
  });
}

export function formatChatThreadTime(value: string | null) {
  if (!value) {
    return 'now';
  }

  const timestamp = new Date(value).getTime();

  if (Number.isNaN(timestamp)) {
    return 'now';
  }

  const diffMs = Date.now() - timestamp;
  const diffMinutes = Math.max(0, Math.floor(diffMs / 60000));

  if (diffMinutes < 1) {
    return 'now';
  }

  if (diffMinutes < 60) {
    return `${diffMinutes}m`;
  }

  const diffHours = Math.floor(diffMinutes / 60);

  if (diffHours < 24) {
    return `${diffHours}h`;
  }

  const diffDays = Math.floor(diffHours / 24);

  if (diffDays < 7) {
    return `${diffDays}d`;
  }

  return new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    month: 'short',
  }).format(timestamp);
}

export function buildAssistantGreeting(userName: string) {
  const firstName = userName.trim().split(/\s+/)[0] || 'there';

  return `\u{1F44B} Hey ${firstName}! I'm your personal dating coach. Send me screenshots of a conversation or a dating/social media profile and I'll tell you what to say. You can also ask me for dating advice or dope date ideas!`;
}

function buildPrompt(text: string, attachmentCount: number) {
  if (text) {
    return text;
  }

  if (attachmentCount > 0) {
    return DEFAULT_SCREENSHOT_PROMPT;
  }

  return '';
}

async function listPromptHistory(threadId: string, userId: string) {
  const { data, error } = await supabase
    .from('chat_messages')
    .select('role, content, attachments, persona_label, created_at')
    .eq('thread_id', threadId)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(MAX_GEMINI_HISTORY_MESSAGES);

  if (error) {
    throw error;
  }

  return data
    .slice()
    .reverse()
    .map((message) => ({
      attachmentCount: parseStoredAttachments(message.attachments).length || undefined,
      personaLabel: (message.persona_label as PersonaLabel | null) ?? null,
      role: message.role,
      text: message.content,
    }));
}

async function uploadChatAttachments({
  attachments,
  threadId,
  userId,
}: {
  attachments: PickedDeviceImage[];
  threadId: string;
  userId: string;
}) {
  if (!attachments.length) {
    return [] as StoredChatAttachment[];
  }

  const totalBytes = attachments.reduce(
    (sum, attachment) => sum + getBase64ByteLength(attachment.base64),
    0
  );

  if (totalBytes > MAX_INLINE_SCREENSHOT_BYTES) {
    throw new Error('Selected screenshots are too large. Pick fewer or smaller images.');
  }

  const uploadedAttachments: StoredChatAttachment[] = [];

  for (const [index, attachment] of attachments.entries()) {
    if (!attachment.base64) {
      throw new Error('A selected screenshot was missing image data.');
    }

    const extension = getFileExtension(attachment.fileName, attachment.mimeType);
    const safeBaseName = sanitizeFileName(attachment.fileName.replace(/\.[^.]+$/, ''));
    const path = `${userId}/${threadId}/${Date.now()}-${index + 1}-${safeBaseName}.${extension}`;

    const { error } = await supabase.storage
      .from(CHAT_SCREENSHOT_BUCKET)
      .upload(path, decode(attachment.base64), {
        contentType: attachment.mimeType,
        upsert: false,
      });

    if (error) {
      throw error;
    }

    uploadedAttachments.push({
      fileName: attachment.fileName,
      height: attachment.height,
      mimeType: attachment.mimeType,
      path,
      width: attachment.width,
    });
  }

  return uploadedAttachments;
}

async function addSignedAttachmentUrls(messages: ChatMessageRow[]) {
  const pathSet = new Set<string>();

  for (const message of messages) {
    for (const attachment of parseStoredAttachments(message.attachments)) {
      pathSet.add(attachment.path);
    }
  }

  const urlEntries = await Promise.all(
    [...pathSet].map(async (path) => {
      const { data, error } = await supabase.storage
        .from(CHAT_SCREENSHOT_BUCKET)
        .createSignedUrl(path, 60 * 60 * 24 * 7);

      return [path, error ? null : data.signedUrl] as const;
    })
  );
  const urlMap = new Map(urlEntries);

  return messages.map<ChatMessage>((message) => ({
    ...message,
    attachments: parseStoredAttachments(message.attachments).map((attachment) => ({
      ...attachment,
      url: urlMap.get(attachment.path) ?? null,
    })),
  }));
}

async function updateThreadState(
  threadId: string,
  updates: Database['public']['Tables']['chat_threads']['Update']
) {
  const { data, error } = await supabase
    .from('chat_threads')
    .update(updates)
    .eq('id', threadId)
    .select(
      'id, user_id, title, source, active_persona, last_message_preview, last_message_at, created_at, updated_at'
    )
    .single();

  if (error) {
    throw error;
  }

  return data;
}

function deriveThreadTitle(currentTitle: string, prompt: string, attachmentCount: number) {
  if (currentTitle && currentTitle !== DEFAULT_NEW_CHAT_TITLE) {
    return currentTitle;
  }

  if (!prompt.trim()) {
    return DEFAULT_NEW_CHAT_TITLE;
  }

  if (!prompt.trim() && attachmentCount > 0) {
    return 'Screenshot Analysis';
  }

  if (attachmentCount > 0 && prompt === DEFAULT_SCREENSHOT_PROMPT) {
    return 'Screenshot Analysis';
  }

  const cleaned = prompt.replace(/\s+/g, ' ').trim();

  if (cleaned.length <= 34) {
    return cleaned;
  }

  return `${cleaned.slice(0, 34).trimEnd()}...`;
}

function compactPreview(content: string) {
  const cleaned = content.replace(/\s+/g, ' ').trim();

  if (cleaned.length <= 96) {
    return cleaned;
  }

  return `${cleaned.slice(0, 96).trimEnd()}...`;
}

function getThreadPreview(displayContent: string, attachmentCount: number) {
  if (displayContent.trim()) {
    return displayContent;
  }

  if (attachmentCount > 0) {
    return `Shared ${attachmentCount} screenshot${attachmentCount === 1 ? '' : 's'}`;
  }

  return DEFAULT_NEW_CHAT_TITLE;
}

function parseStoredAttachments(value: Json) {
  if (!Array.isArray(value)) {
    return [] as StoredChatAttachment[];
  }

  return value.flatMap<StoredChatAttachment>((entry) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return [];
    }

    const path = typeof entry.path === 'string' ? entry.path : '';

    if (!path) {
      return [];
    }

    return [
      {
        fileName: typeof entry.fileName === 'string' ? entry.fileName : 'screenshot.jpg',
        height: typeof entry.height === 'number' ? entry.height : null,
        mimeType: typeof entry.mimeType === 'string' ? entry.mimeType : 'image/jpeg',
        path,
        width: typeof entry.width === 'number' ? entry.width : null,
      },
    ];
  });
}

function sanitizeFileName(fileName: string) {
  const cleaned = fileName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return cleaned || 'screenshot';
}

function getFileExtension(fileName: string, mimeType: string) {
  const match = fileName.match(/\.([a-z0-9]+)$/i);

  if (match?.[1]) {
    return match[1].toLowerCase();
  }

  if (mimeType === 'image/png') {
    return 'png';
  }

  if (mimeType === 'image/webp') {
    return 'webp';
  }

  return 'jpg';
}

function getBase64ByteLength(base64: string | null) {
  if (!base64) {
    return 0;
  }

  const sanitized = base64.replace(/\s+/g, '');
  const padding = sanitized.endsWith('==') ? 2 : sanitized.endsWith('=') ? 1 : 0;

  return Math.floor((sanitized.length * 3) / 4) - padding;
}
