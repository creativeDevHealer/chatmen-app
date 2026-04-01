package com.anonymous.chatmen

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.inputmethodservice.Keyboard
import android.inputmethodservice.KeyboardView
import android.util.AttributeSet
import androidx.core.content.ContextCompat
import kotlin.math.min

class ChatmenKeyboardView(
  context: Context,
  attrs: AttributeSet?
) : KeyboardView(context, attrs) {

  companion object {
    private const val KEYCODE_EMOJI = -1011
    private const val KEYCODE_ALPHA = -1012
    private const val KEYCODE_SYMBOLS_ALT = -1013
    private const val KEYCODE_SYMBOLS_PRIMARY = -1014
    private const val KEYCODE_SPACER = -1099
  }

  private val keyRect = RectF()
  private val shadowRect = RectF()
  private val cornerRadius = dp(6.2f)
  private val shadowPaint =
    Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = Color.argb(14, 0, 0, 0)
      style = Paint.Style.FILL
    }
  private val normalFill = paintForColor(R.color.chatmen_keyboard_key)
  private val normalPressedFill = paintForColor(R.color.chatmen_keyboard_key_pressed)
  private val specialFill = paintForColor(R.color.chatmen_keyboard_special_key)
  private val specialPressedFill = paintForColor(R.color.chatmen_keyboard_special_key_pressed)
  private val bottomFill = paintForColor(R.color.chatmen_keyboard_bottom_key)
  private val bottomPressedFill = paintForColor(R.color.chatmen_keyboard_bottom_key_pressed)
  private val spaceFill = paintForColor(R.color.chatmen_keyboard_space_key)
  private val spacePressedFill = paintForColor(R.color.chatmen_keyboard_space_key_pressed)
  private val letterPaint = textPaintForColor(R.color.chatmen_keyboard_text)
  private val iconPaint =
    Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = ContextCompat.getColor(context, R.color.chatmen_keyboard_text)
      style = Paint.Style.STROKE
      strokeCap = Paint.Cap.ROUND
      strokeJoin = Paint.Join.ROUND
    }
  private val iconPath = Path()
  private var shiftState = false

  init {
    setBackgroundColor(Color.TRANSPARENT)
    setPadding(0, 0, 0, 0)
    isPreviewEnabled = false
  }

  override fun onDraw(canvas: Canvas) {
    val currentKeyboard = keyboard ?: return

    for (key in currentKeyboard.keys) {
      if (key.codes.isEmpty()) {
        continue
      }

      val primaryCode = key.codes[0]
      if (primaryCode == KEYCODE_SPACER) {
        continue
      }
      val label = resolveLabel(key, primaryCode)
      val fillPaint = resolveFillPaint(primaryCode, key.pressed)
      val drawOffsetX = paddingLeft.toFloat()
      val drawOffsetY = paddingTop.toFloat()

      keyRect.set(
        drawOffsetX + key.x.toFloat() + dp(0.25f),
        drawOffsetY + key.y.toFloat() + dp(0.25f),
        drawOffsetX + key.x + key.width.toFloat() - dp(0.25f),
        drawOffsetY + key.y + key.height.toFloat() - dp(0.25f),
      )

      shadowRect.set(keyRect)
      shadowRect.offset(0f, dp(0.2f))

      canvas.drawRoundRect(shadowRect, cornerRadius, cornerRadius, shadowPaint)
      canvas.drawRoundRect(keyRect, cornerRadius, cornerRadius, fillPaint)

      val textPaint = resolveTextPaint(primaryCode)
      textPaint.textSize = resolveTextSize(label, primaryCode)

      val centerX = keyRect.centerX()
      val centerY = keyRect.centerY() - ((textPaint.ascent() + textPaint.descent()) / 2f)

      if (primaryCode == Keyboard.KEYCODE_DONE) {
        drawReturnIcon(canvas, keyRect)
      } else if (label.isNotEmpty()) {
        canvas.drawText(label, centerX, centerY, textPaint)
      }
    }
  }

  private fun resolveFillPaint(primaryCode: Int, pressed: Boolean): Paint {
    return when {
      primaryCode == 32 -> if (pressed) spacePressedFill else spaceFill
      isBottomRowKey(primaryCode) -> if (pressed) bottomPressedFill else bottomFill
      isFilledSpecialKey(primaryCode) -> if (pressed) specialPressedFill else specialFill
      else -> if (pressed) normalPressedFill else normalFill
    }
  }

  private fun resolveTextPaint(primaryCode: Int): Paint {
    return letterPaint
  }

  private fun resolveTextSize(label: String, primaryCode: Int): Float {
    return when {
      primaryCode == Keyboard.KEYCODE_SHIFT ||
        primaryCode == Keyboard.KEYCODE_DELETE -> sp(18f)
      primaryCode == Keyboard.KEYCODE_DONE -> if (label.length > 1) sp(11.5f) else sp(18f)
      primaryCode == Keyboard.KEYCODE_MODE_CHANGE ||
        primaryCode == KEYCODE_ALPHA ||
        primaryCode == KEYCODE_SYMBOLS_ALT ||
        primaryCode == KEYCODE_SYMBOLS_PRIMARY -> sp(14f)
      primaryCode == KEYCODE_EMOJI -> sp(16f)
      primaryCode == 32 -> sp(13f)
      label.length > 3 -> sp(11.5f)
      label.length > 1 -> sp(14f)
      else -> sp(16.5f)
    }
  }

  private fun isFilledSpecialKey(primaryCode: Int): Boolean {
    return primaryCode == Keyboard.KEYCODE_SHIFT || primaryCode == Keyboard.KEYCODE_DELETE
  }

  private fun isBottomRowKey(primaryCode: Int): Boolean {
    return primaryCode == Keyboard.KEYCODE_MODE_CHANGE ||
      primaryCode == KEYCODE_ALPHA ||
      primaryCode == KEYCODE_SYMBOLS_ALT ||
      primaryCode == KEYCODE_SYMBOLS_PRIMARY ||
      primaryCode == Keyboard.KEYCODE_DONE ||
      primaryCode == KEYCODE_EMOJI ||
      primaryCode == 44 ||
      primaryCode == 46
  }

  private fun resolveLabel(key: Keyboard.Key, primaryCode: Int): String {
    if (primaryCode == 32 || primaryCode == Keyboard.KEYCODE_DONE) {
      return ""
    }

    val baseLabel = key.label?.toString().orEmpty()

    return if (shiftState && primaryCode in 97..122) {
      baseLabel.uppercase()
    } else {
      baseLabel
    }
  }

  private fun drawReturnIcon(canvas: Canvas, rect: RectF) {
    val size = min(rect.width(), rect.height())
    val strokeWidth = size * 0.085f
    val topX = rect.centerX() + rect.width() * 0.16f
    val topY = rect.centerY() - rect.height() * 0.18f
    val midY = rect.centerY() + rect.height() * 0.12f
    val leftX = rect.centerX() - rect.width() * 0.18f
    val head = size * 0.16f

    iconPaint.strokeWidth = strokeWidth
    iconPath.reset()
    iconPath.moveTo(topX, topY)
    iconPath.lineTo(topX, midY)
    iconPath.lineTo(leftX, midY)
    iconPath.moveTo(leftX, midY)
    iconPath.lineTo(leftX + head, midY - head)
    iconPath.moveTo(leftX, midY)
    iconPath.lineTo(leftX + head, midY + head)
    canvas.drawPath(iconPath, iconPaint)
  }

  fun updateShiftState(nextShiftState: Boolean) {
    shiftState = nextShiftState
    invalidateAllKeys()
  }

  private fun paintForColor(colorRes: Int): Paint {
    return Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = ContextCompat.getColor(context, colorRes)
      style = Paint.Style.FILL
    }
  }

  private fun textPaintForColor(colorRes: Int): Paint {
    return Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = ContextCompat.getColor(context, colorRes)
      textAlign = Paint.Align.CENTER
      typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
    }
  }

  private fun dp(value: Float): Float {
    return value * resources.displayMetrics.density
  }

  private fun sp(value: Float): Float {
    return value * resources.displayMetrics.scaledDensity
  }
}
