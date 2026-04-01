import { AppState, Platform } from 'react-native';
import {
  createContext,
  PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  getChatmenKeyboardStatus,
  openChatmenKeyboardSettings,
  showChatmenKeyboardPicker,
  type ChatmenKeyboardStatus,
} from '@/utils/chatmen-keyboard';

type KeyboardStatusContextValue = {
  isReady: boolean;
  openSettings: () => Promise<void>;
  refreshStatus: () => Promise<void>;
  requiresSetup: boolean;
  showPicker: () => Promise<void>;
  status: ChatmenKeyboardStatus;
};

const initialStatus: ChatmenKeyboardStatus = {
  active: false,
  enabled: false,
  id: null,
  supported: false,
};

const KeyboardStatusContext = createContext<KeyboardStatusContextValue | null>(null);

export function KeyboardStatusProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState(initialStatus);
  const [isReady, setIsReady] = useState(false);

  const refreshStatus = useCallback(async () => {
    try {
      const nextStatus = await getChatmenKeyboardStatus();
      setStatus(nextStatus);
    } catch {
      setStatus(initialStatus);
    } finally {
      setIsReady(true);
    }
  }, []);

  useEffect(() => {
    void refreshStatus();

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void refreshStatus();
      }
    });

    return () => {
      subscription.remove();
    };
  }, [refreshStatus]);

  const openSettings = useCallback(async () => {
    await openChatmenKeyboardSettings();
  }, []);

  const showPicker = useCallback(async () => {
    await showChatmenKeyboardPicker();
  }, []);

  const requiresSetup =
    Platform.OS === 'android' && status.supported && !status.enabled;

  const value = useMemo<KeyboardStatusContextValue>(
    () => ({
      isReady,
      openSettings,
      refreshStatus,
      requiresSetup,
      showPicker,
      status,
    }),
    [isReady, openSettings, refreshStatus, requiresSetup, showPicker, status]
  );

  return (
    <KeyboardStatusContext.Provider value={value}>
      {children}
    </KeyboardStatusContext.Provider>
  );
}

export function useKeyboardStatus() {
  const context = useContext(KeyboardStatusContext);

  if (!context) {
    throw new Error('useKeyboardStatus must be used inside KeyboardStatusProvider');
  }

  return context;
}
