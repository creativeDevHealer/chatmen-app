package com.dply.chatmen

import android.util.Log
import java.io.File

/**
 * Hand-off point between [PhotoPickerTrampolineActivity] and the keyboard.
 *
 * Both live in the same process, so a plain object is enough — no IPC.
 *
 * The picker result cannot be delivered straight to the IME: opening the picker
 * tears down the input view, and the keyboard is rebuilt by the time a choice
 * is made. So the Activity parks the file here and the keyboard collects it
 * either from [onPicked] or, if it was mid-rebuild, from [consume] when the
 * input view next starts.
 */
object PickedScreenshot {

  private const val TAG = "ChatmenPickedShot"

  @Volatile
  private var pending: File? = null

  @Volatile
  var onPicked: (() -> Unit)? = null

  fun publish(file: File) {
    pending = file
    val callback = onPicked
    if (callback == null) {
      return
    }
    try {
      callback()
    } catch (error: Throwable) {
      Log.w(TAG, "picked listener threw: ${error.message}")
    }
  }

  /** Returns the pending file exactly once. */
  fun consume(): File? {
    val file = pending
    pending = null
    return file
  }

  fun clear() {
    pending = null
  }
}
