import { PropsWithChildren, createContext, useCallback, useContext, useMemo, useRef } from 'react';

import { PickedDeviceImage } from '@/utils/device-gallery';

export type PendingChatIntent = {
  attachments: PickedDeviceImage[];
  autoSend?: boolean;
  text?: string;
};

type ChatIntentContextValue = {
  consumePendingIntent: (threadId: string) => PendingChatIntent | null;
  setPendingIntent: (threadId: string, intent: PendingChatIntent) => void;
};

const ChatIntentContext = createContext<ChatIntentContextValue | null>(null);

export function ChatIntentProvider({ children }: PropsWithChildren) {
  const pendingIntentsRef = useRef<Record<string, PendingChatIntent>>({});

  const setPendingIntent = useCallback((threadId: string, intent: PendingChatIntent) => {
    pendingIntentsRef.current[threadId] = intent;
  }, []);

  const consumePendingIntent = useCallback((threadId: string) => {
    const nextIntent = pendingIntentsRef.current[threadId] ?? null;

    if (nextIntent) {
      delete pendingIntentsRef.current[threadId];
    }

    return nextIntent;
  }, []);

  const value = useMemo<ChatIntentContextValue>(
    () => ({
      consumePendingIntent,
      setPendingIntent,
    }),
    [consumePendingIntent, setPendingIntent]
  );

  return <ChatIntentContext.Provider value={value}>{children}</ChatIntentContext.Provider>;
}

export function useChatIntent() {
  const context = useContext(ChatIntentContext);

  if (!context) {
    throw new Error('useChatIntent must be used inside ChatIntentProvider');
  }

  return context;
}
