package com.anonymous.chatmen

import android.content.Context

object ChatmenKeyboardPreferences {
  private const val PREFS_NAME = "chatmen_keyboard_preferences"
  private const val KEY_ACTIVE_PERSONA = "active_persona"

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
}
