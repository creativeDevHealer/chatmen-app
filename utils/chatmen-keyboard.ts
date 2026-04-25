import { NativeModules, Platform } from 'react-native';

type NativeKeyboardStatus = {
  active: boolean;
  enabled: boolean;
  fullAccess?: boolean;
  id: string;
};

export type ChatmenKeyboardStatus = {
  active: boolean;
  enabled: boolean;
  fullAccess: boolean;
  id: string | null;
  supported: boolean;
};

type ChatmenKeyboardModuleShape = {
  getStatus: () => Promise<NativeKeyboardStatus>;
  openInputMethodSettings: () => Promise<void>;
  setActivePersona: (label: string | null) => Promise<void>;
  setRuntimeConfig?: (
    supabaseUrl: string | null,
    supabaseAnonKey: string | null,
    accessToken: string | null,
    model: string | null
  ) => Promise<void>;
  setChatmenAccess?: (enabled: boolean) => Promise<void>;
  showInputMethodPicker: () => Promise<void>;
};

const nativeModule = NativeModules.ChatmenKeyboardModule as
  | ChatmenKeyboardModuleShape
  | undefined;

const fallbackStatus: ChatmenKeyboardStatus = {
  active: false,
  enabled: false,
  fullAccess: false,
  id: null,
  supported: false,
};

const IOS_KEYBOARD_SETUP_CONFIRMED_KEY = '@chatmen/ios-keyboard-setup-confirmed';
const IOS_KEYBOARD_SETTINGS_OPENED_AT_KEY = '@chatmen/ios-keyboard-settings-opened-at';
const IOS_KEYBOARD_SETTINGS_PROMOTION_WINDOW_MS = 10 * 60 * 1000;

export async function getChatmenKeyboardStatus(): Promise<ChatmenKeyboardStatus> {
  if ((Platform.OS !== 'android' && Platform.OS !== 'ios') || !nativeModule) {
    return fallbackStatus;
  }

  const status = await nativeModule.getStatus();

  if (Platform.OS === 'ios') {
    const now = Date.now();
    const settingsOpenedAt = readNumberFromLocalStorage(IOS_KEYBOARD_SETTINGS_OPENED_AT_KEY);
    const hasRecentSettingsRoundTrip =
      settingsOpenedAt > 0 && now - settingsOpenedAt <= IOS_KEYBOARD_SETTINGS_PROMOTION_WINDOW_MS;
    const hasConfirmedSetup =
      readBooleanFromLocalStorage(IOS_KEYBOARD_SETUP_CONFIRMED_KEY) ||
      hasRecentSettingsRoundTrip ||
      (Boolean(status.enabled) && Boolean(status.fullAccess));

    if (hasConfirmedSetup) {
      writeBooleanToLocalStorage(IOS_KEYBOARD_SETUP_CONFIRMED_KEY, true);
    }

    if (Boolean(status.enabled) && Boolean(status.fullAccess)) {
      writeNumberToLocalStorage(IOS_KEYBOARD_SETTINGS_OPENED_AT_KEY, 0);
    }

    return {
      active: Boolean(status.active),
      enabled: Boolean(status.enabled) || hasConfirmedSetup,
      fullAccess: Boolean(status.fullAccess) || hasConfirmedSetup,
      id: status.id ?? null,
      supported: true,
    };
  }

  return {
    active: Boolean(status.active),
    enabled: Boolean(status.enabled),
    fullAccess: Boolean(status.fullAccess),
    id: status.id ?? null,
    supported: true,
  };
}

export async function openChatmenKeyboardSettings(): Promise<void> {
  if ((Platform.OS !== 'android' && Platform.OS !== 'ios') || !nativeModule) {
    return;
  }

  if (Platform.OS === 'ios') {
    writeNumberToLocalStorage(IOS_KEYBOARD_SETTINGS_OPENED_AT_KEY, Date.now());
  }

  await nativeModule.openInputMethodSettings();
}

export async function showChatmenKeyboardPicker(): Promise<void> {
  if (Platform.OS !== 'android' || !nativeModule) {
    return;
  }

  await nativeModule.showInputMethodPicker();
}

export async function syncChatmenKeyboardActivePersona(
  label: string | null
): Promise<void> {
  if ((Platform.OS !== 'android' && Platform.OS !== 'ios') || !nativeModule) {
    return;
  }

  await nativeModule.setActivePersona(label);
}

export type ChatmenKeyboardRuntimeConfig = {
  accessToken: string | null;
  model: string | null;
  supabaseAnonKey: string | null;
  supabaseUrl: string | null;
};

export async function syncChatmenKeyboardRuntimeConfig(
  config: ChatmenKeyboardRuntimeConfig | null
): Promise<void> {
  if ((Platform.OS !== 'android' && Platform.OS !== 'ios') || !nativeModule?.setRuntimeConfig) {
    return;
  }

  await nativeModule.setRuntimeConfig(
    config?.supabaseUrl ?? null,
    config?.supabaseAnonKey ?? null,
    config?.accessToken ?? null,
    config?.model ?? null
  );
}

export async function syncChatmenKeyboardAccess(allowed: boolean): Promise<void> {
  if ((Platform.OS !== 'android' && Platform.OS !== 'ios') || !nativeModule?.setChatmenAccess) {
    return;
  }

  await nativeModule.setChatmenAccess(allowed);
}

function readBooleanFromLocalStorage(key: string) {
  try {
    return globalThis.localStorage?.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeBooleanToLocalStorage(key: string, value: boolean) {
  try {
    globalThis.localStorage?.setItem(key, value ? '1' : '0');
  } catch {
    // Ignore storage failures.
  }
}

function readNumberFromLocalStorage(key: string) {
  try {
    const rawValue = globalThis.localStorage?.getItem(key);
    if (!rawValue) {
      return 0;
    }

    const parsed = Number(rawValue);
    return Number.isFinite(parsed) ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeNumberToLocalStorage(key: string, value: number) {
  try {
    globalThis.localStorage?.setItem(key, String(value));
  } catch {
    // Ignore storage failures.
  }
}
