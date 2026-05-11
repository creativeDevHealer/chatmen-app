import 'react-native-url-polyfill/auto';
import 'expo-sqlite/localStorage/install';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';
import { createClient } from '@supabase/supabase-js';

import type { Database } from '@/types/supabase';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_KEY;

if (!supabaseUrl || !supabasePublishableKey) {
  throw new Error('Missing Supabase environment variables.');
}

// Storage adapter for Supabase auth. Backed by AsyncStorage — the well-tested RN
// default. On first read of any key, transparently migrates a value previously
// written to `expo-sqlite/localStorage` so existing users are not signed out
// when this code ships.
const supabaseAuthStorage = {
  async getItem(key: string): Promise<string | null> {
    const current = await AsyncStorage.getItem(key);
    if (current !== null) {
      return current;
    }

    try {
      const legacy = globalThis.localStorage?.getItem(key);
      if (legacy != null) {
        await AsyncStorage.setItem(key, legacy);
        try {
          globalThis.localStorage?.removeItem(key);
        } catch {
          // Best-effort cleanup; safe to leave behind.
        }
        return legacy;
      }
    } catch {
      // localStorage shim unavailable — nothing to migrate.
    }

    return null;
  },
  async setItem(key: string, value: string): Promise<void> {
    await AsyncStorage.setItem(key, value);
  },
  async removeItem(key: string): Promise<void> {
    await AsyncStorage.removeItem(key);
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      // Ignore — legacy entry may not exist.
    }
  },
};

export const supabase = createClient<Database>(supabaseUrl, supabasePublishableKey, {
  auth: {
    autoRefreshToken: true,
    detectSessionInUrl: false,
    persistSession: true,
    storage: supabaseAuthStorage,
  },
});

if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') {
      supabase.auth.startAutoRefresh();
      return;
    }

    supabase.auth.stopAutoRefresh();
  });
}
