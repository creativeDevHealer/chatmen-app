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
  setRuntimeConfig?: (apiKey: string | null, model: string | null) => Promise<void>;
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

export async function getChatmenKeyboardStatus(): Promise<ChatmenKeyboardStatus> {
  if ((Platform.OS !== 'android' && Platform.OS !== 'ios') || !nativeModule) {
    return fallbackStatus;
  }

  const status = await nativeModule.getStatus();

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
