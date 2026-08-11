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
  private const val KEY_PROXY_REFRESH_TOKEN = "proxy_refresh_token"
  private const val KEY_PROXY_SUPABASE_ANON_KEY = "proxy_supabase_anon_key"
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

  /**
   * TEMPORARY QA BYPASS — remove before shipping.
   *
   * Set true to unlock the keyboard without signing in, so the typing surface,
   * the picker flow and the assistant can be exercised on a device that has no
   * session. Two things happen while it is on:
   *
   *  1. [isChatmenAccessEnabled] always reports true.
   *  2. [setProxyConfig] refuses to erase stored tokens when handed empty ones,
   *     so a token written by hand survives the host app syncing a signed-out
   *     session over the top of it.
   *
   * Guarded by BuildConfig.DEBUG as well, so it cannot reach a release build
   * even if this constant is left set by accident.
   */
  private const val DEV_BYPASS_ACCESS_GATE = false

  private val devBypassActive: Boolean
    get() = BuildConfig.DEBUG && DEV_BYPASS_ACCESS_GATE

  fun isChatmenAccessEnabled(context: Context): Boolean {
    if (devBypassActive) {
      return true
    }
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
    refreshToken: String?,
    supabaseAnonKey: String?,
  ) {
    // QA bypass: a signed-out host app syncs null tokens over the top of
    // whatever is stored, which would wipe a hand-written test session.
    if (devBypassActive && accessToken?.trim().isNullOrEmpty() && refreshToken?.trim().isNullOrEmpty()) {
      return
    }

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

        val trimmedRefresh = refreshToken?.trim().orEmpty()
        if (trimmedRefresh.isEmpty()) {
          remove(KEY_PROXY_REFRESH_TOKEN)
        } else {
          putString(KEY_PROXY_REFRESH_TOKEN, trimmedRefresh)
        }

        // The Supabase publishable (anon) key is required as the `apikey` header
        // when the keyboard refreshes the access token. Keep it across sign-outs
        // (it's not secret — bundled in host env), so don't clear when null.
        val trimmedAnon = supabaseAnonKey?.trim().orEmpty()
        if (trimmedAnon.isNotEmpty()) {
          putString(KEY_PROXY_SUPABASE_ANON_KEY, trimmedAnon)
        }
      }
      .commit()
  }

  data class ProxyConfig(
    val supabaseUrl: String,
    val accessToken: String,
    val expiresAtMs: Long,
    val refreshToken: String,
    val supabaseAnonKey: String,
  ) {
    val isAccessTokenUsable: Boolean
      get() {
        if (accessToken.isEmpty()) return false
        if (expiresAtMs <= 0L) return true
        return expiresAtMs > System.currentTimeMillis() + 60_000L
      }

    val canRefresh: Boolean
      get() = refreshToken.isNotEmpty() && supabaseAnonKey.isNotEmpty()
  }

  /**
   * Returns the cached proxy config without rejecting expired tokens; callers
   * (see ChatmenKeyboardGeminiClient) are expected to invoke refresh when
   * `isAccessTokenUsable` is false but `canRefresh` is true. The keyboard cannot
   * wake the host, so it must mint its own access token from the refresh token.
   */
  fun getProxyConfig(context: Context): ProxyConfig? {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val url = prefs.getString(KEY_PROXY_SUPABASE_URL, null)?.trim().orEmpty()
    val token = prefs.getString(KEY_PROXY_ACCESS_TOKEN, null)?.trim().orEmpty()
    val expiresAt = prefs.getLong(KEY_PROXY_TOKEN_EXPIRES_AT, 0L)
    val refresh = prefs.getString(KEY_PROXY_REFRESH_TOKEN, null)?.trim().orEmpty()
    val anon = prefs.getString(KEY_PROXY_SUPABASE_ANON_KEY, null)?.trim().orEmpty()

    if (url.isEmpty()) return null
    if (token.isEmpty() && refresh.isEmpty()) return null

    return ProxyConfig(url, token, expiresAt, refresh, anon)
  }

  fun persistRefreshedTokens(
    context: Context,
    accessToken: String,
    expiresAtMs: Long,
    refreshToken: String?,
  ) {
    context
      .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      .edit()
      .apply {
        putString(KEY_PROXY_ACCESS_TOKEN, accessToken)
        putLong(KEY_PROXY_TOKEN_EXPIRES_AT, expiresAtMs)
        val trimmedRefresh = refreshToken?.trim().orEmpty()
        if (trimmedRefresh.isNotEmpty()) {
          putString(KEY_PROXY_REFRESH_TOKEN, trimmedRefresh)
        }
      }
      .commit()
  }
}
