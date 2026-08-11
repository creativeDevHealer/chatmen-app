package com.dply.chatmen

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.util.Log
import java.io.File
import java.io.FileOutputStream

/**
 * Invisible, one-shot Activity that shows the system photo picker on the
 * keyboard's behalf.
 *
 * An InputMethodService has no Activity, and the picker has to be launched for
 * result from one — hence the trampoline. Nothing is ever drawn here.
 *
 * Note this requires no permissions at all: the picker hands back a single URI
 * the user explicitly chose, which is exactly the model Google's Photo and
 * Video Permissions policy asks for.
 */
class PhotoPickerTrampolineActivity : Activity() {

  companion object {
    private const val TAG = "ChatmenPhotoPicker"
    private const val REQUEST_PICK = 5120

    /**
     * Launchable from the IME, which is a Service — hence NEW_TASK.
     *
     * NO_ANIMATION keeps the transparent activity from flashing over the host
     * app. CLEAR_TOP is deliberately absent: combined with NEW_TASK it targets
     * an existing task, which is what pulled the Chatmen app to the front
     * instead of leaving the user where they were.
     */
    fun start(context: Context) {
      val intent = Intent(context, PhotoPickerTrampolineActivity::class.java).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        addFlags(Intent.FLAG_ACTIVITY_NO_ANIMATION)
        addFlags(Intent.FLAG_ACTIVITY_NO_USER_ACTION)
      }
      context.startActivity(intent)
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    overridePendingTransition(0, 0)

    if (savedInstanceState != null) {
      finish()
      return
    }

    val intent =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        // The real photo picker. Single selection is the default.
        Intent(MediaStore.ACTION_PICK_IMAGES).apply { type = "image/*" }
      } else {
        // Pre-13 fallback. Still permissionless — the user picks one document
        // and we only ever receive that.
        Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
          addCategory(Intent.CATEGORY_OPENABLE)
          type = "image/*"
        }
      }

    try {
      @Suppress("DEPRECATION")
      startActivityForResult(intent, REQUEST_PICK)
    } catch (error: ActivityNotFoundException) {
      Log.w(TAG, "no picker available: ${error.message}")
      finish()
    }
  }

  @Deprecated("Activity result APIs; this is a plain Activity by design.")
  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    @Suppress("DEPRECATION")
    super.onActivityResult(requestCode, resultCode, data)

    if (requestCode != REQUEST_PICK || resultCode != RESULT_OK) {
      finishQuietly()
      return
    }

    val uri = data?.data
    if (uri == null) {
      finishQuietly()
      return
    }

    // Copy the bytes now. The picker's read grant is scoped to this Activity and
    // is revoked once it finishes, so handing the bare URI to the keyboard would
    // give it something it can no longer open.
    val target = File(cacheDir, "chatmen-picked.png")
    val copied =
      try {
        contentResolver.openInputStream(uri)?.use { input ->
          FileOutputStream(target).use { output -> input.copyTo(output) }
        } != null
      } catch (error: Throwable) {
        Log.w(TAG, "could not read picked image: ${error.message}")
        false
      }

    if (copied) {
      PickedScreenshot.publish(target)
    }

    finishQuietly()
  }

  private fun finishQuietly() {
    finishAndRemoveTask()
    overridePendingTransition(0, 0)
  }
}
