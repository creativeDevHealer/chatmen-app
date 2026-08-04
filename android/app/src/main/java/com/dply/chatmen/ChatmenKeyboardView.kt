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
      // Matched to the stem weight of the label typeface at ICON_TEXT_SIZE, so
      // an icon key and a letter key carry the same visual weight. Previously
      // each icon derived its stroke from its own key size, which made the wide
      // shift / backspace keys ~2x heavier than the letters beside them.
      strokeWidth = dp(2f)
    }
  private val iconFillPaint =
    Paint(Paint.ANTI_ALIAS_FLAG).apply {
      color = ContextCompat.getColor(context, R.color.chatmen_keyboard_text)
      style = Paint.Style.FILL
    }
  private val iconPath = Path()
  private val iconRect = RectF()
  private val smileRect = RectF()
  private val iconBoxSize = dp(23f)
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
    iconFillPaint.color = ContextCompat.getColor(context, R.color.chatmen_keyboard_text)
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
        Keyboard.KEYCODE_SHIFT -> drawShiftIcon(canvas, iconBoxFor(keyRect))
        Keyboard.KEYCODE_DELETE -> drawBackspaceIcon(canvas, iconBoxFor(keyRect))
        Keyboard.KEYCODE_DONE -> drawReturnIcon(canvas, iconBoxFor(keyRect))
        KEYCODE_EMOJI -> drawEmojiIcon(canvas, iconBoxFor(keyRect))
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

  /**
   * Two sizes only — every single-character cap (letters, digits, punctuation,
   * Hebrew letters) at one size, every word cap ("123", "EN", "ABC", "#+=") at
   * another. The old per-keycode table gave neighbouring keys five different
   * sizes, which is what made the rows read as uneven next to a system keyboard.
   *
   * Sized in dp rather than sp on purpose: a keyboard is a fixed control
   * surface, so the system font-scale setting must not resize the caps. At
   * scale 1.3 the sp sizes pushed "123" and "#+=" past their key edges.
   */
  private fun resolveTextSize(label: String, primaryCode: Int): Float {
    val isSingleGlyph = label.codePointCount(0, label.length) <= 1
    return if (isSingleGlyph) dp(22.5f) else dp(15f)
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

  /**
   * A fixed-size square centred in the key. Every icon is laid out inside this
   * box rather than against the key's own bounds, so the backspace on a 14.1%
   * key and the emoji glyph on a 10.2% key come out the same size. The
   * min(...) guard only matters on very short keyboards, where the box shrinks
   * with the row instead of overflowing it.
   */
  private fun iconBoxFor(rect: RectF): RectF {
    val side = min(iconBoxSize, min(rect.width(), rect.height()) * 0.62f)
    val half = side / 2f
    iconRect.set(
      rect.centerX() - half,
      rect.centerY() - half,
      rect.centerX() + half,
      rect.centerY() + half,
    )
    return iconRect
  }

  private fun drawReturnIcon(canvas: Canvas, box: RectF) {
    if (rtlDirectionalIcons) {
      canvas.save()
      canvas.scale(-1f, 1f, box.centerX(), box.centerY())
    }

    val size = box.width()
    val rightX = box.centerX() + size * 0.34f
    val topY = box.centerY() - size * 0.30f
    val midY = box.centerY() + size * 0.22f
    val leftX = box.centerX() - size * 0.34f
    val head = size * 0.19f

    iconPath.reset()
    iconPath.moveTo(rightX, topY)
    iconPath.lineTo(rightX, midY)
    iconPath.lineTo(leftX, midY)
    iconPath.moveTo(leftX + head, midY - head)
    iconPath.lineTo(leftX, midY)
    iconPath.lineTo(leftX + head, midY + head)
    canvas.drawPath(iconPath, iconPaint)

    if (rtlDirectionalIcons) {
      canvas.restore()
    }
  }

  private fun drawShiftIcon(canvas: Canvas, box: RectF) {
    val size = box.width()
    val centerX = box.centerX()
    val arrowTop = box.centerY() - size * 0.36f
    val shoulderY = box.centerY() + size * 0.02f
    val stemBottom = box.centerY() + size * 0.34f
    val wing = size * 0.34f
    val stemHalf = size * 0.14f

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

  private fun drawBackspaceIcon(canvas: Canvas, box: RectF) {
    if (rtlDirectionalIcons) {
      canvas.save()
      canvas.scale(-1f, 1f, box.centerX(), box.centerY())
    }

    val size = box.width()
    val tipX = box.left
    val bodyLeftX = box.left + size * 0.30f
    val rightX = box.right
    val topY = box.centerY() - size * 0.31f
    val bottomY = box.centerY() + size * 0.31f

    iconPath.reset()
    iconPath.moveTo(bodyLeftX, topY)
    iconPath.lineTo(rightX, topY)
    iconPath.lineTo(rightX, bottomY)
    iconPath.lineTo(bodyLeftX, bottomY)
    iconPath.lineTo(tipX, box.centerY())
    iconPath.close()
    canvas.drawPath(iconPath, iconPaint)

    val crossLeft = bodyLeftX + size * 0.15f
    val crossRight = rightX - size * 0.13f
    val crossTop = topY + size * 0.13f
    val crossBottom = bottomY - size * 0.13f

    iconPath.reset()
    iconPath.moveTo(crossLeft, crossTop)
    iconPath.lineTo(crossRight, crossBottom)
    iconPath.moveTo(crossLeft, crossBottom)
    iconPath.lineTo(crossRight, crossTop)
    canvas.drawPath(iconPath, iconPaint)

    if (rtlDirectionalIcons) {
      canvas.restore()
    }
  }

  private fun drawEmojiIcon(canvas: Canvas, box: RectF) {
    val size = box.width()
    val radius = size * 0.42f
    val eyeRadius = size * 0.05f
    val eyeOffsetX = size * 0.17f
    val eyeOffsetY = size * 0.10f

    smileRect.set(
      box.centerX() - radius * 0.62f,
      box.centerY() - radius * 0.12f,
      box.centerX() + radius * 0.62f,
      box.centerY() + radius * 0.56f,
    )

    canvas.drawCircle(box.centerX(), box.centerY(), radius, iconPaint)
    canvas.drawCircle(box.centerX() - eyeOffsetX, box.centerY() - eyeOffsetY, eyeRadius, iconFillPaint)
    canvas.drawCircle(box.centerX() + eyeOffsetX, box.centerY() - eyeOffsetY, eyeRadius, iconFillPaint)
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
      isSubpixelText = true
      hinting = Paint.HINTING_ON
    }
  }

  private fun dp(value: Float): Float {
    return value * resources.displayMetrics.density
  }
}
