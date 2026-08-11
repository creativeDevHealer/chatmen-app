package com.dply.chatmen

import android.Manifest
import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.content.ActivityNotFoundException
import android.content.ContentUris
import android.content.Intent
import android.content.res.Configuration
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.database.Cursor
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.graphics.Paint
import android.inputmethodservice.InputMethodService
import android.inputmethodservice.Keyboard
import android.inputmethodservice.KeyboardView
import android.net.Uri
import android.util.Base64
import android.util.Log
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.MediaStore
import android.provider.Settings
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.animation.DecelerateInterpolator
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.ExtractedTextRequest
import android.view.inputmethod.InputMethodManager
import android.widget.GridLayout
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.content.ContextCompat
import androidx.core.view.GestureDetectorCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.roundToInt

class ChatmenKeyboardService : InputMethodService(), KeyboardView.OnKeyboardActionListener {

  companion object {
    private const val TAG = "ChatmenKeyboard"
    private const val KEYCODE_EMOJI = -1011
    private const val KEYCODE_ALPHA = -1012
    private const val KEYCODE_SYMBOLS_ALT = -1013
    private const val KEYCODE_SYMBOLS_PRIMARY = -1014
    private const val KEYCODE_LANGUAGE = -1015
    private const val KEYCODE_SPACER = -1099
    private const val MIN_SCREENSHOT_LOADING_MS = 650L
    private const val SCREENSHOT_RECENCY_WINDOW_MS = 60_000L
    // QA 3.2: if the input view stays hidden longer than this, the next show
    // is treated as a likely chat-switch (the user navigated away and came
    // back — even within the same host app like Telegram, where the EditText
    // is reused so fingerprint comparison alone can't catch it). Brief
    // blink-outs within the same chat cancel the timer and keep the cache.
    private const val HIDE_INVALIDATION_DELAY_MS = 1_500L
    private const val MAX_GEMINI_SCREENSHOT_BYTES = 5 * 1024 * 1024
    private const val SCREENSHOT_READ_RETRIES = 5
    private const val SCREENSHOT_READ_RETRY_DELAY_MS = 180L
    // Fallback key-press buzz for devices whose HapticFeedbackConstants
    // KEYBOARD_TAP is unmapped. Short and light on purpose — a system keyboard
    // tap is ~10ms at roughly a third of full amplitude.
    private const val KEY_HAPTIC_DURATION_MS = 12L
    private const val KEY_HAPTIC_AMPLITUDE = 80
    // Every layout ends in the same bottom row — mode, language, emoji, comma,
    // space, period, return — so the shape lives here rather than being spelled
    // out in each of the four normalize*Rows functions. They all bail to the
    // generic proportional fallback when the count doesn't match, which is a
    // silent downgrade, so a layout change must update this in one place.
    private const val BOTTOM_ROW_KEY_COUNT = 7
    private val BOTTOM_ROW_WEIGHTS = listOf(1.16f, 0.96f, 0.96f, 0.9f, 2.98f, 0.9f, 1.42f)
  }

  private enum class KeyboardMode {
    ALPHA,
    SYMBOLS_PRIMARY,
    SYMBOLS_ALT,
    EMOJI,
  }

  private enum class KeyboardLanguage(
    val prefsCode: String,
    val displayLabel: String,
  ) {
    ENGLISH("en", "EN"),
    HEBREW("he", "\u05E2\u05D1");

    companion object {
      fun fromPrefs(value: String?): KeyboardLanguage {
        return entries.firstOrNull { it.prefsCode == value } ?: ENGLISH
      }
    }
  }

  private enum class EmojiCategory(val icon: String) {
    RECENT("\uD83D\uDD58"),
    SMILEYS("\uD83D\uDE42"),
    ANIMALS("\uD83D\uDC3B"),
    FOOD("\uD83C\uDF54"),
    TRAVEL("\uD83D\uDE97"),
    ACTIVITIES("\uD83C\uDFC6"),
    OBJECTS("\uD83D\uDCA1"),
    SYMBOLS("\u2728"),
  }

  private data class LatestMediaRecord(
    val contentUri: Uri,
    val displayName: String,
    val id: Long,
    val mimeType: String,
    val timestampMs: Long,
    val isScreenshot: Boolean,
  )

  private data class ScreenshotAnalysisResult(
    val isRelevant: Boolean,
    val isError: Boolean,
    val message: String,
    val options: List<String>,
  )

  private lateinit var keyboardHostRoot: View
  private lateinit var inputRootView: View
  private lateinit var accessGateView: View
  private lateinit var keyboardTopRow: View
  private lateinit var keyboardView: ChatmenKeyboardView
  private lateinit var emojiPanel: View
  private lateinit var emojiScroll: ScrollView
  private lateinit var emojiGrid: GridLayout
  private lateinit var emojiNavRow: LinearLayout
  private lateinit var screenshotBannerContainer: View
  private lateinit var screenshotBannerText: GradientWaveTextView
  private lateinit var screenshotHeaderText: TextView
  private lateinit var screenshotAssistantOverlay: View
  private lateinit var screenshotAssistantLoading: View
  private lateinit var screenshotAssistantResults: View
  private lateinit var screenshotAssistantResultsScroll: ScrollView
  private lateinit var screenshotAssistantOptionList: LinearLayout
  private lateinit var screenshotAssistantLoadingText: TextView
  private lateinit var screenshotAssistantScrollHint: ImageView
  private var scrollHintAnimator: ObjectAnimator? = null
  private lateinit var emojiSwipeDetector: GestureDetectorCompat
  private var shifted = false
  private var keyboardMode = KeyboardMode.ALPHA
  private var keyboardLanguage = KeyboardLanguage.ENGLISH
  private var emojiCategory = EmojiCategory.SMILEYS
  private var assistantMode = ScreenshotAssistantMode.REPHRASE
  private val mainHandler by lazy(LazyThreadSafetyMode.NONE) { Handler(Looper.getMainLooper()) }
  private var assistantExecutorRef = Executors.newSingleThreadExecutor()

  /**
   * Recreated on demand. The photo picker tears the IME down and back up, and a
   * shutdown executor would silently reject every analysis with no request, no
   * result and no error — which is exactly how this failed.
   */
  private val assistantExecutor: java.util.concurrent.ExecutorService
    get() {
      val current = assistantExecutorRef
      if (current.isShutdown || current.isTerminated) {
        assistantExecutorRef = Executors.newSingleThreadExecutor()
        return assistantExecutorRef
      }
      return current
    }
  private val emojiGlyphPaint by lazy(LazyThreadSafetyMode.NONE) {
    Paint(Paint.ANTI_ALIAS_FLAG).apply {
      textSize = resources.displayMetrics.scaledDensity * 24f
    }
  }
  private val recentEmojis = mutableListOf<String>()
  private val screenshotKeywords =
    listOf(
      "screenshot",
      "screenshots",
      "screen_shot",
      "screen-shot",
      "screen capture",
      "screen_capture",
      "スクリーンショット",
    )
  private var screenshotObserver: ContentObserver? = null
  private var lastHandledMediaId = Long.MIN_VALUE
  private var pendingScreenshotId = Long.MIN_VALUE
  private var pendingScreenshotTimestampMs = 0L
  private var activeScreenshotRecord: LatestMediaRecord? = null
  private var pendingScreenshotRecord: LatestMediaRecord? = null
  private var screenshotAnalysisGeneration = 0

  /**
   * Invalidates any in-flight analysis. Named rather than a bare ++ so the call
   * sites read as deliberate cancellations.
   */
  @Suppress("UNUSED_PARAMETER")
  private fun bumpAnalysisGeneration(reason: String) {
    screenshotAnalysisGeneration++
  }

  /**
   * True between starting an analysis and rendering its outcome.
   *
   * Returning from the photo picker makes onStartInputView fire several times
   * within a few tens of milliseconds. Without this guard the later passes
   * repaint the "screenshot detected — tap to start" banner over a request that
   * is already running, so the results never become visible.
   */
  private var assistantAnalysisInFlight = false
  private var screenshotLoadingDotAnimators = mutableListOf<ValueAnimator>()
  private var loadingDots = emptyList<View>()
  private var cachedScreenshotRecordId = Long.MIN_VALUE
  private var cachedScreenshotAnalysisResult: ScreenshotAnalysisResult? = null
  private var suppressDetectedBanner = false
  // QA 3.2: fingerprint of the host-app input field that captured the current
  // screenshot candidate. When the user navigates to a different chat, the
  // EditorInfo's fieldId changes; comparing in onStartInputView lets us drop
  // the cached screenshot before it can be analyzed in the wrong context.
  private var currentInputSessionFingerprint: String? = null
  private var screenshotCapturedFingerprint: String? = null
  private var hideInvalidationRunnable: Runnable? = null
  private lateinit var brandButton: ImageButton
  private lateinit var composeButton: ImageButton
  private var keyboardContentBasePaddingBottom = -1
  private var accessGateBasePaddingBottom = -1

  override fun onCreateInputView(): View {
    val root = layoutInflater.inflate(R.layout.chatmen_keyboard_view, null)
    keyboardHostRoot = root
    inputRootView = root.findViewById(R.id.keyboard_main_content)
    accessGateView = root.findViewById(R.id.chatmen_access_gate)
    keyboardTopRow = root.findViewById(R.id.keyboard_top_row)
    keyboardView = root.findViewById(R.id.keyboard_view)
    emojiPanel = root.findViewById(R.id.emoji_panel)
    emojiScroll = root.findViewById(R.id.emoji_scroll)
    emojiGrid = root.findViewById(R.id.emoji_grid)
    emojiNavRow = root.findViewById(R.id.emoji_nav_row)
    screenshotBannerContainer = root.findViewById(R.id.screenshot_banner_container)
    screenshotBannerText = root.findViewById(R.id.screenshot_banner_text)
    screenshotHeaderText = root.findViewById(R.id.screenshot_header_text)
    screenshotAssistantOverlay = root.findViewById(R.id.screenshot_assistant_overlay)
    screenshotAssistantLoading = root.findViewById(R.id.screenshot_assistant_loading)
    screenshotAssistantResults = root.findViewById(R.id.screenshot_assistant_results)
    screenshotAssistantResultsScroll = root.findViewById(R.id.screenshot_assistant_results_scroll)
    screenshotAssistantScrollHint = root.findViewById(R.id.screenshot_assistant_scroll_hint)
    screenshotAssistantResultsScroll.viewTreeObserver.addOnScrollChangedListener {
      refreshScrollHintVisibility()
    }
    startScrollHintBreathing()
    screenshotAssistantOptionList = root.findViewById(R.id.screenshot_assistant_option_list)
    screenshotAssistantLoadingText = root.findViewById(R.id.screenshot_assistant_loading_text)
    loadingDots =
      listOf(
        root.findViewById(R.id.loading_dot_1),
        root.findViewById(R.id.loading_dot_2),
        root.findViewById(R.id.loading_dot_3),
      )
    keyboardLanguage = readStoredKeyboardLanguage()

    brandButton = root.findViewById(R.id.brand_button)
    composeButton = root.findViewById(R.id.compose_button)
    brandButton.setOnClickListener { view ->
      performKeyHaptic(view)
      when {
        // Dismissing a result finishes with that screenshot for good. Dropping
        // the cache here means the next tap offers the picker for a new image
        // rather than replaying the previous conversation's suggestions.
        screenshotAssistantOverlay.visibility == View.VISIBLE -> {
          hideScreenshotAssistant(animated = true, userInitiated = true)
          discardScreenshotAnalysis()
        }
        activeScreenshotRecord != null || pendingScreenshotRecord != null -> startScreenshotAssistantAnalysis()
        // The system photo picker replaces the old MediaStore watcher. It needs
        // no permission: the user picks one image and that is all we receive.
        else -> openScreenshotPicker()
      }
    }
    composeButton.setOnClickListener { view ->
      performKeyHaptic(view)
      returnToTypingMode()
    }
    root.findViewById<TextView>(R.id.chatmen_access_open_app).setOnClickListener {
      openSubscribePageInHostApp()
    }
    root.findViewById<TextView>(R.id.chatmen_access_switch_keyboard).setOnClickListener {
      openOtherInputMethod()
    }
    syncKeyboardTopRowVisibility()
    hideScreenshotBanner(animated = false)
    hideScreenshotAssistant(animated = false)

    keyboardView.setOnKeyboardActionListener(this)
    keyboardView.isPreviewEnabled = false
    keyboardView.updateShiftState(false)
    keyboardHostRoot.addOnLayoutChangeListener { _, left, _, right, _, oldLeft, _, oldRight, _ ->
      if (right - left > 0 && right - left != oldRight - oldLeft && keyboardMode != KeyboardMode.EMOJI) {
        keyboardView.post { applyKeyboardLayout() }
      }
    }

    setupEmojiNav()
    setupEmojiSwipeDetection()
    renderEmojiGrid()
    registerScreenshotObserverIfNeeded()
    // Deliberately no onPicked callback. The picker tears this input view down,
    // so a callback fires against views that are about to be replaced — the
    // loading state and results then render into a dead hierarchy. Letting
    // onStartInputView claim the pending file means analysis always begins on
    // the view the user is actually looking at.
    setupSystemBarInsets()
    keyboardView.post { applyKeyboardLayout() }
    applyChatmenAccessGate()

    return root
  }

  /**
   * Lift the keyboard surface above the system navigation area. Under gesture
   * navigation the OS floats the gesture pill and the IME-switcher button into
   * the bottom-right corner, on top of the keyboard window. Without reserving
   * space for that inset the bottom row (e.g. the symbols / ?123 key) ends up
   * underneath it and becomes untappable, so we pad the content by the
   * navigation-bar / tappable-element inset.
   */
  private fun setupSystemBarInsets() {
    if (keyboardContentBasePaddingBottom < 0) {
      keyboardContentBasePaddingBottom = inputRootView.paddingBottom
    }
    if (::accessGateView.isInitialized && accessGateBasePaddingBottom < 0) {
      accessGateBasePaddingBottom = accessGateView.paddingBottom
    }
    ViewCompat.setOnApplyWindowInsetsListener(keyboardHostRoot) { _, insets ->
      val bars =
        insets.getInsets(
          WindowInsetsCompat.Type.navigationBars() or WindowInsetsCompat.Type.tappableElement(),
        )
      inputRootView.setPadding(
        inputRootView.paddingLeft,
        inputRootView.paddingTop,
        inputRootView.paddingRight,
        keyboardContentBasePaddingBottom + bars.bottom,
      )
      if (::accessGateView.isInitialized) {
        accessGateView.setPadding(
          accessGateView.paddingLeft,
          accessGateView.paddingTop,
          accessGateView.paddingRight,
          accessGateBasePaddingBottom + bars.bottom,
        )
      }
      insets
    }
    ViewCompat.requestApplyInsets(keyboardHostRoot)
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    applyKeyboardThemeRefresh()
    applyChatmenAccessGate()
  }

  private fun applyKeyboardThemeRefresh() {
    if (!::keyboardView.isInitialized) {
      return
    }

    keyboardView.refreshThemeColors()
    inputRootView.background = ContextCompat.getDrawable(this, R.drawable.chatmen_keyboard_surface)
    if (::accessGateView.isInitialized) {
      accessGateView.background = ContextCompat.getDrawable(this, R.drawable.chatmen_keyboard_surface)
    }
    screenshotAssistantOverlay.background = ContextCompat.getDrawable(this, R.drawable.chatmen_keyboard_surface)
    screenshotBannerText.syncGradientFromTheme()
    screenshotHeaderText.setTextColor(ContextCompat.getColor(this, R.color.chatmen_keyboard_text))
    screenshotAssistantLoadingText.setTextColor(ContextCompat.getColor(this, R.color.chatmen_keyboard_text))
    brandButton.background = ContextCompat.getDrawable(this, R.drawable.chatmen_keyboard_utility_button)
    composeButton.background = ContextCompat.getDrawable(this, R.drawable.chatmen_keyboard_utility_button)
    if (::screenshotAssistantScrollHint.isInitialized) {
      screenshotAssistantScrollHint.setColorFilter(
        ContextCompat.getColor(this, R.color.chatmen_keyboard_scroll_hint),
      )
    }

    for (i in screenshotAssistantOptionList.childCount - 1 downTo 0) {
      val child = screenshotAssistantOptionList.getChildAt(i)
      refreshAssistantRowTheme(child)
    }

    if (keyboardMode == KeyboardMode.EMOJI) {
      renderEmojiGrid()
      updateEmojiNavState()
    } else {
      applyKeyboardLayout()
    }
  }

  private fun applyChatmenAccessGate() {
    if (!::accessGateView.isInitialized) {
      return
    }
    val allowed = ChatmenKeyboardPreferences.isChatmenAccessEnabled(this)
    accessGateView.visibility = if (allowed) View.GONE else View.VISIBLE
  }

  @Suppress("DEPRECATION")
  private fun openOtherInputMethod() {
    val imm = getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      if (!switchToNextInputMethod(false)) {
        imm.showInputMethodPicker()
      }
    } else {
      imm.showInputMethodPicker()
    }
  }

  private fun openSubscribePageInHostApp() {
    val intent = Intent(Intent.ACTION_VIEW, Uri.parse("chatmen://subscribe")).apply {
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    try {
      startActivity(intent)
    } catch (error: ActivityNotFoundException) {
      Log.w(TAG, "Unable to launch host app for subscribe deep link", error)
    }
  }

  private fun refreshAssistantRowTheme(row: View) {
    when (row) {
      is TextView -> row.setTextColor(ContextCompat.getColor(this, R.color.chatmen_keyboard_text))
      is LinearLayout -> {
        row.background = ContextCompat.getDrawable(this, R.drawable.chatmen_keyboard_reply_card)
        for (i in 0 until row.childCount) {
          val inner = row.getChildAt(i)
          if (inner is TextView) {
            inner.setTextColor(ContextCompat.getColor(this, R.color.chatmen_keyboard_text))
          }
        }
      }
    }
  }

  override fun onStartInput(attribute: EditorInfo?, restarting: Boolean) {
    super.onStartInput(attribute, restarting)
    shifted = false
    keyboardMode = KeyboardMode.ALPHA
    emojiCategory = EmojiCategory.SMILEYS

    if (::keyboardView.isInitialized) {
      applyKeyboardLayout()
    }
  }

  override fun onStartInputView(info: EditorInfo?, restarting: Boolean) {
    super.onStartInputView(info, restarting)
    cancelHideInvalidation()
    applyChatmenAccessGate()
    registerScreenshotObserverIfNeeded()
    invalidateScreenshotContextIfSessionChanged(info)

    // Returning from the picker rebuilds this view, so the result usually lands
    // here rather than on the callback. Checking both covers either ordering.
    //
    // When it does land here the analysis is already running, so the banner
    // paths below must not run — they would paint "tap to start" over a request
    // that is mid-flight.
    if (collectPickedScreenshot()) {
      return
    }

    // A request kicked off by a previous pass is still running; leave its
    // loading state alone rather than painting the banner over it.
    if (assistantAnalysisInFlight) {
      return
    }

    if (!showPendingScreenshotIfRecent()) {
      inspectLatestMedia(showOnlyIfRecent = true)
    }
  }

  private fun cancelHideInvalidation() {
    hideInvalidationRunnable?.let { mainHandler.removeCallbacks(it) }
    hideInvalidationRunnable = null
  }

  private fun scheduleHideInvalidation() {
    cancelHideInvalidation()
    val task = Runnable {
      hideInvalidationRunnable = null
      invalidateScreenshotContextForExtendedHide()
    }
    hideInvalidationRunnable = task
    mainHandler.postDelayed(task, HIDE_INVALIDATION_DELAY_MS)
  }

  private fun invalidateScreenshotContextForExtendedHide() {
    val seenId = activeScreenshotRecord?.id ?: pendingScreenshotRecord?.id
    if (seenId != null && seenId != Long.MIN_VALUE) {
      lastHandledMediaId = seenId
    }
    clearActiveScreenshot()
    cachedScreenshotAnalysisResult = null
    cachedScreenshotRecordId = Long.MIN_VALUE
    bumpAnalysisGeneration("context reset")
  }

  private fun computeInputSessionFingerprint(info: EditorInfo?): String? {
    val ei = info ?: return null
    if (ei.fieldId == 0) return null
    return "${ei.packageName ?: ""}::${ei.fieldId}"
  }

  // Single write path so the in-memory stamp and the persisted copy never
  // disagree. Persisted copy survives an IME service restart between host apps.
  private fun stampScreenshotCapturedFingerprint(fingerprint: String?) {
    screenshotCapturedFingerprint = fingerprint
    ChatmenKeyboardPreferences.setScreenshotCapturedFingerprint(this, fingerprint)
  }

  // QA 3.2: triggered on every input view show. If the current input field is
  // different from the one that captured the cached screenshot, the user has
  // navigated to a different chat — drop the cache so analysis can't fire on
  // a screenshot from the previous conversation. Brief blink-outs that re-bind
  // the same field have the same fieldId, so they don't trigger this.
  private fun invalidateScreenshotContextIfSessionChanged(info: EditorInfo?) {
    // Opening the photo picker takes focus away and hands it back, which the
    // fingerprint sees as a new input session. Invalidating here would bump
    // screenshotAnalysisGeneration and make the in-flight reply arrive stale —
    // Gemini answers, the result is discarded, and the user sees nothing.
    //
    // While a request is running the user has not moved conversations; they
    // went to pick the very screenshot being analysed. Leave the context alone.
    if (assistantAnalysisInFlight) {
      currentInputSessionFingerprint = computeInputSessionFingerprint(info)
      return
    }

    val newFingerprint = computeInputSessionFingerprint(info)

    // Restore from prefs if memory was wiped (IME service restarted between
    // host apps, e.g. Telegram → WhatsApp under memory pressure).
    if (screenshotCapturedFingerprint == null) {
      screenshotCapturedFingerprint =
        ChatmenKeyboardPreferences.getScreenshotCapturedFingerprint(this)
    }

    val stamped = screenshotCapturedFingerprint

    if (stamped != null && newFingerprint != null && stamped != newFingerprint) {
      // Only mark a specific screenshot as consumed if we actually have one in
      // memory. The "latest in MediaStore" might be the user's BRAND NEW
      // screenshot they just took — never stamp that.
      val seenId = activeScreenshotRecord?.id ?: pendingScreenshotRecord?.id
      if (seenId != null && seenId != Long.MIN_VALUE) {
        lastHandledMediaId = seenId
      }
      clearActiveScreenshot()
      cachedScreenshotAnalysisResult = null
      cachedScreenshotRecordId = Long.MIN_VALUE
      bumpAnalysisGeneration("session fingerprint changed")
      hideScreenshotBanner(animated = false)
      hideScreenshotAssistant(animated = false)
    }

    currentInputSessionFingerprint = newFingerprint
  }

  override fun onFinishInputView(finishingInput: Boolean) {
    super.onFinishInputView(finishingInput)
    hideScreenshotBanner(animated = false)
    hideScreenshotAssistant(animated = false)
    scheduleHideInvalidation()
  }

  override fun onDestroy() {
    cancelHideInvalidation()
    unregisterScreenshotObserver()
    PickedScreenshot.clear()
    stopScreenshotLoadingAnimation()
    assistantExecutorRef.shutdownNow()
    super.onDestroy()
  }

  override fun onKey(primaryCode: Int, keyCodes: IntArray?) {
    if (!ChatmenKeyboardPreferences.isChatmenAccessEnabled(this)) {
      return
    }

    val inputConnection = currentInputConnection ?: return

    if (screenshotAssistantOverlay.visibility == View.VISIBLE &&
      primaryCode != KEYCODE_EMOJI &&
      primaryCode != KEYCODE_ALPHA &&
      primaryCode != KEYCODE_SYMBOLS_ALT &&
      primaryCode != KEYCODE_SYMBOLS_PRIMARY
    ) {
      hideScreenshotAssistant(animated = true)
    }

    when (primaryCode) {
      Keyboard.KEYCODE_DELETE -> inputConnection.deleteSurroundingText(1, 0)
      Keyboard.KEYCODE_SHIFT -> toggleShift()
      Keyboard.KEYCODE_MODE_CHANGE -> switchToPrimarySymbols()
      Keyboard.KEYCODE_DONE -> sendEnterKey()
      KEYCODE_EMOJI -> {
        keyboardMode = KeyboardMode.EMOJI
        applyKeyboardLayout()
      }
      KEYCODE_LANGUAGE -> {
        toggleKeyboardLanguage()
      }
      KEYCODE_ALPHA -> {
        keyboardMode = KeyboardMode.ALPHA
        shifted = false
        applyKeyboardLayout()
      }
      KEYCODE_SYMBOLS_ALT -> {
        keyboardMode = KeyboardMode.SYMBOLS_ALT
        shifted = false
        applyKeyboardLayout()
      }
      KEYCODE_SYMBOLS_PRIMARY -> {
        keyboardMode = KeyboardMode.SYMBOLS_PRIMARY
        shifted = false
        applyKeyboardLayout()
      }
      KEYCODE_SPACER -> Unit
      32 -> inputConnection.commitText(" ", 1)
      else -> {
        inputConnection.commitText(resolveCharacter(primaryCode), 1)

        if (keyboardMode == KeyboardMode.ALPHA && shifted) {
          shifted = false
          keyboardView.updateShiftState(false)
        }
      }
    }
  }

  override fun onPress(primaryCode: Int) {
    if (primaryCode == KEYCODE_SPACER) {
      return
    }
    performKeyHaptic(keyboardView)
  }

  override fun onRelease(primaryCode: Int) = Unit

  private val keyVibrator: Vibrator? by lazy {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      getSystemService(VibratorManager::class.java)?.defaultVibrator
    } else {
      @Suppress("DEPRECATION")
      getSystemService(Vibrator::class.java)
    }
  }

  /**
   * Key-press haptic, fired on touch-down rather than on commit so the buzz
   * lands with the finger the way a system keyboard's does.
   *
   * performHapticFeedback handles this on most devices and already honours the
   * user's system touch-feedback setting. The vibrator path is a fallback for
   * OEM builds that leave KEYBOARD_TAP unmapped — there we have to check the
   * setting ourselves, since a raw vibrate() would buzz even for users who
   * turned touch feedback off.
   */
  private fun performKeyHaptic(view: View) {
    if (!ChatmenKeyboardPreferences.isChatmenAccessEnabled(this)) {
      return
    }

    if (view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)) {
      return
    }

    if (!isSystemHapticFeedbackEnabled()) {
      return
    }

    val vibrator = keyVibrator?.takeIf { it.hasVibrator() } ?: return

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      vibrator.vibrate(VibrationEffect.createOneShot(KEY_HAPTIC_DURATION_MS, KEY_HAPTIC_AMPLITUDE))
    } else {
      @Suppress("DEPRECATION")
      vibrator.vibrate(KEY_HAPTIC_DURATION_MS)
    }
  }

  private fun isSystemHapticFeedbackEnabled(): Boolean {
    return Settings.System.getInt(contentResolver, Settings.System.HAPTIC_FEEDBACK_ENABLED, 1) != 0
  }

  override fun onText(text: CharSequence?) {
    if (!ChatmenKeyboardPreferences.isChatmenAccessEnabled(this)) {
      return
    }
    currentInputConnection?.commitText(text, 1)
  }

  override fun swipeLeft() = Unit

  override fun swipeRight() = Unit

  override fun swipeDown() = Unit

  override fun swipeUp() = Unit

  private fun toggleShift() {
    if (keyboardMode != KeyboardMode.ALPHA) {
      keyboardMode = KeyboardMode.ALPHA
      shifted = true
      applyKeyboardLayout()
      return
    }

    shifted = !shifted
    keyboardView.updateShiftState(shifted)
    keyboardView.updateDirectionalLanguage(keyboardLanguage == KeyboardLanguage.HEBREW)
  }

  private fun switchToPrimarySymbols() {
    keyboardMode = KeyboardMode.SYMBOLS_PRIMARY
    shifted = false
    applyKeyboardLayout()
  }

  private fun toggleKeyboardLanguage() {
    keyboardLanguage =
      when (keyboardLanguage) {
        KeyboardLanguage.ENGLISH -> KeyboardLanguage.HEBREW
        KeyboardLanguage.HEBREW -> KeyboardLanguage.ENGLISH
      }
    ChatmenKeyboardPreferences.setKeyboardLanguage(this, keyboardLanguage.prefsCode)
    keyboardMode = KeyboardMode.ALPHA
    shifted = false
    if (screenshotAssistantOverlay.visibility == View.VISIBLE) {
      hideScreenshotAssistant(animated = true, userInitiated = true)
    }
    applyKeyboardLayout()
  }

  private fun sendEnterKey() {
    val action = currentInputEditorInfo?.imeOptions?.and(EditorInfo.IME_MASK_ACTION)

    if (action != null && action != EditorInfo.IME_ACTION_NONE) {
      currentInputConnection?.performEditorAction(action)
      return
    }

    sendDownUpKeyEvents(KeyEvent.KEYCODE_ENTER)
  }

  private fun showCachedScreenshotAssistantResultsIfAvailable(): Boolean {
    if (!ChatmenKeyboardPreferences.isChatmenAccessEnabled(this) ||
      ChatmenKeyboardPreferences.getProxyConfig(this) == null
    ) {
      return false
    }

    val result = cachedScreenshotAnalysisResult ?: return false

    hideScreenshotBanner(animated = false)
    showScreenshotAssistantResults(result)
    return true
  }

  /**
   * Open the system photo picker via the trampoline Activity.
   *
   * The picker cannot be launched from here — an InputMethodService has no
   * Activity — so this hands off and returns. Opening it also tears down this
   * input view, so the result is collected later by [collectPickedScreenshot],
   * driven either by the callback or by onStartInputView once we are rebuilt.
   */
  private fun openScreenshotPicker() {
    try {
      PhotoPickerTrampolineActivity.start(this)
    } catch (error: Throwable) {
      showScreenshotAssistantResults(
        buildAnalysisFailureResult(getString(R.string.chatmen_keyboard_take_screenshot_prompt)),
      )
    }
  }

  /**
   * Take whatever the picker left for us and push it through the existing
   * analysis path.
   *
   * The file is wrapped in a [LatestMediaRecord] so everything downstream —
   * resizing, base64, the Gemini call, the results overlay — stays exactly as
   * it was when screenshots came from MediaStore.
   */
  /**
   * @return true when a picked image was consumed and analysis started, so the
   *   caller can skip the "screenshot detected — tap to start" banner. Choosing
   *   an image in the picker *is* the user asking for analysis; making them tap
   *   the brand button again afterwards is a wasted step.
   */
  private fun collectPickedScreenshot(): Boolean {
    val file = PickedScreenshot.consume()
    if (file == null) {
      return false
    }
    if (!file.exists() || file.length() == 0L) {
      return false
    }

    activeScreenshotRecord =
      LatestMediaRecord(
        contentUri = Uri.fromFile(file),
        displayName = file.name,
        id = System.currentTimeMillis(),
        mimeType = "image/png",
        timestampMs = System.currentTimeMillis(),
        isScreenshot = true,
      )
    pendingScreenshotRecord = null
    suppressDetectedBanner = true
    startScreenshotAssistantAnalysis()
    return true
  }

  private fun showTakeScreenshotPrompt() {
    hideScreenshotAssistant(animated = false, restoreBanner = false)
    showStaticHeader(getString(R.string.chatmen_keyboard_take_screenshot_prompt))
  }

  private fun returnToTypingMode() {
    keyboardMode = KeyboardMode.ALPHA
    shifted = false
    hideScreenshotAssistant(animated = false, restoreBanner = false, userInitiated = true)
    hideScreenshotBanner(animated = false)

    // Switching back to typing means this screenshot is finished with. Keeping
    // it would make the next tap on the brand button re-analyse the same image
    // instead of offering the picker for a new one.
    discardScreenshotAnalysis()
    suppressDetectedBanner = false

    applyKeyboardLayout()
  }

  private fun commitSuggestedReply(reply: String) {
    if (!ChatmenKeyboardPreferences.isChatmenAccessEnabled(this)) {
      return
    }

    val cleaned = reply.trim()
    if (cleaned.isEmpty()) {
      return
    }

    currentInputConnection?.commitText(cleaned, 1)
    hideScreenshotAssistant(animated = true, userInitiated = true)
    hideScreenshotBanner(animated = false)
    discardScreenshotAnalysis()
  }

  private fun startScreenshotAssistantAnalysis() {
    val record = activeScreenshotRecord ?: pendingScreenshotRecord ?: return

    if (!ChatmenKeyboardPreferences.isChatmenAccessEnabled(this)) {
      activeScreenshotRecord = record
      pendingScreenshotRecord = null
      pendingScreenshotId = Long.MIN_VALUE
      pendingScreenshotTimestampMs = 0L
      suppressDetectedBanner = false
      hideScreenshotBanner(animated = true)
      showScreenshotAssistantResults(
        buildAnalysisFailureResult(getString(R.string.chatmen_keyboard_access_denied_body)),
      )
      return
    }

    if (ChatmenKeyboardPreferences.getProxyConfig(this) == null) {
      activeScreenshotRecord = record
      pendingScreenshotRecord = null
      pendingScreenshotId = Long.MIN_VALUE
      pendingScreenshotTimestampMs = 0L
      suppressDetectedBanner = false
      hideScreenshotBanner(animated = true)
      showScreenshotAssistantResults(
        buildAnalysisFailureResult(getString(R.string.chatmen_keyboard_ai_requires_subscription)),
      )
      return
    }

    val activePersonaLabel = readStoredActivePersonaLabel()

    activeScreenshotRecord = record
    pendingScreenshotRecord = null
    pendingScreenshotId = Long.MIN_VALUE
    pendingScreenshotTimestampMs = 0L
    suppressDetectedBanner = false
    hideScreenshotBanner(animated = true)
    showScreenshotAssistantLoading()
    val startedAt = System.currentTimeMillis()

    val generation = ++screenshotAnalysisGeneration
    assistantExecutor.execute {
      val result =
        try {
          val inlineImage = prepareScreenshotForGemini(record)
          if (inlineImage == null) {
            buildAnalysisFailureResult("לא ניתן לקרוא את צילום המסך לניתוח.")
          } else {
            val payload =
              ChatmenKeyboardGeminiClient.requestScreenshotReplyOptions(
                context = this@ChatmenKeyboardService,
                imageBase64 = inlineImage.first,
                mimeType = inlineImage.second,
                mode = assistantMode,
                contextText = readCurrentFieldText(),
                personaLabel = activePersonaLabel,
              )
            ScreenshotAnalysisResult(
              isRelevant = payload.isRelevant,
              isError = false,
              message = payload.message,
              options = if (payload.isRelevant) normalizeReplyOptions(payload.options) else emptyList(),
            )
          }
        } catch (error: Exception) {
          Log.e(TAG, "Gemini screenshot analysis failed", error)
          buildAnalysisFailureResult(error.message)
        }

      mainHandler.post {
        if (generation != screenshotAnalysisGeneration) {
          return@post
        }
        if (!result.isError) {
          cachedScreenshotRecordId = record.id
          cachedScreenshotAnalysisResult = result
        }
        val remainingDelay = (MIN_SCREENSHOT_LOADING_MS - (System.currentTimeMillis() - startedAt)).coerceAtLeast(0L)
        if (remainingDelay > 0L) {
          mainHandler.postDelayed({
            if (generation != screenshotAnalysisGeneration) {
              return@postDelayed
            }
            showScreenshotAssistantResults(result)
          }, remainingDelay)
        } else {
          showScreenshotAssistantResults(result)
        }
      }
    }
  }

  private fun showScreenshotAssistantLoading() {
    assistantAnalysisInFlight = true
    showStaticHeader(getString(R.string.chatmen_keyboard_header_analyzing))
    screenshotAssistantOverlay.visibility = View.VISIBLE
    screenshotAssistantLoading.visibility = View.VISIBLE
    screenshotAssistantResults.visibility = View.GONE
    screenshotAssistantOptionList.removeAllViews()
    screenshotAssistantLoadingText.text = getString(R.string.chatmen_keyboard_thinking)
    composeButton.visibility = View.VISIBLE
    startScreenshotLoadingAnimation()
  }

  private fun showScreenshotAssistantResults(result: ScreenshotAnalysisResult) {
    assistantAnalysisInFlight = false
    stopScreenshotLoadingAnimation()
    screenshotAssistantOverlay.visibility = View.VISIBLE
    screenshotAssistantLoading.visibility = View.GONE
    screenshotAssistantResults.visibility = View.VISIBLE
    composeButton.visibility = View.VISIBLE
    if (result.isError) {
      showStaticHeader(getString(R.string.chatmen_keyboard_analysis_error_title).uppercase())
      renderAssistantNotice(result.message)
      return
    }

    if (result.isRelevant) {
      suppressDetectedBanner = false
      showStaticHeader(getString(R.string.chatmen_keyboard_say_this_instead).uppercase())
      renderAssistantOptions(result.options, true)
      return
    }

    suppressDetectedBanner = true
    showStaticHeader(getString(R.string.chatmen_keyboard_need_chat_screenshot).uppercase())
    renderAssistantNotice(
      result.message.ifEmpty { "צילום מסך זה לא נראה כמו שיחה שניתן להגיב עליה." },
    )
  }

  private fun renderAssistantOptions(
    options: List<String>,
    enabled: Boolean,
  ) {
    screenshotAssistantOptionList.removeAllViews()
    updateAssistantOptionListHeight(fillViewport = false)
    screenshotAssistantOptionList.gravity = Gravity.TOP

    options
      .map { it.trim() }
      .filter { it.isNotEmpty() }
      .forEachIndexed { index, option ->
        screenshotAssistantOptionList.addView(
          buildAssistantOptionCard(
            text = option,
            enabled = enabled,
            addTopMargin = index > 0,
          ),
        )
      }

    screenshotAssistantResultsScroll.post {
      screenshotAssistantResultsScroll.scrollTo(0, 0)
      refreshScrollHintVisibility()
    }
  }

  /**
   * Drives the chevron-down hint at the bottom of the suggestions viewport.
   * Visible when there's content below the fold; fades out as the user scrolls
   * near the end. Static fade alone wasn't a strong enough hint.
   */
  private fun refreshScrollHintVisibility() {
    if (!::screenshotAssistantScrollHint.isInitialized) return

    val scroll = screenshotAssistantResultsScroll
    val list = screenshotAssistantOptionList
    val overflow = list.height - scroll.height
    val distanceFromBottom = overflow - scroll.scrollY
    val resultsVisible = screenshotAssistantResults.visibility == View.VISIBLE
    val shouldShow = resultsVisible && overflow > dpInt(8f) && distanceFromBottom > dpInt(12f)

    val targetAlpha = if (shouldShow) 1f else 0f
    if (kotlin.math.abs(screenshotAssistantScrollHint.alpha - targetAlpha) < 0.01f) return

    screenshotAssistantScrollHint.animate().cancel()
    screenshotAssistantScrollHint.animate().alpha(targetAlpha).setDuration(180L).start()
  }

  private fun startScrollHintBreathing() {
    if (!::screenshotAssistantScrollHint.isInitialized) return
    scrollHintAnimator?.cancel()
    val bobPx = dpInt(4f).toFloat()
    scrollHintAnimator =
      ObjectAnimator.ofFloat(screenshotAssistantScrollHint, View.TRANSLATION_Y, 0f, bobPx).apply {
        duration = 900L
        repeatCount = ValueAnimator.INFINITE
        repeatMode = ValueAnimator.REVERSE
        interpolator = DecelerateInterpolator()
        start()
      }
  }

  private fun renderAssistantNotice(message: String) {
    screenshotAssistantOptionList.removeAllViews()
    updateAssistantOptionListHeight(fillViewport = true)
    screenshotAssistantOptionList.gravity = Gravity.CENTER
    screenshotAssistantOptionList.addView(buildAssistantNoticeCard(message.trim()))
    screenshotAssistantResultsScroll.post { screenshotAssistantResultsScroll.scrollTo(0, 0) }
  }

  private fun updateAssistantOptionListHeight(fillViewport: Boolean) {
    val params = screenshotAssistantOptionList.layoutParams
    val fallbackHeight = dpInt(236f)
    params.height =
      if (fillViewport) {
        screenshotAssistantResultsScroll.height.takeIf { it > 0 } ?: fallbackHeight
      } else {
        LinearLayout.LayoutParams.WRAP_CONTENT
      }
    screenshotAssistantOptionList.layoutParams = params
  }

  private fun buildAssistantOptionCard(
    text: String,
    enabled: Boolean,
    addTopMargin: Boolean,
  ): View {
    return LinearLayout(this).apply {
      orientation = LinearLayout.HORIZONTAL
      gravity = Gravity.CENTER_VERTICAL
      layoutDirection = View.LAYOUT_DIRECTION_RTL
      minimumHeight = dpInt(56f)
      background = ContextCompat.getDrawable(context, R.drawable.chatmen_keyboard_reply_card)
      setPadding(dpInt(14f), dpInt(12f), dpInt(14f), dpInt(12f))
      isEnabled = enabled
      alpha = if (enabled) 1f else 0.86f
      layoutParams =
        LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply {
          if (addTopMargin) {
            topMargin = dpInt(8f)
          }
        }
      setOnClickListener { view ->
        if (enabled) {
          performKeyHaptic(view)
          commitSuggestedReply(text)
        }
      }

      addView(
        TextView(context).apply {
          this.text = text
          gravity = Gravity.CENTER_VERTICAL or Gravity.START
          textDirection = View.TEXT_DIRECTION_RTL
          setLineSpacing(dpInt(2f).toFloat(), 1f)
          setTextColor(ContextCompat.getColor(context, R.color.chatmen_keyboard_text))
          textSize = 14f
          typeface = android.graphics.Typeface.create("sans-serif", android.graphics.Typeface.NORMAL)
          layoutParams =
            LinearLayout.LayoutParams(
              0,
              LinearLayout.LayoutParams.WRAP_CONTENT,
              1f,
            )
        },
      )
    }
  }

  private fun buildAssistantNoticeCard(text: String): View {
    return TextView(this).apply {
      this.text = text
      gravity = Gravity.CENTER
      textDirection = View.TEXT_DIRECTION_RTL
      minHeight = dpInt(180f)
      setPadding(dpInt(16f), dpInt(8f), dpInt(16f), dpInt(8f))
      setLineSpacing(dpInt(6f).toFloat(), 1f)
      setTextColor(ContextCompat.getColor(context, R.color.chatmen_keyboard_text))
      textSize = 22f
      typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
      layoutParams =
        LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT,
          LinearLayout.LayoutParams.WRAP_CONTENT,
        )
    }
  }

  /**
   * @param userInitiated true when the user actually dismissed the assistant
   *   (tapped the compose key, sent a reply, asked for a new screenshot).
   *
   * Returning from the photo picker rebuilds the keyboard, and that teardown
   * calls through here a few milliseconds after an analysis begins. Left
   * unguarded it both cancelled the request and tore down the loading state —
   * so the user picked an image, saw a plain keyboard for four seconds, and
   * then had results appear from nowhere. While a request is running, an
   * incidental hide is ignored so the spinner stays up until the reply lands.
   */
  private fun hideScreenshotAssistant(
    animated: Boolean,
    restoreBanner: Boolean = true,
    userInitiated: Boolean = false,
  ) {
    if (assistantAnalysisInFlight && !userInitiated) {
      return
    }

    stopScreenshotLoadingAnimation()

    if (!assistantAnalysisInFlight) {
      bumpAnalysisGeneration("hideScreenshotAssistant")
    }

    if (!::screenshotAssistantOverlay.isInitialized) {
      return
    }

    screenshotAssistantOverlay.animate().cancel()

    if (animated && screenshotAssistantOverlay.visibility == View.VISIBLE && screenshotAssistantOverlay.alpha > 0f) {
      screenshotAssistantOverlay
        .animate()
        .alpha(0f)
        .setDuration(140L)
        .withEndAction {
          screenshotAssistantOverlay.alpha = 1f
          screenshotAssistantOverlay.visibility = View.GONE
          screenshotAssistantLoading.visibility = View.GONE
          screenshotAssistantResults.visibility = View.GONE
          if (::composeButton.isInitialized) composeButton.visibility = View.GONE
          if (::screenshotAssistantScrollHint.isInitialized) {
            screenshotAssistantScrollHint.animate().cancel()
            screenshotAssistantScrollHint.alpha = 0f
          }
          if (restoreBanner) {
            showDetectedHeaderIfAvailable()
          } else {
            syncKeyboardTopRowVisibility()
          }
        }
        .start()
      return
    }

    screenshotAssistantOverlay.alpha = 1f
    screenshotAssistantOverlay.visibility = View.GONE
    if (::composeButton.isInitialized) composeButton.visibility = View.GONE
    if (::screenshotAssistantScrollHint.isInitialized) {
      screenshotAssistantScrollHint.animate().cancel()
      screenshotAssistantScrollHint.alpha = 0f
    }
    screenshotAssistantLoading.visibility = View.GONE
    screenshotAssistantResults.visibility = View.GONE
    if (restoreBanner) {
      showDetectedHeaderIfAvailable()
    } else {
      syncKeyboardTopRowVisibility()
    }
  }

  private fun startScreenshotLoadingAnimation() {
    stopScreenshotLoadingAnimation()
    if (loadingDots.isEmpty()) {
      return
    }

    screenshotLoadingDotAnimators =
      loadingDots.mapIndexed { index, dot ->
        dot.alpha = 0.32f
        dot.scaleX = 0.82f
        dot.scaleY = 0.82f

        ValueAnimator.ofFloat(0f, 1f).apply {
          duration = 880L
          startDelay = (index * 95L)
          repeatCount = ValueAnimator.INFINITE
          addUpdateListener { animation ->
            val progress = animation.animatedValue as Float
            val phase = if (progress <= 0.5f) progress / 0.5f else (1f - progress) / 0.5f
            val eased = 0.32f + (phase * 0.68f)
            dot.alpha = eased
            dot.scaleX = 0.82f + (phase * 0.32f)
            dot.scaleY = 0.82f + (phase * 0.32f)
            dot.translationY = -dpInt(2f).toFloat() * phase
          }
          start()
        }
      }.toMutableList()
  }

  private fun stopScreenshotLoadingAnimation() {
    screenshotLoadingDotAnimators.forEach { it.cancel() }
    screenshotLoadingDotAnimators.clear()
    loadingDots.forEach { dot ->
      dot.alpha = 1f
      dot.scaleX = 1f
      dot.scaleY = 1f
      dot.translationY = 0f
    }
  }

  private fun prepareScreenshotForGemini(record: LatestMediaRecord): Pair<String, String>? {
    val sourceBytes = readScreenshotBytesWithRetry(record.contentUri) ?: return null
    val normalizedMimeType = normalizeGeminiMimeType(record.mimeType)

    if (sourceBytes.size in 1..MAX_GEMINI_SCREENSHOT_BYTES &&
      normalizedMimeType in setOf("image/png", "image/jpeg", "image/webp")
    ) {
      return Base64.encodeToString(sourceBytes, Base64.NO_WRAP) to normalizedMimeType
    }

    val bitmap = decodeBitmapWithRetry(record.contentUri, sourceBytes) ?: return null
    val scaledBitmap = scaleBitmapDown(bitmap, 1600)
    if (scaledBitmap !== bitmap) {
      bitmap.recycle()
    }

    val format =
      if (normalizedMimeType == "image/png") {
        Bitmap.CompressFormat.PNG
      } else {
        Bitmap.CompressFormat.JPEG
      }

    val output = ByteArrayOutputStream()
    scaledBitmap.compress(format, if (format == Bitmap.CompressFormat.JPEG) 86 else 100, output)
    scaledBitmap.recycle()

    return Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP) to
      if (format == Bitmap.CompressFormat.PNG) "image/png" else "image/jpeg"
  }

  private fun readScreenshotBytesWithRetry(contentUri: Uri): ByteArray? {
    repeat(SCREENSHOT_READ_RETRIES) { attempt ->
      val bytes =
        runCatching {
          contentResolver.openInputStream(contentUri)?.use { stream ->
            stream.readBytes()
          }
        }.getOrNull()

      if (bytes != null && bytes.isNotEmpty()) {
        return bytes
      }

      if (attempt < SCREENSHOT_READ_RETRIES - 1) {
        Thread.sleep(SCREENSHOT_READ_RETRY_DELAY_MS)
      }
    }

    return null
  }

  private fun decodeBitmapWithRetry(
    contentUri: Uri,
    sourceBytes: ByteArray,
  ): Bitmap? {
    repeat(SCREENSHOT_READ_RETRIES) { attempt ->
      val bitmap =
        runCatching {
          decodeBitmap(contentUri, sourceBytes)
        }.getOrNull()

      if (bitmap != null) {
        return bitmap
      }

      if (attempt < SCREENSHOT_READ_RETRIES - 1) {
        Thread.sleep(SCREENSHOT_READ_RETRY_DELAY_MS)
      }
    }

    return null
  }

  private fun decodeBitmap(
    contentUri: Uri,
    sourceBytes: ByteArray,
  ): Bitmap? {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      try {
        val source = ImageDecoder.createSource(contentResolver, contentUri)
        return ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
          val size = info.size
          val sampleSize = calculateSampleSize(size.width, size.height, 1600)
          decoder.setTargetSampleSize(sampleSize)
          decoder.isMutableRequired = false
        }
      } catch (_: Exception) {
      }
    }

    val boundsOptions = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(sourceBytes, 0, sourceBytes.size, boundsOptions)
    if (boundsOptions.outWidth <= 0 || boundsOptions.outHeight <= 0) {
      return null
    }

    val decodeOptions =
      BitmapFactory.Options().apply {
        inSampleSize = calculateSampleSize(boundsOptions.outWidth, boundsOptions.outHeight, 1600)
        inPreferredConfig = Bitmap.Config.ARGB_8888
      }

    return BitmapFactory.decodeByteArray(sourceBytes, 0, sourceBytes.size, decodeOptions)
  }

  private fun scaleBitmapDown(
    bitmap: Bitmap,
    maxDimension: Int,
  ): Bitmap {
    val width = bitmap.width
    val height = bitmap.height
    val largestDimension = maxOf(width, height)

    if (largestDimension <= maxDimension || width <= 0 || height <= 0) {
      return bitmap
    }

    val scale = maxDimension.toFloat() / largestDimension.toFloat()
    val targetWidth = (width * scale).roundToInt().coerceAtLeast(1)
    val targetHeight = (height * scale).roundToInt().coerceAtLeast(1)

    return Bitmap.createScaledBitmap(bitmap, targetWidth, targetHeight, true)
  }

  private fun normalizeGeminiMimeType(mimeType: String): String {
    val normalized = mimeType.trim().lowercase()

    return when {
      normalized == "image/jpg" -> "image/jpeg"
      normalized.startsWith("image/") -> normalized
      else -> "image/jpeg"
    }
  }

  private fun calculateSampleSize(
    width: Int,
    height: Int,
    maxDimension: Int,
  ): Int {
    var sampleSize = 1
    var nextWidth = width
    var nextHeight = height

    while (nextWidth > maxDimension || nextHeight > maxDimension) {
      sampleSize *= 2
      nextWidth /= 2
      nextHeight /= 2
    }

    return sampleSize.coerceAtLeast(1)
  }

  private fun buildAnalysisFailureResult(rawMessage: String?): ScreenshotAnalysisResult {
    val normalized = sanitizeAnalysisFailureMessage(rawMessage)

    return ScreenshotAnalysisResult(
      isRelevant = false,
      isError = true,
      message = normalized,
      options = emptyList(),
    )
  }

  private fun sanitizeAnalysisFailureMessage(rawMessage: String?): String {
    if (rawMessage.isNullOrBlank()) {
      return "Couldn't analyze this screenshot right now. Try again."
    }

    val cleaned =
      rawMessage
        .replace(Regex("\\s+"), " ")
        .replace(Regex("^(java\\.[^:]+:|kotlin\\.[^:]+:|android\\.[^:]+:)\\s*", RegexOption.IGNORE_CASE), "")
        .replace(Regex("\\bGemini\\b", RegexOption.IGNORE_CASE), "the analysis service")
        .trim()

    return cleaned.take(320)
  }

  private fun normalizeReplyOptions(options: List<String>): List<String> {
    return options
      .map { it.replace(Regex("\\s+"), " ").trim() }
      .filter { it.isNotEmpty() }
      .distinct()
      .take(10)
  }

  /**
   * Forget the screenshot that was just analysed, along with its cached
   * suggestions and the file the picker copied into cache.
   *
   * Called when the user closes a result. Without it the next tap on the brand
   * button replays the previous conversation's replies — which is wrong once
   * they have moved on, and actively misleading in a different chat.
   */
  private fun discardScreenshotAnalysis() {
    cachedScreenshotAnalysisResult = null
    cachedScreenshotRecordId = Long.MIN_VALUE
    clearActiveScreenshot()
    PickedScreenshot.clear()
    runCatching { File(cacheDir, "chatmen-picked.png").delete() }
  }

  private fun clearActiveScreenshot() {
    activeScreenshotRecord = null
    pendingScreenshotRecord = null
    pendingScreenshotId = Long.MIN_VALUE
    pendingScreenshotTimestampMs = 0L
    suppressDetectedBanner = false
    stampScreenshotCapturedFingerprint(null)
  }

  private fun registerScreenshotObserverIfNeeded() {
    if (!hasMediaReadPermission()) {
      unregisterScreenshotObserver()
      return
    }

    if (screenshotObserver != null) {
      return
    }

    screenshotObserver =
      object : ContentObserver(mainHandler) {
        override fun onChange(selfChange: Boolean) {
          super.onChange(selfChange)
          handleMediaStoreChanged()
        }

        override fun onChange(
          selfChange: Boolean,
          uri: Uri?,
        ) {
          super.onChange(selfChange, uri)
          handleMediaStoreChanged()
        }
      }

    screenshotObserver?.let { observer ->
      contentResolver.registerContentObserver(
        MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
        true,
        observer,
      )
    }
  }

  private fun unregisterScreenshotObserver() {
    screenshotObserver?.let { observer ->
      contentResolver.unregisterContentObserver(observer)
    }
    screenshotObserver = null
  }

  private fun handleMediaStoreChanged() {
    val latest = queryLatestMediaRecord() ?: return

    if (!latest.isScreenshot || latest.id == lastHandledMediaId || latest.id == pendingScreenshotId) {
      return
    }

    if (isInputViewShown) {
      lastHandledMediaId = latest.id
      invalidateCachedScreenshotAnalysisIfDifferent(latest.id)
      activeScreenshotRecord = latest
      stampScreenshotCapturedFingerprint(currentInputSessionFingerprint)
      suppressDetectedBanner = false
      hideScreenshotAssistant(animated = false)
      showScreenshotBanner()
      return
    }

    pendingScreenshotId = latest.id
    pendingScreenshotTimestampMs = latest.timestampMs
    pendingScreenshotRecord = latest
    stampScreenshotCapturedFingerprint(currentInputSessionFingerprint)
    invalidateCachedScreenshotAnalysisIfDifferent(latest.id)
    suppressDetectedBanner = false
  }

  private fun inspectLatestMedia(showOnlyIfRecent: Boolean) {
    val latest = queryLatestMediaRecord() ?: return

    if (latest.id == lastHandledMediaId || latest.id == pendingScreenshotId) {
      return
    }

    if (!latest.isScreenshot) {
      return
    }

    if (showOnlyIfRecent && System.currentTimeMillis() - latest.timestampMs > SCREENSHOT_RECENCY_WINDOW_MS) {
      return
    }

    lastHandledMediaId = latest.id
    invalidateCachedScreenshotAnalysisIfDifferent(latest.id)
    activeScreenshotRecord = latest
    stampScreenshotCapturedFingerprint(currentInputSessionFingerprint)
    suppressDetectedBanner = false
    hideScreenshotAssistant(animated = false)
    showScreenshotBanner()
  }

  private fun showPendingScreenshotIfRecent(): Boolean {
    if (pendingScreenshotId == Long.MIN_VALUE) {
      return false
    }

    val isRecent = System.currentTimeMillis() - pendingScreenshotTimestampMs <= SCREENSHOT_RECENCY_WINDOW_MS
    if (!isRecent) {
      pendingScreenshotId = Long.MIN_VALUE
      pendingScreenshotTimestampMs = 0L
      return false
    }

    lastHandledMediaId = pendingScreenshotId
    pendingScreenshotRecord?.let { invalidateCachedScreenshotAnalysisIfDifferent(it.id) }
    activeScreenshotRecord = pendingScreenshotRecord
    stampScreenshotCapturedFingerprint(currentInputSessionFingerprint)
    pendingScreenshotId = Long.MIN_VALUE
    pendingScreenshotTimestampMs = 0L
    pendingScreenshotRecord = null
    suppressDetectedBanner = false
    hideScreenshotAssistant(animated = false)
    showScreenshotBanner()
    return true
  }

  private fun showScreenshotBanner() {
    if (!::screenshotBannerContainer.isInitialized) {
      return
    }

    if (suppressDetectedBanner) {
      hideScreenshotBanner(animated = false)
      return
    }

    screenshotHeaderText.visibility = View.GONE
    screenshotBannerText.text = getString(R.string.chatmen_keyboard_screenshot_detected)
    screenshotBannerText.visibility = View.VISIBLE
    screenshotBannerText.startWaveAnimation()
    screenshotBannerContainer.isClickable = false
    screenshotBannerContainer.animate().cancel()
    screenshotBannerContainer.visibility = View.VISIBLE

    if (screenshotBannerContainer.alpha < 1f) {
      screenshotBannerContainer.alpha = 0f
      screenshotBannerContainer.animate().alpha(1f).setDuration(180L).start()
    } else {
      screenshotBannerContainer.alpha = 1f
    }
    syncKeyboardTopRowVisibility()
  }

  private fun hideScreenshotBanner(animated: Boolean) {
    if (!::screenshotBannerContainer.isInitialized) {
      return
    }

    screenshotHeaderText.visibility = View.GONE
    screenshotBannerText.stopWaveAnimation()
    screenshotBannerText.visibility = View.GONE
    screenshotBannerContainer.animate().cancel()

    if (animated && screenshotBannerContainer.visibility == View.VISIBLE && screenshotBannerContainer.alpha > 0f) {
      screenshotBannerContainer
        .animate()
        .alpha(0f)
        .setDuration(140L)
        .withEndAction {
          screenshotBannerContainer.visibility = View.INVISIBLE
          screenshotBannerContainer.isClickable = false
          syncKeyboardTopRowVisibility()
        }
        .start()
      return
    }

    screenshotBannerContainer.alpha = 0f
    screenshotBannerContainer.visibility = View.INVISIBLE
    screenshotBannerContainer.isClickable = false
    syncKeyboardTopRowVisibility()
  }

  private fun showDetectedHeaderIfAvailable() {
    if (activeScreenshotRecord != null) {
      showScreenshotBanner()
    } else {
      hideScreenshotBanner(animated = false)
    }
  }

  private fun invalidateCachedScreenshotAnalysisIfDifferent(recordId: Long) {
    if (cachedScreenshotRecordId == recordId) {
      return
    }

    cachedScreenshotRecordId = Long.MIN_VALUE
    cachedScreenshotAnalysisResult = null
  }

  private fun showStaticHeader(text: String) {
    screenshotBannerText.stopWaveAnimation()
    screenshotBannerText.visibility = View.GONE
    screenshotHeaderText.text = text
    screenshotHeaderText.visibility = View.VISIBLE
    screenshotBannerContainer.isClickable = false
    screenshotBannerContainer.animate().cancel()
    screenshotBannerContainer.visibility = View.VISIBLE
    screenshotBannerContainer.alpha = 1f
    syncKeyboardTopRowVisibility()
  }

  private fun syncKeyboardTopRowVisibility() {
    if (!::keyboardTopRow.isInitialized) {
      return
    }
    keyboardTopRow.visibility = View.VISIBLE
  }

  private fun readStoredActivePersonaLabel(): String? {
    return ChatmenKeyboardPreferences.getActivePersona(this)
  }

  private fun readStoredKeyboardLanguage(): KeyboardLanguage {
    return KeyboardLanguage.fromPrefs(ChatmenKeyboardPreferences.getKeyboardLanguage(this))
  }

  private fun currentAlphaModeLabel(): String {
    return if (keyboardLanguage == KeyboardLanguage.HEBREW) {
      KeyboardLanguage.HEBREW.displayLabel
    } else {
      "ABC"
    }
  }

  private fun readCurrentFieldText(): String? {
    return currentInputConnection
      ?.getExtractedText(ExtractedTextRequest(), 0)
      ?.text
      ?.toString()
      ?.trim()
      ?.takeIf { it.isNotEmpty() }
  }

  private fun applyKeyboardLayout() {
    if (!::keyboardView.isInitialized) {
      return
    }

    if (!ChatmenKeyboardPreferences.isChatmenAccessEnabled(this)) {
      return
    }

    if (keyboardMode == KeyboardMode.EMOJI) {
      keyboardView.visibility = View.GONE
      emojiPanel.visibility = View.VISIBLE
      renderEmojiGrid()
      updateEmojiNavState()
      return
    }

    val keyboardWidth = resolveKeyboardWidth()
    if (keyboardWidth <= 0) {
      keyboardView.post { applyKeyboardLayout() }
      return
    }

    emojiPanel.visibility = View.GONE
    keyboardView.visibility = View.VISIBLE
    keyboardView.keyboard =
      createKeyboard(
        when (keyboardMode) {
          KeyboardMode.ALPHA -> {
            if (keyboardLanguage == KeyboardLanguage.HEBREW) {
              R.xml.chatmen_qwerty_hebrew
            } else {
              R.xml.chatmen_qwerty
            }
          }
          KeyboardMode.SYMBOLS_PRIMARY -> R.xml.chatmen_symbols
          KeyboardMode.SYMBOLS_ALT -> R.xml.chatmen_symbols_alt
          KeyboardMode.EMOJI -> R.xml.chatmen_qwerty
        },
        keyboardWidth,
      )
    keyboardView.updateShiftState(shifted)
    keyboardView.updateDirectionalLanguage(keyboardLanguage == KeyboardLanguage.HEBREW)
  }

  private fun createKeyboard(
    layoutResId: Int,
    targetWidth: Int,
  ): Keyboard {
    val keyboard =
      Keyboard(
      this,
      layoutResId,
      0,
      targetWidth.coerceAtLeast(1),
      resources.displayMetrics.heightPixels,
    )

    normalizeKeyboardRows(keyboard, targetWidth, layoutResId)
    applyDynamicKeyLabels(keyboard, layoutResId)
    return keyboard
  }

  private fun applyDynamicKeyLabels(
    keyboard: Keyboard,
    layoutResId: Int,
  ) {
    if (layoutResId == R.xml.chatmen_symbols || layoutResId == R.xml.chatmen_symbols_alt) {
      keyboard.keys.firstOrNull { it.codes.firstOrNull() == KEYCODE_ALPHA }?.label = currentAlphaModeLabel()
    }
    keyboard.keys.firstOrNull { it.codes.firstOrNull() == KEYCODE_LANGUAGE }?.label = keyboardLanguage.displayLabel
  }

  private fun resolveKeyboardWidth(): Int {
    return if (::inputRootView.isInitialized && inputRootView.width > 0) {
      (inputRootView.width - inputRootView.paddingLeft - inputRootView.paddingRight).coerceAtLeast(0)
    } else {
      0
    }
  }

  private fun resolveCharacter(primaryCode: Int): String {
    val actualCode =
      if (keyboardMode == KeyboardMode.ALPHA && shifted && primaryCode in 97..122) {
        primaryCode.toChar().uppercaseChar().code
      } else {
        primaryCode
      }

    return String(Character.toChars(actualCode))
  }

  private fun hasMediaReadPermission(): Boolean {
    val permission =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        Manifest.permission.READ_MEDIA_IMAGES
      } else {
        Manifest.permission.READ_EXTERNAL_STORAGE
      }

    return ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED
  }

  @Suppress("DEPRECATION")
  private fun queryLatestMediaRecord(): LatestMediaRecord? {
    if (!hasMediaReadPermission()) {
      return null
    }

    val projection =
      buildList {
        add(MediaStore.Images.Media._ID)
        add(MediaStore.Images.Media.DISPLAY_NAME)
        add(MediaStore.Images.Media.BUCKET_DISPLAY_NAME)
        add(MediaStore.Images.Media.DATE_ADDED)
        add(MediaStore.Images.Media.DATE_TAKEN)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          add(MediaStore.Images.Media.RELATIVE_PATH)
        } else {
          add(MediaStore.Images.Media.DATA)
        }
      }.toTypedArray()

    val latestCursor =
      try {
        contentResolver.query(
          MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
          projection,
          null,
          null,
          "${MediaStore.Images.Media.DATE_ADDED} DESC",
        )
      } catch (_: SecurityException) {
        null
      }

    latestCursor?.use { cursor ->
      var inspected = 0

      while (cursor.moveToNext() && inspected < 24) {
        inspected += 1

        val id = cursor.getLongOrZero(MediaStore.Images.Media._ID)
        val displayName = cursor.getStringOrEmpty(MediaStore.Images.Media.DISPLAY_NAME)
        val bucketName = cursor.getStringOrEmpty(MediaStore.Images.Media.BUCKET_DISPLAY_NAME)
        val relativePath =
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            cursor.getStringOrEmpty(MediaStore.Images.Media.RELATIVE_PATH)
          } else {
            cursor.getStringOrEmpty(MediaStore.Images.Media.DATA)
          }

        if (!isScreenshotRecord(displayName, bucketName, relativePath)) {
          continue
        }

        val dateAddedMs = cursor.getLongOrZero(MediaStore.Images.Media.DATE_ADDED) * 1000L
        val dateTakenMs = cursor.getLongOrZero(MediaStore.Images.Media.DATE_TAKEN)
        val timestampMs =
          maxOf(dateTakenMs, dateAddedMs)
            .takeIf { it > 0L }
            ?: System.currentTimeMillis()

        return LatestMediaRecord(
          contentUri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id),
          displayName = displayName,
          id = id,
          mimeType =
            contentResolver.getType(
              ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id),
            ) ?: "image/jpeg",
          timestampMs = timestampMs,
          isScreenshot = true,
        )
      }
    }

    return null
  }

  private fun isScreenshotRecord(
    displayName: String,
    bucketName: String,
    relativePath: String,
  ): Boolean {
    val searchableText =
      listOf(displayName, bucketName, relativePath)
        .joinToString(" ")
        .lowercase()

    return screenshotKeywords.any(searchableText::contains)
  }

  private fun Cursor.getStringOrEmpty(columnName: String): String {
    val columnIndex = getColumnIndex(columnName)
    return if (columnIndex == -1 || isNull(columnIndex)) {
      ""
    } else {
      getString(columnIndex).orEmpty()
    }
  }

  private fun Cursor.getLongOrZero(columnName: String): Long {
    val columnIndex = getColumnIndex(columnName)
    return if (columnIndex == -1 || isNull(columnIndex)) {
      0L
    } else {
      getLong(columnIndex)
    }
  }

  private fun setupEmojiNav() {
    emojiNavRow.removeAllViews()

    createEmojiNavButton(currentAlphaModeLabel(), true) {
      keyboardMode = KeyboardMode.ALPHA
      applyKeyboardLayout()
    }

    EmojiCategory.entries.forEach { category ->
      createEmojiNavButton(category.icon, false) {
        changeEmojiCategory(category)
      }
    }

    createEmojiNavButton("\u232B", false) {
      currentInputConnection?.deleteSurroundingText(1, 0)
    }

    updateEmojiNavState()
  }

  private fun setupEmojiSwipeDetection() {
    emojiSwipeDetector =
      GestureDetectorCompat(
        this,
        object : android.view.GestureDetector.SimpleOnGestureListener() {
          override fun onDown(e: MotionEvent): Boolean = true

          override fun onFling(
            e1: MotionEvent?,
            e2: MotionEvent,
            velocityX: Float,
            velocityY: Float,
          ): Boolean {
            val start = e1 ?: return false
            val deltaX = e2.x - start.x
            val deltaY = e2.y - start.y

            if (abs(deltaX) < dpInt(42f) || abs(deltaX) <= abs(deltaY) * 1.35f) {
              return false
            }

            if (abs(velocityX) < 320f || abs(velocityX) < abs(velocityY)) {
              return false
            }

            return if (deltaX < 0f) {
              moveEmojiCategory(1)
            } else {
              moveEmojiCategory(-1)
            }
          }
        },
      )

    listOf<View>(emojiPanel, emojiScroll, emojiGrid).forEach { target ->
      target.setOnTouchListener { _, event ->
        emojiSwipeDetector.onTouchEvent(event)
        false
      }
    }
  }

  private fun createEmojiNavButton(
    label: String,
    isTextButton: Boolean,
    onClick: () -> Unit,
  ) {
    val button =
      TextView(this).apply {
        text = label
        gravity = Gravity.CENTER
        setTextColor(ContextCompat.getColor(context, R.color.chatmen_keyboard_text))
        textSize = if (isTextButton) 15f else 19f
        typeface = android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.NORMAL)
        layoutParams =
          LinearLayout.LayoutParams(0, dpInt(36f), 1f).apply {
            marginStart = dpInt(1f)
            marginEnd = dpInt(1f)
          }
        setOnClickListener { view ->
          performKeyHaptic(view)
          onClick()
        }
      }

    emojiNavRow.addView(button)
  }

  private fun updateEmojiNavState() {
    for (index in 0 until emojiNavRow.childCount) {
      val child = emojiNavRow.getChildAt(index) as? TextView ?: continue
      val label = child.text?.toString().orEmpty()
      val isSelected = EmojiCategory.entries.any { it.icon == label && it == emojiCategory }

      child.alpha = if (isSelected) 1f else 0.72f
      child.setTextColor(
        ContextCompat.getColor(
          this,
          if (isSelected) R.color.chatmen_keyboard_text else R.color.chatmen_keyboard_muted,
        ),
      )
    }
  }

  private fun renderEmojiGrid() {
    emojiGrid.removeAllViews()
    emojiGrid.columnCount = 8

    val emojis =
      supportedEmojis(
        when (emojiCategory) {
        EmojiCategory.RECENT -> recentEmojis
        EmojiCategory.SMILEYS -> SMILEYS
        EmojiCategory.ANIMALS -> ANIMALS
        EmojiCategory.FOOD -> FOOD
        EmojiCategory.TRAVEL -> TRAVEL
        EmojiCategory.ACTIVITIES -> ACTIVITIES
        EmojiCategory.OBJECTS -> OBJECTS
        EmojiCategory.SYMBOLS -> SYMBOLS
        },
      )

    emojiScroll.post { emojiScroll.scrollTo(0, 0) }

    emojis.forEach { emoji ->
      val cell =
        TextView(this).apply {
          text = emoji
          gravity = Gravity.CENTER
          textSize = 27f
          alpha = 1f
          background = null
          includeFontPadding = false
          setTextColor(ContextCompat.getColor(context, R.color.chatmen_keyboard_text))
          setLayerType(View.LAYER_TYPE_SOFTWARE, null)
          setShadowLayer(
            dp(1.8f),
            0f,
            0f,
            ContextCompat.getColor(context, R.color.chatmen_keyboard_emoji_shadow),
          )
          layoutParams =
            GridLayout.LayoutParams().apply {
              width = 0
              height = dpInt(42f)
              rowSpec = GridLayout.spec(GridLayout.UNDEFINED, 1f)
              columnSpec = GridLayout.spec(GridLayout.UNDEFINED, 1f)
              setMargins(dpInt(1f), dpInt(1f), dpInt(1f), dpInt(1f))
            }
          setOnTouchListener { view, event ->
            // Touch-down rather than click, so an emoji cell answers the finger
            // at the same moment a letter key does.
            if (event.actionMasked == MotionEvent.ACTION_DOWN) {
              performKeyHaptic(view)
            }
            emojiSwipeDetector.onTouchEvent(event)
            false
          }
          setOnClickListener { commitEmoji(emoji) }
        }

      emojiGrid.addView(cell)
    }
  }

  private fun commitEmoji(emoji: String) {
    if (!ChatmenKeyboardPreferences.isChatmenAccessEnabled(this)) {
      return
    }
    currentInputConnection?.commitText(emoji, 1)
    recentEmojis.remove(emoji)
    recentEmojis.add(0, emoji)

    if (recentEmojis.size > 32) {
      recentEmojis.removeAt(recentEmojis.lastIndex)
    }

    if (emojiCategory == EmojiCategory.RECENT) {
      renderEmojiGrid()
    }
  }

  private fun moveEmojiCategory(direction: Int): Boolean {
    val categories = EmojiCategory.entries
    val currentIndex = categories.indexOf(emojiCategory)
    if (currentIndex == -1) {
      return false
    }

    val nextIndex = (currentIndex + direction).coerceIn(0, categories.lastIndex)
    if (nextIndex == currentIndex) {
      return false
    }

    return changeEmojiCategory(categories[nextIndex], direction)
  }

  private fun changeEmojiCategory(
    nextCategory: EmojiCategory,
    directionHint: Int? = null,
  ): Boolean {
    if (nextCategory == emojiCategory) {
      return false
    }

    val categories = EmojiCategory.entries
    val currentIndex = categories.indexOf(emojiCategory)
    val nextIndex = categories.indexOf(nextCategory)
    emojiCategory = nextCategory
    updateEmojiNavState()

    val direction =
      directionHint
        ?: when {
          currentIndex == -1 || nextIndex == -1 || nextIndex == currentIndex -> 1
          nextIndex > currentIndex -> 1
          else -> -1
        }

    animateEmojiCategoryTransition(direction)
    return true
  }

  private fun animateEmojiCategoryTransition(direction: Int) {
    if (!::emojiScroll.isInitialized || emojiScroll.width <= 0) {
      renderEmojiGrid()
      updateEmojiNavState()
      return
    }

    val normalizedDirection = direction.coerceIn(-1, 1).takeIf { it != 0 } ?: 1
    val shiftDistance =
      (emojiScroll.width * 0.12f)
        .coerceIn(dp(18f), dp(34f))

    emojiScroll.animate().cancel()
    emojiScroll.alpha = 1f
    emojiScroll.translationX = 0f
    emojiScroll
      .animate()
      .alpha(0f)
      .translationX((-normalizedDirection * shiftDistance))
      .setDuration(90L)
      .withEndAction {
        renderEmojiGrid()
        updateEmojiNavState()
        emojiScroll.translationX = normalizedDirection * shiftDistance
        emojiScroll.alpha = 0f
        emojiScroll
          .animate()
          .alpha(1f)
          .translationX(0f)
          .setDuration(190L)
          .setInterpolator(DecelerateInterpolator())
          .start()
      }.start()
  }

  private fun supportedEmojis(source: List<String>): List<String> {
    return source.filter { emojiGlyphPaint.hasGlyph(it) }
  }

  private fun normalizeKeyboardRows(
    keyboard: Keyboard,
    targetWidth: Int,
    layoutResId: Int,
  ) {
    when (layoutResId) {
      R.xml.chatmen_qwerty -> if (normalizeQwertyRows(keyboard, targetWidth)) return
      R.xml.chatmen_qwerty_hebrew -> if (normalizeHebrewRows(keyboard, targetWidth)) return
      R.xml.chatmen_symbols -> if (normalizePrimarySymbolsRows(keyboard, targetWidth)) return
      R.xml.chatmen_symbols_alt -> if (normalizeAltSymbolsRows(keyboard, targetWidth)) return
    }

    val availableWidth = targetWidth.coerceAtLeast(1)
    val horizontalInset = dpInt(1f)
    val usableWidth = (availableWidth - (horizontalInset * 2)).coerceAtLeast(1)

    keyboard.keys
      .groupBy { it.y }
      .values
      .forEach { row ->
        val sorted = row.sortedBy { it.x }
        if (sorted.isEmpty()) {
          return@forEach
        }

        val rowStart = sorted.first().x
        val rowEnd = sorted.maxOf { it.x + it.width }
        val rowWidth = rowEnd - rowStart
        if (rowWidth <= 0) {
          return@forEach
        }

        val scale = usableWidth.toFloat() / rowWidth.toFloat()

        sorted.forEachIndexed { index, key ->
          val originalLeft = key.x - rowStart
          val originalRight = originalLeft + key.width
          val scaledLeft = horizontalInset + (originalLeft * scale).roundToInt()
          val scaledRight =
            if (index == sorted.lastIndex) {
              availableWidth - horizontalInset
            } else {
              horizontalInset + (originalRight * scale).roundToInt()
            }

          key.x = scaledLeft
          key.width = (scaledRight - scaledLeft).coerceAtLeast(1)
        }
      }
  }

  private fun normalizeQwertyRows(
    keyboard: Keyboard,
    targetWidth: Int,
  ): Boolean {
    val rows =
      keyboard.keys
        .groupBy { it.y }
        .toSortedMap()
        .values
        .map { it.sortedBy { key -> key.x } }

    if (rows.size < 4) {
      return false
    }

    val availableWidth = targetWidth.coerceAtLeast(1)
    val outerInset = 0
    val left = outerInset
    val right = availableWidth
    val gap = dpInt(4f)

    val row1 = rows[0].filterNot(::isSpacerKey)
    val row2All = rows[1]
    val row2 = row2All.filterNot(::isSpacerKey)
    val row3 = rows[2].filterNot(::isSpacerKey)
    val row4 = rows[3].filterNot(::isSpacerKey)

    if (row1.size != 10 || row2.size != 9 || row3.size != 9 || row4.size != BOTTOM_ROW_KEY_COUNT) {
      return false
    }

    layoutEqualRow(row1, left, right, gap)
    val letterWidth = row1.firstOrNull()?.width ?: return false

    layoutCenteredExplicitWidthRow(
      row2,
      left,
      right,
      gap,
      List(row2.size) { letterWidth },
    )
    layoutSpacerKeys(row2All.filter(::isSpacerKey), left, right)

    layoutWeightedRow(
      row3,
      left,
      right,
      gap,
      listOf(1.38f) + List(7) { 1f } + listOf(1.38f),
    )

    layoutWeightedRow(
      row4,
      left,
      right,
      gap,
      BOTTOM_ROW_WEIGHTS,
    )
    return true
  }

  private fun normalizePrimarySymbolsRows(
    keyboard: Keyboard,
    targetWidth: Int,
  ): Boolean {
    val rows =
      keyboard.keys
        .groupBy { it.y }
        .toSortedMap()
        .values
        .map { it.sortedBy { key -> key.x } }

    if (rows.size < 4) {
      return false
    }

    val availableWidth = targetWidth.coerceAtLeast(1)
    val left = 0
    val right = availableWidth
    val gap = dpInt(4f)

    val row1 = rows[0].filterNot(::isSpacerKey)
    val row2All = rows[1]
    val row2 = row2All.filterNot(::isSpacerKey)
    val row3 = rows[2].filterNot(::isSpacerKey)
    val row4 = rows[3].filterNot(::isSpacerKey)

    if (row1.size != 10 || row2.size != 9 || row3.size != 9 || row4.size != BOTTOM_ROW_KEY_COUNT) {
      return false
    }

    layoutEqualRow(row1, left, right, gap)
    val keyWidth = row1.firstOrNull()?.width ?: return false

    layoutCenteredExplicitWidthRow(
      row2,
      left,
      right,
      gap,
      List(row2.size) { keyWidth },
    )
    layoutSpacerKeys(row2All.filter(::isSpacerKey), left, right)

    layoutWeightedRow(
      row3,
      left,
      right,
      gap,
      listOf(1.38f) + List(7) { 1f } + listOf(1.38f),
    )

    layoutWeightedRow(
      row4,
      left,
      right,
      gap,
      BOTTOM_ROW_WEIGHTS,
    )
    return true
  }

  private fun normalizeHebrewRows(
    keyboard: Keyboard,
    targetWidth: Int,
  ): Boolean {
    val rows =
      keyboard.keys
        .groupBy { it.y }
        .toSortedMap()
        .values
        .map { it.sortedBy { key -> key.x } }

    if (rows.size < 4) {
      return false
    }

    val availableWidth = targetWidth.coerceAtLeast(1)
    val left = 0
    val right = availableWidth
    val gap = dpInt(4f)

    val row1 = rows[0].filterNot(::isSpacerKey)
    val row2 = rows[1].filterNot(::isSpacerKey)
    val row3 = rows[2].filterNot(::isSpacerKey)
    val row4 = rows[3].filterNot(::isSpacerKey)

    if (row1.size != 9 || row2.size != 10 || row3.size != 9 || row4.size != BOTTOM_ROW_KEY_COUNT) {
      return false
    }

    layoutWeightedRow(
      row1,
      left,
      right,
      gap,
      List(8) { 1f } + listOf(1.15f),
    )
    val letterWidth = row1.firstOrNull()?.width ?: return false

    layoutEqualRow(row2, left, right, gap)

    layoutCenteredExplicitWidthRow(
      row3,
      left,
      right,
      gap,
      List(row3.size) { letterWidth },
    )

    layoutWeightedRow(
      row4,
      left,
      right,
      gap,
      BOTTOM_ROW_WEIGHTS,
    )
    return true
  }

  private fun normalizeAltSymbolsRows(
    keyboard: Keyboard,
    targetWidth: Int,
  ): Boolean {
    val rows =
      keyboard.keys
        .groupBy { it.y }
        .toSortedMap()
        .values
        .map { it.sortedBy { key -> key.x } }

    if (rows.size < 4) {
      return false
    }

    val availableWidth = targetWidth.coerceAtLeast(1)
    val left = 0
    val right = availableWidth
    val gap = dpInt(4f)

    val row1 = rows[0].filterNot(::isSpacerKey)
    val row2 = rows[1].filterNot(::isSpacerKey)
    val row3 = rows[2].filterNot(::isSpacerKey)
    val row4 = rows[3].filterNot(::isSpacerKey)

    if (row1.size != 10 || row2.size != 10 || row3.size != 10 || row4.size != BOTTOM_ROW_KEY_COUNT) {
      return false
    }

    layoutEqualRow(row1, left, right, gap)
    val keyWidth = row1.firstOrNull()?.width ?: return false

    layoutEqualRow(row2, left, right, gap)
    layoutEqualRow(row3, left, right, gap)

    layoutWeightedRow(
      row4,
      left,
      right,
      gap,
      BOTTOM_ROW_WEIGHTS,
    )
    return true
  }

  private fun layoutEqualRow(
    keys: List<Keyboard.Key>,
    left: Int,
    right: Int,
    gap: Int,
  ) {
    val contentWidth = (right - left) - gap * (keys.size - 1)
    val baseWidth = contentWidth / keys.size
    var remainder = contentWidth % keys.size
    var cursor = left

    keys.forEach { key ->
      val width = baseWidth + if (remainder > 0) 1 else 0
      if (remainder > 0) {
        remainder -= 1
      }
      key.x = cursor
      key.width = width.coerceAtLeast(1)
      cursor += key.width + gap
    }
  }

  private fun layoutFixedWidthRow(
    keys: List<Keyboard.Key>,
    left: Int,
    gap: Int,
    width: Int,
  ) {
    var cursor = left

    keys.forEach { key ->
      key.x = cursor
      key.width = width.coerceAtLeast(1)
      cursor += key.width + gap
    }
  }

  private fun layoutExplicitWidthRow(
    keys: List<Keyboard.Key>,
    left: Int,
    gap: Int,
    widths: List<Int>,
  ) {
    var cursor = left

    keys.forEachIndexed { index, key ->
      val width = widths.getOrElse(index) { widths.lastOrNull() ?: 1 }
      key.x = cursor
      key.width = width.coerceAtLeast(1)
      cursor += key.width + gap
    }
  }

  private fun layoutCenteredExplicitWidthRow(
    keys: List<Keyboard.Key>,
    left: Int,
    right: Int,
    gap: Int,
    widths: List<Int>,
  ) {
    val resolvedWidths =
      keys.mapIndexed { index, _ ->
        widths.getOrElse(index) { widths.lastOrNull() ?: 1 }.coerceAtLeast(1)
      }
    val contentWidth = resolvedWidths.sum() + gap * (keys.size - 1)
    var cursor = left + ((right - left - contentWidth) / 2).coerceAtLeast(0)

    keys.forEachIndexed { index, key ->
      val width = resolvedWidths[index]
      key.x = cursor
      key.width = width
      cursor += width + gap
    }
  }

  private fun layoutWeightedRow(
    keys: List<Keyboard.Key>,
    left: Int,
    right: Int,
    gap: Int,
    weights: List<Float>,
  ) {
    val normalizedWeights =
      List(keys.size) { index ->
        weights.getOrElse(index) { 1f }.coerceAtLeast(0.1f)
      }
    val totalWeight = normalizedWeights.sum().coerceAtLeast(0.1f)
    val contentWidth = (right - left) - gap * (keys.size - 1)
    var cursor = left
    var consumed = 0

    keys.forEachIndexed { index, key ->
      val width =
        if (index == keys.lastIndex) {
          contentWidth - consumed
        } else {
          ((contentWidth * (normalizedWeights[index] / totalWeight)).roundToInt()).coerceAtLeast(1)
        }
      key.x = cursor
      key.width = width.coerceAtLeast(1)
      cursor += key.width + gap
      consumed += key.width
    }
  }

  private fun layoutSpacerKeys(
    spacers: List<Keyboard.Key>,
    rowLeft: Int,
    rowRight: Int,
  ) {
    if (spacers.isEmpty()) {
      return
    }

    spacers.sortedBy { it.x }.forEachIndexed { index, key ->
      key.width = 0
      key.x = if (index == 0) rowLeft else rowRight
    }
  }

  private fun isSpacerKey(key: Keyboard.Key): Boolean {
    return key.codes.firstOrNull() == KEYCODE_SPACER
  }

  private fun dpInt(value: Float): Int {
    return (value * resources.displayMetrics.density).toInt()
  }

  private fun dp(value: Float): Float {
    return value * resources.displayMetrics.density
  }

  private fun emoji(vararg codePoints: Int): String {
    return String(codePoints, 0, codePoints.size)
  }

  private fun emojiRange(
    start: Int,
    endInclusive: Int,
  ): List<String> {
    return (start..endInclusive)
      .filter { Character.getType(it) != Character.UNASSIGNED.toInt() }
      .map { emoji(it) }
  }

  private val SMILEYS =
    (
      emojiRange(0x1F600, 0x1F64F) +
        emojiRange(0x1F910, 0x1F92F) +
        listOf(
          emoji(0x1F970), emoji(0x1F971), emoji(0x1F972), emoji(0x1F973), emoji(0x1F974), emoji(0x1F975), emoji(0x1F976), emoji(0x1F97A),
          emoji(0x1F60E), emoji(0x1F920), emoji(0x1F921), emoji(0x1F928), emoji(0x1F92B), emoji(0x1F92D), emoji(0x1F92E), emoji(0x1F92F),
        )
      ).distinct()

  private val ANIMALS =
    (
      emojiRange(0x1F400, 0x1F43E) +
        emojiRange(0x1F980, 0x1F9AE) +
        listOf(
          emoji(0x1F648), emoji(0x1F649), emoji(0x1F64A), emoji(0x1F54A), emoji(0x1FABF), emoji(0x1FACE), emoji(0x1FACF),
        )
      ).distinct()

  private val FOOD =
    (
      emojiRange(0x1F345, 0x1F37F) +
        emojiRange(0x1F950, 0x1F96F) +
        emojiRange(0x1FAD0, 0x1FAD9) +
        listOf(
          emoji(0x2615), emoji(0x1F375), emoji(0x1F376), emoji(0x1F377), emoji(0x1F378), emoji(0x1F379), emoji(0x1F37A), emoji(0x1F37B),
        )
      ).distinct()

  private val TRAVEL =
    (
      emojiRange(0x1F680, 0x1F6C5) +
        emojiRange(0x1F5FA, 0x1F5FF) +
        emojiRange(0x1F3D4, 0x1F3F0) +
        listOf(
          emoji(0x1F30D), emoji(0x1F30E), emoji(0x1F30F), emoji(0x26FA), emoji(0x2708), emoji(0x1F6F3), emoji(0x1F6F4), emoji(0x1F6F5),
          emoji(0x1F6EB), emoji(0x1F6EC), emoji(0x1F6A2), emoji(0x1F6A4), emoji(0x1F6B2), emoji(0x1F3D5), emoji(0x1F3D6), emoji(0x1F3DC),
        )
      ).distinct()

  private val ACTIVITIES =
    (
      emojiRange(0x1F380, 0x1F3CF) +
        listOf(
          emoji(0x26BD), emoji(0x26BE), emoji(0x26F3), emoji(0x26F8), emoji(0x1F93F), emoji(0x1F94A), emoji(0x1F94B), emoji(0x1F94C),
          emoji(0x1F94D), emoji(0x1F94E), emoji(0x1F94F), emoji(0x1F3AE), emoji(0x1F579), emoji(0x1F3AF), emoji(0x1F3B0), emoji(0x1F3B2),
        )
      ).distinct()

  private val OBJECTS =
    (
      emojiRange(0x1F4A1, 0x1F4FF) +
        emojiRange(0x1F9F0, 0x1F9FF) +
        listOf(
          emoji(0x2328), emoji(0x1F5A5), emoji(0x1F5A8), emoji(0x1F5B1), emoji(0x1F39E), emoji(0x1F399), emoji(0x1F4BF), emoji(0x1F4C0),
          emoji(0x1F58A), emoji(0x1F58B), emoji(0x1F58C), emoji(0x1F4CC), emoji(0x1F4CD), emoji(0x2702), emoji(0x1F9F8), emoji(0x1FAA5),
        )
      ).distinct()

  private val SYMBOLS =
    (
      listOf(
        emoji(0x2600), emoji(0x2601), emoji(0x2602), emoji(0x2603), emoji(0x2604), emoji(0x260E), emoji(0x2611), emoji(0x2614),
        emoji(0x2615), emoji(0x2618), emoji(0x261D), emoji(0x2620), emoji(0x2622), emoji(0x2623), emoji(0x2626), emoji(0x262A),
        emoji(0x262E), emoji(0x262F), emoji(0x2638), emoji(0x2639), emoji(0x263A), emoji(0x2640), emoji(0x2642), emoji(0x2648),
        emoji(0x2649), emoji(0x264A), emoji(0x264B), emoji(0x264C), emoji(0x264D), emoji(0x264E), emoji(0x264F), emoji(0x2650),
        emoji(0x2651), emoji(0x2652), emoji(0x2653), emoji(0x2660), emoji(0x2663), emoji(0x2665), emoji(0x2666), emoji(0x2668),
        emoji(0x267B), emoji(0x267E, 0xFE0F), emoji(0x267F), emoji(0x2693), emoji(0x2695), emoji(0x2696), emoji(0x2697), emoji(0x2699),
        emoji(0x26A0), emoji(0x26A1), emoji(0x26AA), emoji(0x26AB), emoji(0x26CE), emoji(0x2705), emoji(0x2714, 0xFE0F), emoji(0x2716, 0xFE0F),
        emoji(0x2728), emoji(0x2733), emoji(0x2734), emoji(0x2744), emoji(0x2747), emoji(0x2753), emoji(0x2754), emoji(0x2757),
        emoji(0x2763), emoji(0x2764, 0xFE0F), emoji(0x2795), emoji(0x2796), emoji(0x2797), emoji(0x27A1), emoji(0x27B0), emoji(0x27BF),
        emoji(0x2B05), emoji(0x2B06), emoji(0x2B07), emoji(0x2B1B), emoji(0x2B1C), emoji(0x2B50), emoji(0x2B55), emoji(0x3030),
        emoji(0x303D), emoji(0x3297), emoji(0x3299), emoji(0x1F4AF), emoji(0x1F300), emoji(0x1F301), emoji(0x1F320), emoji(0x1F4A2),
        emoji(0x1F4A5), emoji(0x1F4AB), emoji(0x1F512), emoji(0x1F513), emoji(0x1F514), emoji(0x1F516), emoji(0x1F525), emoji(0x1F5E3, 0xFE0F),
      )
      ).distinct()
}
