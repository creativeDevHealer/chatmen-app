package com.dply.chatmen

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.view.inputmethod.InputMethodManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.UiThreadUtil

class ChatmenKeyboardModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  override fun getName(): String = "ChatmenKeyboardModule"

  @ReactMethod
  fun getStatus(promise: Promise) {
    try {
      val imm = reactContext.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager
      val componentName = ComponentName(reactContext, ChatmenKeyboardService::class.java)
      val shortId = componentName.flattenToShortString()
      val fullId = componentName.flattenToString()
      val defaultIme =
        Settings.Secure.getString(
          reactContext.contentResolver,
          Settings.Secure.DEFAULT_INPUT_METHOD,
        )

      val enabled = imm.enabledInputMethodList.any { info ->
        info.packageName == reactContext.packageName &&
          info.serviceName == ChatmenKeyboardService::class.java.name
      }

      val result = Arguments.createMap().apply {
        putBoolean("enabled", enabled)
        putBoolean("active", defaultIme == shortId || defaultIme == fullId)
        putString("id", shortId)
      }

      promise.resolve(result)
    } catch (error: Exception) {
      promise.reject("E_CHATMEN_KEYBOARD_STATUS", error)
    }
  }

  @ReactMethod
  fun openInputMethodSettings(promise: Promise) {
    try {
      val intent =
        Intent(Settings.ACTION_INPUT_METHOD_SETTINGS).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }

      reactContext.startActivity(intent)
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject("E_CHATMEN_KEYBOARD_SETTINGS", error)
    }
  }

  @ReactMethod
  fun showInputMethodPicker(promise: Promise) {
    val imm = reactContext.getSystemService(Context.INPUT_METHOD_SERVICE) as InputMethodManager

    UiThreadUtil.runOnUiThread {
      try {
        imm.showInputMethodPicker()
        promise.resolve(null)
      } catch (error: Exception) {
        promise.reject("E_CHATMEN_KEYBOARD_PICKER", error)
      }
    }
  }

  @ReactMethod
  fun setActivePersona(
    label: String?,
    promise: Promise,
  ) {
    try {
      ChatmenKeyboardPreferences.setActivePersona(reactContext, label)
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject("E_CHATMEN_KEYBOARD_SET_PERSONA", error)
    }
  }

  @ReactMethod
  fun setRuntimeConfig(
    apiKey: String?,
    model: String?,
    promise: Promise,
  ) {
    try {
      ChatmenKeyboardPreferences.setGeminiRuntimeConfig(reactContext, apiKey, model)
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject("E_CHATMEN_KEYBOARD_SET_RUNTIME", error)
    }
  }

  @ReactMethod
  fun setChatmenAccess(
    enabled: Boolean,
    promise: Promise,
  ) {
    try {
      ChatmenKeyboardPreferences.setChatmenAccessEnabled(reactContext, enabled)
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject("E_CHATMEN_KEYBOARD_SET_ACCESS", error)
    }
  }

  @ReactMethod
  fun setProxyConfig(
    supabaseUrl: String?,
    accessToken: String?,
    expiresAtMs: Double,
    refreshToken: String?,
    supabaseAnonKey: String?,
    promise: Promise,
  ) {
    try {
      ChatmenKeyboardPreferences.setProxyConfig(
        reactContext,
        supabaseUrl,
        accessToken,
        expiresAtMs.toLong(),
        refreshToken,
        supabaseAnonKey,
      )
      promise.resolve(null)
    } catch (error: Exception) {
      promise.reject("E_CHATMEN_KEYBOARD_SET_PROXY", error)
    }
  }

  @ReactMethod
  fun getProxyConfig(promise: Promise) {
    try {
      val config = ChatmenKeyboardPreferences.getProxyConfig(reactContext)
      if (config == null) {
        promise.resolve(null)
        return
      }
      val result = Arguments.createMap().apply {
        putString("supabaseUrl", config.supabaseUrl)
        putString("accessToken", config.accessToken)
        putString("refreshToken", config.refreshToken)
        putDouble("expiresAtMs", config.expiresAtMs.toDouble())
      }
      promise.resolve(result)
    } catch (error: Exception) {
      promise.reject("E_CHATMEN_KEYBOARD_GET_PROXY", error)
    }
  }
}
