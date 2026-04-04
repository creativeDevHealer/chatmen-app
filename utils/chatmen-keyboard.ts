import { NativeModules, Platform } from 'react-native';

type NativeKeyboardStatus = {
  active: boolean;
  enabled: boolean;
  id: string;
};

export type ChatmenKeyboardStatus = {
  active: boolean;
  enabled: boolean;
  id: string | null;
  supported: boolean;
};

type ChatmenKeyboardModuleShape = {
  getStatus: () => Promise<NativeKeyboardStatus>;
  openInputMethodSettings: () => Promise<void>;
  setActivePersona: (label: string | null) => Promise<void>;
  setRuntimeConfig?: (apiKey: string | null, model: string | null) => Promise<void>;
  showInputMethodPicker: () => Promise<void>;
};

const nativeModule = NativeModules.ChatmenKeyboardModule as
  | ChatmenKeyboardModuleShape
  | undefined;

const IOS_KEYBOARD_SETUP_CONFIRMED_STORAGE_KEY = '@chatmen/ios-keyboard-setup-confirmed';

const fallbackStatus: ChatmenKeyboardStatus = {
  active: false,
  enabled: false,
  id: null,
  supported: false,
};

export async function getChatmenKeyboardStatus(): Promise<ChatmenKeyboardStatus> {
  if ((Platform.OS !== 'android' && Platform.OS !== 'ios') || !nativeModule) {
    return fallbackStatus;
  }

  const status = await nativeModule.getStatus();
  const nativeEnabled = Boolean(status.enabled);
  const iosConfirmedEnabled = Platform.OS === 'ios' && !nativeEnabled && readIosKeyboardSetupConfirmedFlag();

  if (Platform.OS === 'ios' && nativeEnabled) {
    writeIosKeyboardSetupConfirmedFlag(true);
  }

  return {
    active: Boolean(status.active),
    enabled: nativeEnabled || iosConfirmedEnabled,
    id: status.id ?? null,
    supported: true,
  };
}

export async function openChatmenKeyboardSettings(): Promise<void> {
  if ((Platform.OS !== 'android' && Platform.OS !== 'ios') || !nativeModule) {
    return;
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

export function confirmChatmenKeyboardSetup(): void {
  writeIosKeyboardSetupConfirmedFlag(true);
}

function readIosKeyboardSetupConfirmedFlag() {
  try {
    return globalThis.localStorage?.getItem(IOS_KEYBOARD_SETUP_CONFIRMED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeIosKeyboardSetupConfirmedFlag(value: boolean) {
  try {
    globalThis.localStorage?.setItem(IOS_KEYBOARD_SETUP_CONFIRMED_STORAGE_KEY, value ? '1' : '0');
  } catch {
    // Ignore storage failures and fall back to native status only.
  }
}
