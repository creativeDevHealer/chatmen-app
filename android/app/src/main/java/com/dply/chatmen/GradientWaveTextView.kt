package com.dply.chatmen

import android.animation.ValueAnimator
import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Matrix
import android.graphics.Shader
import android.text.TextUtils
import android.util.AttributeSet
import android.view.animation.LinearInterpolator
import androidx.appcompat.widget.AppCompatTextView
import androidx.core.content.ContextCompat
import kotlin.math.PI
import kotlin.math.sin

class GradientWaveTextView @JvmOverloads constructor(
  context: Context,
  attrs: AttributeSet? = null,
) : AppCompatTextView(context, attrs) {

  private val shaderMatrix = Matrix()
  private var shader: LinearGradient? = null
  private var animator: ValueAnimator? = null

  private val gradientStops =
    floatArrayOf(
      0f,
      0.36f,
      0.435f,
      0.475f,
      0.5f,
      0.525f,
      0.565f,
      0.64f,
      1f,
    )

  init {
    ellipsize = TextUtils.TruncateAt.END
    maxLines = 1
    isSingleLine = true
    includeFontPadding = false
    syncGradientFromTheme()
  }

  private fun isNight(): Boolean =
    (context.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
      Configuration.UI_MODE_NIGHT_YES

  private fun waveGradientColors(): IntArray {
    return if (isNight()) {
      intArrayOf(
        Color.parseColor("#FFFFFF"),
        Color.parseColor("#FFFFFF"),
        Color.parseColor("#FFFFFF"),
        Color.parseColor("#FFE8E5"),
        Color.parseColor("#FF8A80"),
        Color.parseColor("#FFE8E5"),
        Color.parseColor("#FFFFFF"),
        Color.parseColor("#FFFFFF"),
        Color.parseColor("#FFFFFF"),
      )
    } else {
      intArrayOf(
        Color.parseColor("#3A3A3C"),
        Color.parseColor("#3A3A3C"),
        Color.parseColor("#3A3A3C"),
        Color.parseColor("#5C5C5E"),
        Color.parseColor("#F25B57"),
        Color.parseColor("#5C5C5E"),
        Color.parseColor("#3A3A3C"),
        Color.parseColor("#3A3A3C"),
        Color.parseColor("#3A3A3C"),
      )
    }
  }

  fun syncGradientFromTheme() {
    setTextColor(ContextCompat.getColor(context, R.color.chatmen_keyboard_text))
    stopWaveAnimation()
    shader = null
    if (width > 0) {
      rebuildShader()
    }
    if (visibility == VISIBLE) {
      startWaveAnimation()
    }
  }

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (visibility == VISIBLE) {
      startWaveAnimation()
    }
  }

  override fun onDetachedFromWindow() {
    stopWaveAnimation()
    super.onDetachedFromWindow()
  }

  override fun onSizeChanged(
    w: Int,
    h: Int,
    oldw: Int,
    oldh: Int,
  ) {
    super.onSizeChanged(w, h, oldw, oldh)
    rebuildShader()

    if (visibility == VISIBLE) {
      startWaveAnimation()
    }
  }

  override fun setVisibility(visibility: Int) {
    val previousVisibility = getVisibility()
    super.setVisibility(visibility)

    if (previousVisibility == visibility) {
      return
    }

    if (visibility == VISIBLE) {
      startWaveAnimation()
    } else {
      stopWaveAnimation()
    }
  }

  fun startWaveAnimation() {
    if (width <= 0) {
      post {
        if (visibility == VISIBLE) {
          startWaveAnimation()
        }
      }
      return
    }

    if (shader == null) {
      rebuildShader()
    }

    if (animator != null) {
      return
    }

    animator =
      ValueAnimator
        .ofFloat(0f, 1f)
        .apply {
          duration = 2850L
          interpolator = LinearInterpolator()
          repeatCount = ValueAnimator.INFINITE
          addUpdateListener { animation ->
            val progress = animation.animatedValue as Float
            val translateX = (-width * 0.9f) + (width * 2f * progress)
            val translateY = sin(progress * (PI * 2)).toFloat() * dp(0.7f)
            shaderMatrix.setTranslate(translateX, translateY)
            shader?.setLocalMatrix(shaderMatrix)
            invalidate()
          }
          start()
        }
  }

  fun stopWaveAnimation() {
    animator?.cancel()
    animator = null
    shaderMatrix.reset()
    shader?.setLocalMatrix(shaderMatrix)
    invalidate()
  }

  private fun rebuildShader() {
    if (width <= 0) {
      return
    }

    val span = width * 2.2f
    shader =
      LinearGradient(
        -span,
        0f,
        span,
        0f,
        waveGradientColors(),
        gradientStops,
        Shader.TileMode.CLAMP,
      )
    paint.shader = shader
    invalidate()
  }

  private fun dp(value: Float): Float {
    return value * resources.displayMetrics.density
  }
}
