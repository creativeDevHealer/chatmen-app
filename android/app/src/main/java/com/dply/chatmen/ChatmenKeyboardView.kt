package com.dply.chatmen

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
    private const val KEYCODE_LANGUAGE = -1015
    private const val KEYCODE_SPACER = -1099
  }

  private val keyRect = RectF()
  private val shadowRect = RectF()
  private val cornerRadius = dp(6.2f)
  private val shadowPaint =
    Paint(Paint.ANTI_ALIAS_FLAG).apply {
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
  private var rtlDirectionalIcons = false

  init {
    setBackgroundColor(Color.TRANSPARENT)
    setPadding(0, 0, 0, 0)
    isPreviewEnabled = false
    refreshThemeColors()
  }

  fun refreshThemeColors() {
    shadowPaint.color = ContextCompat.getColor(context, R.color.chatmen_keyboard_key_shadow)
    normalFill.color = ContextCompat.getColor(context, R.color.chatmen_keyboard_key)
    normalPressedFill.color = ContextCompat.getColor(context, R.color.chatmen_keyboard_key_pressed)
    specialFill.color = ContextCompat.getColor(context, R.color.chatmen_keyboard_special_key)
    specialPressedFill.color = ContextCompat.getColor(context, R.color.chatmen_keyboard_special_key_pressed)
    bottomFill.color = ContextCompat.getColor(context, R.color.chatmen_keyboard_bottom_key)
    bottomPressedFill.color = ContextCompat.getColor(context, R.color.chatmen_keyboard_bottom_key_pressed)
    spaceFill.color = ContextCompat.getColor(context, R.color.chatmen_keyboard_space_key)
    spacePressedFill.color = ContextCompat.getColor(context, R.color.chatmen_keyboard_space_key_pressed)
    letterPaint.color = ContextCompat.getColor(context, R.color.chatmen_keyboard_text)
    iconPaint.color = ContextCompat.getColor(context, R.color.chatmen_keyboard_text)
    invalidateAllKeys()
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

      when (primaryCode) {
        Keyboard.KEYCODE_SHIFT -> drawShiftIcon(canvas, keyRect)
        Keyboard.KEYCODE_DELETE -> drawBackspaceIcon(canvas, keyRect)
        Keyboard.KEYCODE_DONE -> drawReturnIcon(canvas, keyRect)
        KEYCODE_EMOJI -> drawEmojiIcon(canvas, keyRect)
        else -> {
          if (label.isNotEmpty()) {
            canvas.drawText(label, centerX, centerY, textPaint)
          }
        }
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
        primaryCode == Keyboard.KEYCODE_DELETE -> sp(22f)
      primaryCode == Keyboard.KEYCODE_DONE -> if (label.length > 1) sp(15f) else sp(22f)
      primaryCode == Keyboard.KEYCODE_MODE_CHANGE ||
        primaryCode == KEYCODE_LANGUAGE ||
        primaryCode == KEYCODE_ALPHA ||
        primaryCode == KEYCODE_SYMBOLS_ALT ||
        primaryCode == KEYCODE_SYMBOLS_PRIMARY -> sp(19f)
      primaryCode == KEYCODE_EMOJI -> sp(20f)
      primaryCode == 32 -> sp(17f)
      label.length > 3 -> sp(15f)
      label.length > 1 -> sp(18f)
      else -> sp(22.5f)
    }
  }

  private fun isFilledSpecialKey(primaryCode: Int): Boolean {
    return primaryCode == Keyboard.KEYCODE_SHIFT || primaryCode == Keyboard.KEYCODE_DELETE
  }

  private fun isBottomRowKey(primaryCode: Int): Boolean {
    return primaryCode == Keyboard.KEYCODE_MODE_CHANGE ||
      primaryCode == KEYCODE_LANGUAGE ||
      primaryCode == KEYCODE_ALPHA ||
      primaryCode == KEYCODE_SYMBOLS_ALT ||
      primaryCode == KEYCODE_SYMBOLS_PRIMARY ||
      primaryCode == Keyboard.KEYCODE_DONE ||
      primaryCode == KEYCODE_EMOJI ||
      primaryCode == 44 ||
      primaryCode == 46
  }

  private fun resolveLabel(key: Keyboard.Key, primaryCode: Int): String {
    if (
      primaryCode == 32 ||
      primaryCode == Keyboard.KEYCODE_DONE ||
      primaryCode == Keyboard.KEYCODE_SHIFT ||
      primaryCode == Keyboard.KEYCODE_DELETE ||
      primaryCode == KEYCODE_EMOJI
    ) {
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
    if (rtlDirectionalIcons) {
      canvas.save()
      canvas.scale(-1f, 1f, rect.centerX(), rect.centerY())
    }

    val size = min(rect.width(), rect.height())
    val strokeWidth = size * 0.095f
    val rightX = rect.centerX() + rect.width() * 0.19f
    val topY = rect.centerY() - rect.height() * 0.2f
    val midY = rect.centerY() + rect.height() * 0.13f
    val leftX = rect.centerX() - rect.width() * 0.17f
    val head = size * 0.17f

    iconPaint.strokeWidth = strokeWidth
    iconPath.reset()
    iconPath.moveTo(rightX, topY)
    iconPath.lineTo(rightX, midY)
    iconPath.lineTo(leftX + head * 0.55f, midY)
    iconPath.moveTo(leftX + head * 0.55f, midY)
    iconPath.lineTo(leftX + head * 1.4f, midY - head)
    iconPath.moveTo(leftX + head * 0.55f, midY)
    iconPath.lineTo(leftX + head * 1.4f, midY + head)
    canvas.drawPath(iconPath, iconPaint)

    if (rtlDirectionalIcons) {
      canvas.restore()
    }
  }

  private fun drawShiftIcon(canvas: Canvas, rect: RectF) {
    val size = min(rect.width(), rect.height())
    val strokeWidth = size * 0.085f
    val centerX = rect.centerX()
    val arrowTop = rect.centerY() - rect.height() * 0.22f
    val shoulderY = rect.centerY() - rect.height() * 0.01f
    val stemBottom = rect.centerY() + rect.height() * 0.2f
    val wing = size * 0.18f
    val stemHalf = size * 0.07f

    iconPaint.strokeWidth = strokeWidth
    iconPath.reset()
    iconPath.moveTo(centerX, arrowTop)
    iconPath.lineTo(centerX - wing, shoulderY)
    iconPath.lineTo(centerX - stemHalf, shoulderY)
    iconPath.lineTo(centerX - stemHalf, stemBottom)
    iconPath.lineTo(centerX + stemHalf, stemBottom)
    iconPath.lineTo(centerX + stemHalf, shoulderY)
    iconPath.lineTo(centerX + wing, shoulderY)
    iconPath.close()
    canvas.drawPath(iconPath, iconPaint)
  }

  private fun drawBackspaceIcon(canvas: Canvas, rect: RectF) {
    if (rtlDirectionalIcons) {
      canvas.save()
      canvas.scale(-1f, 1f, rect.centerX(), rect.centerY())
    }

    val size = min(rect.width(), rect.height())
    val strokeWidth = size * 0.08f
    val leftX = rect.centerX() - rect.width() * 0.19f
    val tipX = rect.centerX() - rect.width() * 0.32f
    val rightX = rect.centerX() + rect.width() * 0.22f
    val topY = rect.centerY() - rect.height() * 0.18f
    val bottomY = rect.centerY() + rect.height() * 0.18f
    val crossInset = size * 0.08f

    iconPaint.strokeWidth = strokeWidth
    iconPath.reset()
    iconPath.moveTo(leftX, topY)
    iconPath.lineTo(rightX, topY)
    iconPath.lineTo(rightX, bottomY)
    iconPath.lineTo(leftX, bottomY)
    iconPath.lineTo(tipX, rect.centerY())
    iconPath.close()
    canvas.drawPath(iconPath, iconPaint)

    iconPath.reset()
    iconPath.moveTo(leftX + crossInset, topY + crossInset)
    iconPath.lineTo(rightX - crossInset * 1.2f, bottomY - crossInset)
    iconPath.moveTo(leftX + crossInset, bottomY - crossInset)
    iconPath.lineTo(rightX - crossInset * 1.2f, topY + crossInset)
    canvas.drawPath(iconPath, iconPaint)

    if (rtlDirectionalIcons) {
      canvas.restore()
    }
  }

  private fun drawEmojiIcon(canvas: Canvas, rect: RectF) {
    val size = min(rect.width(), rect.height())
    val strokeWidth = size * 0.075f
    val radius = size * 0.26f
    val eyeRadius = size * 0.03f
    val eyeOffsetX = size * 0.11f
    val eyeOffsetY = size * 0.06f
    val smileRect =
      RectF(
        rect.centerX() - radius * 0.62f,
        rect.centerY() - radius * 0.12f,
        rect.centerX() + radius * 0.62f,
        rect.centerY() + radius * 0.56f,
      )

    iconPaint.strokeWidth = strokeWidth
    canvas.drawCircle(rect.centerX(), rect.centerY(), radius, iconPaint)

    val eyePaint =
      Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = iconPaint.color
        style = Paint.Style.FILL
      }

    canvas.drawCircle(rect.centerX() - eyeOffsetX, rect.centerY() - eyeOffsetY, eyeRadius, eyePaint)
    canvas.drawCircle(rect.centerX() + eyeOffsetX, rect.centerY() - eyeOffsetY, eyeRadius, eyePaint)
    canvas.drawArc(smileRect, 20f, 140f, false, iconPaint)
  }

  fun updateShiftState(nextShiftState: Boolean) {
    shiftState = nextShiftState
    invalidateAllKeys()
  }

  fun updateDirectionalLanguage(useRtlIcons: Boolean) {
    rtlDirectionalIcons = useRtlIcons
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
