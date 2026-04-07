package com.anonymous.chatmen

import android.content.Context

object ChatmenKeyboardPreferences {
  private const val PREFS_NAME = "chatmen_keyboard_preferences"
  private const val KEY_ACTIVE_PERSONA = "active_persona"
  private const val KEY_KEYBOARD_LANGUAGE = "keyboard_language"
  private const val LANGUAGE_ENGLISH = "en"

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
      }.apply()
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
      }.apply()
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
