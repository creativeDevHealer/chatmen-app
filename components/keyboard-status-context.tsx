import 'expo-sqlite/localStorage/install';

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
  dismissSetupIntro: () => void;
  isReady: boolean;
  openSettings: () => Promise<void>;
  refreshStatus: () => Promise<void>;
  requiresSetup: boolean;
  shouldShowSetupIntro: boolean;
  showPicker: () => Promise<void>;
  status: ChatmenKeyboardStatus;
};

const initialStatus: ChatmenKeyboardStatus = {
  active: false,
  enabled: false,
  fullAccess: false,
  id: null,
  supported: false,
};

const KEYBOARD_SETUP_INTRO_STORAGE_KEY = '@chatmen/keyboard-setup-intro-dismissed';

const KeyboardStatusContext = createContext<KeyboardStatusContextValue | null>(null);

export function KeyboardStatusProvider({ children }: PropsWithChildren) {
  const [status, setStatus] = useState(initialStatus);
  const [isReady, setIsReady] = useState(false);
  const [hasDismissedSetupIntro, setHasDismissedSetupIntro] = useState(
    readKeyboardSetupIntroDismissedFlag()
  );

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

  const dismissSetupIntro = useCallback(() => {
    writeKeyboardSetupIntroDismissedFlag(true);
    setHasDismissedSetupIntro(true);
  }, []);

  const requiresSetup =
    status.supported &&
    (
      Platform.OS === 'android'
        ? !status.enabled
        : !status.enabled || !status.fullAccess
    );
  const shouldShowSetupIntro =
    Platform.OS === 'ios' &&
    status.supported &&
    (!status.enabled || !status.fullAccess) &&
    !hasDismissedSetupIntro;

  const value = useMemo<KeyboardStatusContextValue>(
    () => ({
      dismissSetupIntro,
      isReady,
      openSettings,
      refreshStatus,
      requiresSetup,
      shouldShowSetupIntro,
      showPicker,
      status,
    }),
    [
      dismissSetupIntro,
      isReady,
      openSettings,
      refreshStatus,
      requiresSetup,
      shouldShowSetupIntro,
      showPicker,
      status,
    ]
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

function readKeyboardSetupIntroDismissedFlag() {
  try {
    return globalThis.localStorage?.getItem(KEYBOARD_SETUP_INTRO_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeKeyboardSetupIntroDismissedFlag(value: boolean) {
  try {
    globalThis.localStorage?.setItem(KEYBOARD_SETUP_INTRO_STORAGE_KEY, value ? '1' : '0');
  } catch {
    // Ignore storage failures and fall back to in-memory state for this session.
  }
}
