import { User } from '@supabase/supabase-js';

import type { Database } from '@/types/supabase';
import { supabase } from '@/utils/supabase';

export type UserProfile = Database['public']['Tables']['profiles']['Row'];

type ProfileRow = Database['public']['Tables']['profiles']['Row'];

export async function getProfile(userId: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, email, name, active_persona, created_at, updated_at')
    .eq('id', userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data;
}

export async function ensureProfileForUser(user: User) {
  const existingProfile = await getProfile(user.id);

  if (existingProfile) {
    return existingProfile;
  }

  const payload = {
    email: user.email ?? '',
    id: user.id,
    name: getPreferredName(user),
  };

  const { data, error } = await supabase
    .from('profiles')
    .upsert(payload, { onConflict: 'id' })
    .select('id, email, name, active_persona, created_at, updated_at')
    .single();

  if (error) {
    throw error;
  }

  return data;
}

export async function updateProfileActivePersona(userId: string, activePersona: string | null) {
  const { data, error } = await supabase
    .from('profiles')
    .update({ active_persona: activePersona })
    .eq('id', userId)
    .select('id, email, name, active_persona, created_at, updated_at')
    .single();

  if (error) {
    throw error;
  }

  return data;
}

export function getProfileDisplayName(user: User, profile: ProfileRow | null) {
  return profile?.name || getPreferredName(user);
}

function getPreferredName(user: User) {
  const metadataName =
    typeof user.user_metadata?.name === 'string' ? user.user_metadata.name.trim() : '';

  if (metadataName) {
    return metadataName;
  }

  if (user.email) {
    return user.email.split('@')[0];
  }

  return 'Guest';
}
