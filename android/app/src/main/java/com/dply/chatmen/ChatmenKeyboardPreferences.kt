package com.dply.chatmen

import android.content.Context

object ChatmenKeyboardPreferences {
  private const val PREFS_NAME = "chatmen_keyboard_preferences"
  private const val KEY_ACTIVE_PERSONA = "active_persona"
  private const val KEY_KEYBOARD_LANGUAGE = "keyboard_language"
  private const val KEY_SUPABASE_URL = "supabase_url"
  private const val KEY_SUPABASE_ANON_KEY = "supabase_anon_key"
  private const val KEY_SUPABASE_ACCESS_TOKEN = "supabase_access_token"
  private const val KEY_GEMINI_MODEL = "gemini_model"
  private const val KEY_CHATMEN_ACCESS_ENABLED = "chatmen_access_enabled"
  private const val LANGUAGE_ENGLISH = "en"

  fun setRuntimeConfig(
    context: Context,
    supabaseUrl: String?,
    supabaseAnonKey: String?,
    accessToken: String?,
    model: String?,
  ) {
    context
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .apply {
        putOrRemove(KEY_SUPABASE_URL, supabaseUrl)
        putOrRemove(KEY_SUPABASE_ANON_KEY, supabaseAnonKey)
        putOrRemove(KEY_SUPABASE_ACCESS_TOKEN, accessToken)
        putOrRemove(KEY_GEMINI_MODEL, model)
      }
      .commit()
  }

  private fun android.content.SharedPreferences.Editor.putOrRemove(
    key: String,
    value: String?,
  ) {
    val trimmed = value?.trim().orEmpty()
    if (trimmed.isEmpty()) {
      remove(key)
    } else {
      putString(key, trimmed)
    }
  }

  fun getSupabaseUrl(context: Context): String {
    return context
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(KEY_SUPABASE_URL, null)
      ?.trim()
      .orEmpty()
  }

  fun getSupabaseAnonKey(context: Context): String {
    return context
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(KEY_SUPABASE_ANON_KEY, null)
      ?.trim()
      .orEmpty()
  }

  fun getSupabaseAccessToken(context: Context): String {
    return context
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(KEY_SUPABASE_ACCESS_TOKEN, null)
      ?.trim()
      .orEmpty()
  }

  fun getGeminiModel(context: Context): String {
    return context
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(KEY_GEMINI_MODEL, null)
      ?.trim()
      .orEmpty()
  }

  fun isRuntimeConfigured(context: Context): Boolean {
    return getSupabaseUrl(context).isNotEmpty() &&
      getSupabaseAnonKey(context).isNotEmpty() &&
      getSupabaseAccessToken(context).isNotEmpty()
  }

  fun setChatmenAccessEnabled(
    context: Context,
    enabled: Boolean,
  ) {
    context
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .putBoolean(KEY_CHATMEN_ACCESS_ENABLED, enabled)
      .commit()
  }

  fun isChatmenAccessEnabled(context: Context): Boolean {
    return context
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getBoolean(KEY_CHATMEN_ACCESS_ENABLED, false)
  }

  fun setActivePersona(
    context: Context,
    label: String?,
  ) {
    context
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .apply {
        if (label.isNullOrBlank()) {
          remove(KEY_ACTIVE_PERSONA)
        } else {
          putString(KEY_ACTIVE_PERSONA, label.trim())
        }
      }
      .apply()
  }

  fun getActivePersona(context: Context): String? {
    return context
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(KEY_ACTIVE_PERSONA, null)
      ?.trim()
      ?.takeIf { it.isNotEmpty() }
  }

  fun setKeyboardLanguage(
    context: Context,
    code: String?,
  ) {
    context
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .apply {
        val normalized = code?.trim()?.lowercase()
        if (normalized.isNullOrEmpty()) {
          remove(KEY_KEYBOARD_LANGUAGE)
        } else {
          putString(KEY_KEYBOARD_LANGUAGE, normalized)
        }
      }
      .apply()
  }

  fun getKeyboardLanguage(context: Context): String {
    return context
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(KEY_KEYBOARD_LANGUAGE, LANGUAGE_ENGLISH)
      ?.trim()
      ?.lowercase()
      ?.takeIf { it.isNotEmpty() }
      ?: LANGUAGE_ENGLISH
  }
}
