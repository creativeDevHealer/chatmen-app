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

type NativeProxyConfig = {
  supabaseUrl: string;
  accessToken: string;
  refreshToken: string;
  expiresAtMs: number;
};

type ChatmenKeyboardModuleShape = {
  getStatus: () => Promise<NativeKeyboardStatus>;
  openInputMethodSettings: () => Promise<void>;
  setActivePersona: (label: string | null) => Promise<void>;
  setRuntimeConfig?: (apiKey: string | null, model: string | null) => Promise<void>;
  setProxyConfig?: (
    supabaseUrl: string | null,
    accessToken: string | null,
    expiresAt: number,
    refreshToken: string | null,
    supabaseAnonKey: string | null,
  ) => Promise<void>;
  getProxyConfig?: () => Promise<NativeProxyConfig | null>;
  setChatmenAccess?: (enabled: boolean) => Promise<void>;
  showInputMethodPicker: () => Promise<void>;
};

export type ChatmenKeyboardProxyConfig = {
  supabaseUrl: string;
  accessToken: string;
  refreshToken: string;
  expiresAtMs: number;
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
    const nativeEnabled = Boolean(status.enabled);
    const nativeFullAccess = Boolean(status.fullAccess);
    const nativeConfirmed = nativeEnabled && nativeFullAccess;
    const now = Date.now();
    const settingsOpenedAt = readNumberFromLocalStorage(IOS_KEYBOARD_SETTINGS_OPENED_AT_KEY);
    const hasRecentSettingsRoundTrip =
      settingsOpenedAt > 0 && now - settingsOpenedAt <= IOS_KEYBOARD_SETTINGS_PROMOTION_WINDOW_MS;

    // iOS UIKeyboardInputModes can briefly miss a freshly-enabled keyboard, so we treat the
    // 10-minute window after the user opens Settings as "trust the user" — but outside that
    // window, native is the source of truth and we drop the stored confirmation.
    if (nativeConfirmed) {
      writeBooleanToLocalStorage(IOS_KEYBOARD_SETUP_CONFIRMED_KEY, true);
      writeNumberToLocalStorage(IOS_KEYBOARD_SETTINGS_OPENED_AT_KEY, 0);
    } else if (!hasRecentSettingsRoundTrip) {
      writeBooleanToLocalStorage(IOS_KEYBOARD_SETUP_CONFIRMED_KEY, false);
    }

    const trustCachedConfirmation =
      hasRecentSettingsRoundTrip && readBooleanFromLocalStorage(IOS_KEYBOARD_SETUP_CONFIRMED_KEY);

    return {
      active: Boolean(status.active),
      enabled: nativeEnabled || hasRecentSettingsRoundTrip || trustCachedConfirmation,
      fullAccess: nativeFullAccess || hasRecentSettingsRoundTrip || trustCachedConfirmation,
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

export async function syncChatmenKeyboardRuntimeConfig(
  apiKey: string | null,
  model: string | null
): Promise<void> {
  if ((Platform.OS !== 'android' && Platform.OS !== 'ios') || !nativeModule?.setRuntimeConfig) {
    return;
  }

  await nativeModule.setRuntimeConfig(apiKey, model);
}

export async function syncChatmenKeyboardProxyConfig(
  supabaseUrl: string | null,
  accessToken: string | null,
  expiresAt: number | null,
  refreshToken: string | null,
  supabaseAnonKey: string | null
): Promise<void> {
  if ((Platform.OS !== 'android' && Platform.OS !== 'ios') || !nativeModule?.setProxyConfig) {
    return;
  }

  await nativeModule.setProxyConfig(
    supabaseUrl,
    accessToken,
    expiresAt ?? 0,
    refreshToken,
    supabaseAnonKey,
  );
}

// Reads tokens from shared UserDefaults / SharedPreferences. Used on host
// bootstrap to adopt tokens the keyboard may have refreshed while the host was
// closed — Supabase rotates refresh tokens on use, so the host's AsyncStorage
// copy would otherwise be stale and the next supabase-js refresh would 400 and
// sign the user out.
export async function getChatmenKeyboardProxyConfig(): Promise<ChatmenKeyboardProxyConfig | null> {
  if ((Platform.OS !== 'android' && Platform.OS !== 'ios') || !nativeModule?.getProxyConfig) {
    return null;
  }

  const config = await nativeModule.getProxyConfig();
  if (!config) {
    return null;
  }

  return {
    supabaseUrl: config.supabaseUrl ?? '',
    accessToken: config.accessToken ?? '',
    refreshToken: config.refreshToken ?? '',
    expiresAtMs: typeof config.expiresAtMs === 'number' ? config.expiresAtMs : 0,
  };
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
