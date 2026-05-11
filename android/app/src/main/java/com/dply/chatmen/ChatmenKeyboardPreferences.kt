package com.dply.chatmen

import android.content.Context

object ChatmenKeyboardPreferences {
  private const val PREFS_NAME = "chatmen_keyboard_preferences"
  private const val KEY_ACTIVE_PERSONA = "active_persona"
  private const val KEY_KEYBOARD_LANGUAGE = "keyboard_language"
  private const val KEY_GEMINI_API_KEY = "gemini_api_key"
  private const val KEY_GEMINI_MODEL = "gemini_model"
  private const val KEY_CHATMEN_ACCESS_ENABLED = "chatmen_access_enabled"
  private const val KEY_PROXY_SUPABASE_URL = "proxy_supabase_url"
  private const val KEY_PROXY_ACCESS_TOKEN = "proxy_access_token"
  private const val KEY_PROXY_TOKEN_EXPIRES_AT = "proxy_token_expires_at"
  // QA 3.2: persisted so that an IME process restart between host apps
  // (Telegram → WhatsApp) doesn't lose the input-session signature that the
  // cached screenshot was tied to.
  private const val KEY_SCREENSHOT_CAPTURED_FINGERPRINT = "screenshot_captured_fingerprint"
  private const val LANGUAGE_ENGLISH = "en"

  fun setScreenshotCapturedFingerprint(context: Context, fingerprint: String?) {
    context
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .apply {
        if (fingerprint.isNullOrEmpty()) {
          remove(KEY_SCREENSHOT_CAPTURED_FINGERPRINT)
        } else {
          putString(KEY_SCREENSHOT_CAPTURED_FINGERPRINT, fingerprint)
        }
      }
      .apply()
  }

  fun getScreenshotCapturedFingerprint(context: Context): String? {
    return context
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(KEY_SCREENSHOT_CAPTURED_FINGERPRINT, null)
      ?.takeIf { it.isNotEmpty() }
  }

  fun setGeminiRuntimeConfig(
    context: Context,
    apiKey: String?,
    model: String?,
  ) {
    context
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .apply {
        val trimmedKey = apiKey?.trim().orEmpty()
        if (trimmedKey.isEmpty()) {
          remove(KEY_GEMINI_API_KEY)
        } else {
          putString(KEY_GEMINI_API_KEY, trimmedKey)
        }

        val trimmedModel = model?.trim().orEmpty()
        if (trimmedModel.isEmpty()) {
          remove(KEY_GEMINI_MODEL)
        } else {
          putString(KEY_GEMINI_MODEL, trimmedModel)
        }
      }
      .commit()
  }

  fun getGeminiApiKey(context: Context): String {
    return context
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .getString(KEY_GEMINI_API_KEY, null)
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

  fun setProxyConfig(
    context: Context,
    supabaseUrl: String?,
    accessToken: String?,
    expiresAtMs: Long,
  ) {
    context
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .apply {
        val trimmedUrl = supabaseUrl?.trim().orEmpty()
        if (trimmedUrl.isEmpty()) {
          remove(KEY_PROXY_SUPABASE_URL)
        } else {
          putString(KEY_PROXY_SUPABASE_URL, trimmedUrl)
        }

        val trimmedToken = accessToken?.trim().orEmpty()
        if (trimmedToken.isEmpty()) {
          remove(KEY_PROXY_ACCESS_TOKEN)
          remove(KEY_PROXY_TOKEN_EXPIRES_AT)
        } else {
          putString(KEY_PROXY_ACCESS_TOKEN, trimmedToken)
          putLong(KEY_PROXY_TOKEN_EXPIRES_AT, expiresAtMs)
        }
      }
      .commit()
  }

  data class ProxyConfig(
    val supabaseUrl: String,
    val accessToken: String,
    val expiresAtMs: Long,
  )

  fun getProxyConfig(context: Context): ProxyConfig? {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val url = prefs.getString(KEY_PROXY_SUPABASE_URL, null)?.trim().orEmpty()
    val token = prefs.getString(KEY_PROXY_ACCESS_TOKEN, null)?.trim().orEmpty()
    val expiresAt = prefs.getLong(KEY_PROXY_TOKEN_EXPIRES_AT, 0L)

    if (url.isEmpty() || token.isEmpty()) return null

    // Treat tokens already expired (or expiring within 60s) as missing so the
    // user sees the intentional "open Chatmen to reconnect" UI instead of a
    // mid-request 401 from the proxy. The host app refreshes on launch and
    // pushes a new token via setProxyConfig.
    if (expiresAt > 0L && expiresAt <= System.currentTimeMillis() + 60_000L) {
      return null
    }

    return ProxyConfig(url, token, expiresAt)
  }
}
