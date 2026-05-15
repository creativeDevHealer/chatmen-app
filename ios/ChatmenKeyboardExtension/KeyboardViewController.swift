import Photos
import UIKit
import UniformTypeIdentifiers

private let maxGeminiScreenshotBytes = 6 * 1024 * 1024
private let preferredGeminiScreenshotBytes = 2_400_000
// Higher resolution preserves Hebrew text glyphs and chat-bubble metadata that
// directly drives OCR and vibe-read quality. PNG is preferred because lossy
// JPEG compression creates ringing on the small text typical of chat screenshots.
private let preferredGeminiScreenshotDimension: CGFloat = 2048
private let fallbackGeminiScreenshotDimension: CGFloat = 1600
private let lowQualityGeminiScreenshotDimension: CGFloat = 1280
private let geminiRequestTimeout: TimeInterval = 60
private let geminiResourceTimeout: TimeInterval = 120
private let screenshotNotificationName = Notification.Name("UIApplicationUserDidTakeScreenshotNotification")
private let screenshotRecencyWindow: TimeInterval = 60
// QA 3.2: if the keyboard stays hidden longer than this, the next show is
// treated as a likely chat-switch (the user navigated away). Brief blink-outs
// within the same chat re-show before the timer fires and keep the cache.
private let hideInvalidationDelay: TimeInterval = 1.5
private let screenshotDetectedBannerText = "\u{2192} זוהה צילום מסך. הקישו להתחלה!"
private let chatmenAiRequiresSubscriptionNotice =
  "יש להתחבר עם מנוי פעיל באפליקיית Chatmen כדי להשתמש בתכונות הבינה המלאכותית במקלדת."
private let chatmenKeyboardAccessDeniedTitle = "מקלדת Chatmen זמינה למנויים בלבד"
private let chatmenKeyboardAccessDeniedBody =
  "התחברו והפעילו מנוי באפליקיית Chatmen, ואז חזרו למקלדת."

private enum KeyboardChrome {
  /// Key cap fill only (keyboard chrome stays transparent behind the extension).
  static let keyCapsFill = UIColor { traits in
    traits.userInterfaceStyle == .dark
      ? UIColor(white: 1.0, alpha: 0.20)
      : UIColor(red: 0.90, green: 0.90, blue: 0.93, alpha: 1)
  }

  static let keyCapsTitle = UIColor { traits in
    traits.userInterfaceStyle == .dark
      ? UIColor(white: 0.98, alpha: 1)
      : UIColor(red: 0.11, green: 0.11, blue: 0.12, alpha: 1)
  }

  static let spaceBarTitle = UIColor { traits in
    traits.userInterfaceStyle == .dark
      ? UIColor(white: 0.86, alpha: 1)
      : UIColor(white: 0.35, alpha: 1)
  }

  static let emojiCategorySelected = UIColor { traits in
    traits.userInterfaceStyle == .dark
      ? UIColor(white: 1.0, alpha: 0.28)
      : UIColor(white: 0.0, alpha: 0.14)
  }

  static let emojiCategoryUnselected = UIColor { traits in
    traits.userInterfaceStyle == .dark
      ? UIColor(white: 1.0, alpha: 0.12)
      : UIColor(white: 0.0, alpha: 0.07)
  }

  static let suggestionCardFill = UIColor { traits in
    traits.userInterfaceStyle == .dark
      ? UIColor(red: 0.17, green: 0.16, blue: 0.18, alpha: 1)
      : UIColor(white: 1.0, alpha: 0.94)
  }

  static let brandAccent = UIColor(red: 0.95, green: 0.36, blue: 0.34, alpha: 1)
}

private enum ChatmenKeyboardLanguage: String {
  case english = "en"
  case hebrew = "he"

  var displayTitle: String {
    switch self {
    case .english:
      return "EN"
    case .hebrew:
      return "\u{05E2}\u{05D1}"
    }
  }

  var alphaModeTitle: String {
    switch self {
    case .english:
      return "ABC"
    case .hebrew:
      return "\u{05E2}\u{05D1}"
    }
  }
}

private enum ChatmenKeyboardMode {
  case alpha
  case symbols
  case symbolsAlt
  case emoji
}

private enum ChatmenEmojiCategory: CaseIterable {
  case recent
  case smileys
  case animals
  case food
  case travel
  case activities
  case objects
  case symbols

  var icon: String {
    switch self {
    case .recent: return "🕘"
    case .smileys: return "🙂"
    case .animals: return "🐻"
    case .food: return "🍔"
    case .travel: return "🚗"
    case .activities: return "🏆"
    case .objects: return "💡"
    case .symbols: return "✨"
    }
  }
}

private struct ChatmenSuggestionResult {
  let isRelevant: Bool
  let message: String
  let options: [String]
}

private struct ChatmenScreenshotCandidate {
  let localIdentifier: String
  let createdAt: Date
}

private struct ChatmenScreenshotPayload {
  let base64: String
  let mimeType: String
}

private enum ChatmenAssistantState: Equatable {
  case hidden
  case loading(String)
  case notice(String)
  case suggestions([String])
}

private final class GradientWaveLabel: UIView {
  private let fallbackLabel = UILabel()
  private let gradientHostView = UIView()
  private let gradientLayer = CAGradientLayer()
  private let maskLabel = UILabel()
  private var displayLink: CADisplayLink?
  private var animationStartTime: CFTimeInterval = 0

  var text: String? {
    get { fallbackLabel.text }
    set {
      fallbackLabel.text = newValue
      maskLabel.text = newValue
      accessibilityLabel = newValue
      setNeedsLayout()
      updateAnimationState()
    }
  }

  var font: UIFont {
    get { fallbackLabel.font }
    set {
      fallbackLabel.font = newValue
      maskLabel.font = newValue
      setNeedsLayout()
    }
  }

  var minimumScaleFactor: CGFloat {
    get { fallbackLabel.minimumScaleFactor }
    set {
      fallbackLabel.minimumScaleFactor = newValue
      maskLabel.minimumScaleFactor = newValue
    }
  }

  var textAlignment: NSTextAlignment {
    get { fallbackLabel.textAlignment }
    set {
      fallbackLabel.textAlignment = newValue
      maskLabel.textAlignment = newValue
    }
  }

  override var isHidden: Bool {
    didSet {
      updateAnimationState()
    }
  }

  override init(frame: CGRect) {
    super.init(frame: frame)

    semanticContentAttribute = .forceRightToLeft
    isUserInteractionEnabled = false

    fallbackLabel.textColor = .label
    fallbackLabel.numberOfLines = 1
    fallbackLabel.adjustsFontSizeToFitWidth = true
    fallbackLabel.minimumScaleFactor = 0.72
    fallbackLabel.lineBreakMode = .byTruncatingTail
    fallbackLabel.layer.contentsScale = UIScreen.main.scale
    fallbackLabel.backgroundColor = .clear
    fallbackLabel.semanticContentAttribute = .forceRightToLeft

    gradientHostView.isUserInteractionEnabled = false
    gradientHostView.backgroundColor = .clear

    gradientLayer.locations = [0, 0.3, 0.39, 0.46, 0.5, 0.54, 0.61, 0.7, 1].map {
      NSNumber(value: $0)
    }
    gradientLayer.startPoint = CGPoint(x: 0, y: 0.5)
    gradientLayer.endPoint = CGPoint(x: 1, y: 0.5)

    applyWavePalette()

    maskLabel.textColor = .white
    maskLabel.backgroundColor = .clear
    maskLabel.numberOfLines = 1
    maskLabel.adjustsFontSizeToFitWidth = true
    maskLabel.minimumScaleFactor = 0.72
    maskLabel.lineBreakMode = .byTruncatingTail
    maskLabel.layer.contentsScale = UIScreen.main.scale
    maskLabel.semanticContentAttribute = .forceRightToLeft

    addSubview(fallbackLabel)
    addSubview(gradientHostView)
    gradientHostView.layer.addSublayer(gradientLayer)
    gradientHostView.mask = maskLabel
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
  }

  private func applyWavePalette() {
    fallbackLabel.textColor = .label

    switch traitCollection.userInterfaceStyle {
    case .dark:
      gradientLayer.colors = [
        UIColor.white.cgColor,
        UIColor.white.cgColor,
        UIColor(red: 1, green: 0.87, blue: 0.85, alpha: 1).cgColor,
        UIColor(red: 1, green: 0.68, blue: 0.63, alpha: 1).cgColor,
        UIColor(red: 1, green: 0.37, blue: 0.34, alpha: 1).cgColor,
        UIColor(red: 1, green: 0.68, blue: 0.63, alpha: 1).cgColor,
        UIColor(red: 1, green: 0.87, blue: 0.85, alpha: 1).cgColor,
        UIColor.white.cgColor,
        UIColor.white.cgColor,
      ]
    default:
      let ink = UIColor(red: 0.23, green: 0.23, blue: 0.24, alpha: 1).cgColor
      let mid = UIColor(red: 0.36, green: 0.36, blue: 0.38, alpha: 1).cgColor
      let coral = UIColor(red: 0.95, green: 0.36, blue: 0.34, alpha: 1).cgColor
      gradientLayer.colors = [
        ink, ink, ink,
        mid,
        coral,
        mid,
        ink, ink, ink,
      ]
    }
  }

  override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
    super.traitCollectionDidChange(previousTraitCollection)
    guard traitCollection.hasDifferentColorAppearance(comparedTo: previousTraitCollection) else {
      return
    }
    applyWavePalette()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    updateAnimationState()
  }

  override func layoutSubviews() {
    super.layoutSubviews()

    CATransaction.begin()
    CATransaction.setDisableActions(true)
    fallbackLabel.frame = bounds
    gradientHostView.frame = bounds
    let span = max(bounds.width, 1) * 2.2
    gradientLayer.frame = CGRect(x: -span, y: 0, width: span * 2, height: max(bounds.height, 1))
    maskLabel.frame = gradientHostView.bounds
    CATransaction.commit()

    updateAnimationState()
  }

  func startWaveAnimation() {
    guard displayLink == nil, bounds.width > 0, window != nil, !(text?.isEmpty ?? true), !isHidden else {
      return
    }

    animationStartTime = CACurrentMediaTime()
    let link = CADisplayLink(target: self, selector: #selector(handleDisplayLink))
    link.add(to: .main, forMode: .common)
    displayLink = link
  }

  func stopWaveAnimation() {
    displayLink?.invalidate()
    displayLink = nil

    CATransaction.begin()
    CATransaction.setDisableActions(true)
    gradientLayer.transform = CATransform3DIdentity
    CATransaction.commit()
  }

  private func updateAnimationState() {
    if window != nil, !isHidden, !(text?.isEmpty ?? true), bounds.width > 0 {
      startWaveAnimation()
    } else {
      stopWaveAnimation()
    }
  }

  @objc
  private func handleDisplayLink() {
    let duration: CFTimeInterval = 2.1
    let elapsed = CACurrentMediaTime() - animationStartTime
    let progress = CGFloat((elapsed.truncatingRemainder(dividingBy: duration)) / duration)
    let translateX = (-bounds.width * 0.9) + (bounds.width * 2 * progress)
    let translateY = sin(progress * (.pi * 2)) * 0.7

    CATransaction.begin()
    CATransaction.setDisableActions(true)
    gradientLayer.transform = CATransform3DMakeTranslation(translateX, translateY, 0)
    CATransaction.commit()
  }
}

private final class WeightedRowView: UIView {
  struct Item {
    let view: UIView
    let weight: CGFloat
  }

  var spacing: CGFloat = 6
  var contentInsets: UIEdgeInsets = .zero
  private var items: [Item] = []

  func setItems(_ items: [Item]) {
    self.items.forEach { $0.view.removeFromSuperview() }
    self.items = items
    items.forEach { addSubview($0.view) }
    setNeedsLayout()
  }

  override func layoutSubviews() {
    super.layoutSubviews()

    guard !items.isEmpty else { return }

    let totalWeight = items.reduce(CGFloat.zero) { $0 + max($1.weight, 0.0001) }
    let totalSpacing = CGFloat(max(items.count - 1, 0)) * spacing
    let usableWidth = max(bounds.width - contentInsets.left - contentInsets.right - totalSpacing, 1)
    let rowHeight = max(bounds.height - contentInsets.top - contentInsets.bottom, 1)

    var currentX = contentInsets.left

    for (index, item) in items.enumerated() {
      let width: CGFloat
      if index == items.count - 1 {
        width = max(bounds.width - contentInsets.right - currentX, 1)
      } else {
        width = max(round((usableWidth * item.weight) / totalWeight), 1)
      }

      item.view.frame = CGRect(
        x: currentX,
        y: contentInsets.top,
        width: width,
        height: rowHeight
      )
      currentX += width + spacing
    }
  }
}

@MainActor
final class KeyboardViewController: UIInputViewController, PHPhotoLibraryChangeObserver, UIScrollViewDelegate {
  private let appGroupIdentifier = "group.com.dply.chatmen.shared"
  private let activePersonaKey = "keyboard.activePersona"
  private let proxySupabaseUrlKey = "keyboard.proxySupabaseUrl"
  private let proxyAccessTokenKey = "keyboard.proxyAccessToken"
  private let proxyTokenExpiresAtKey = "keyboard.proxyTokenExpiresAt"
  private let proxyRefreshTokenKey = "keyboard.proxyRefreshToken"
  private let proxySupabaseAnonKeyKey = "keyboard.proxySupabaseAnonKey"
  private let lastUsedAtKey = "keyboard.lastUsedAt"
  private let hasFullAccessKey = "keyboard.hasFullAccess"
  private let lastSeenScreenshotIdentifierKey = "keyboard.lastSeenScreenshotIdentifier"
  // QA 3.2: stored independently of lastSeen so it only suppresses analysis on
  // explicit chat-switch, not on every keyboard reopen.
  private let consumedScreenshotIdentifierKey = "keyboard.consumedScreenshotIdentifier"
  // QA 3.2 cross-app: persisted alongside the in-memory stamp so that an
  // extension-process restart between host apps (Telegram → WhatsApp etc.)
  // doesn't lose the session signature and let a stale candidate sneak through.
  private let screenshotCapturedSessionIdKey = "keyboard.screenshotCapturedSessionId"
  private let keyboardLanguageKey = "keyboard.language"
  private let chatmenAccessGrantedKey = "keyboard.chatmenAccessGranted"

  private let rootStack = UIStackView()
  private let accessGateStack = UIStackView()
  private let backgroundBlurView = UIVisualEffectView(effect: nil)
  private let topBar = UIStackView()
  private let brandButton = UIButton(type: .custom)
  private let topBarCenterContainer = UIView()
  private let titleLabel = UILabel()
  private let screenshotBannerLabel = GradientWaveLabel()
  private let composeButton = UIButton(type: .system)

  private let assistantContainer = UIView()
  private let assistantScrollView = UIScrollView()
  private let assistantStack = UIStackView()
  private let assistantScrollHintView: UIImageView = {
    let configuration = UIImage.SymbolConfiguration(pointSize: 14, weight: .semibold)
    let image = UIImage(systemName: "chevron.down", withConfiguration: configuration)
    let view = UIImageView(image: image)
    view.tintColor = UIColor.label.withAlphaComponent(0.55)
    view.translatesAutoresizingMaskIntoConstraints = false
    view.alpha = 0
    view.isUserInteractionEnabled = false
    return view
  }()
  private lazy var assistantFadeMaskLayer: CAGradientLayer = {
    let layer = CAGradientLayer()
    layer.colors = [
      UIColor.white.cgColor,
      UIColor.white.cgColor,
      UIColor.white.withAlphaComponent(0).cgColor,
    ]
    // Fade starts at 72% — much more aggressive than the previous 86%, so the
    // last visible card visibly dissolves into the keyboard surface.
    layer.locations = [0.0, 0.72, 1.0]
    layer.startPoint = CGPoint(x: 0.5, y: 0)
    layer.endPoint = CGPoint(x: 0.5, y: 1)
    return layer
  }()

  private let keyboardContainer = UIStackView()
  private let rowOne = WeightedRowView()
  private let rowTwo = WeightedRowView()
  private let rowThree = WeightedRowView()
  private let rowFour = WeightedRowView()

  private let emojiContainer = UIStackView()
  private let emojiScrollView = UIScrollView()
  private let emojiContent = UIStackView()
  private let emojiNavRow = WeightedRowView()

  private var keyboardMode: ChatmenKeyboardMode = .alpha
  private var keyboardLanguage: ChatmenKeyboardLanguage = .english
  private var shifted = false
  private var emojiCategory: ChatmenEmojiCategory = .smileys
  private var recentEmojis: [String] = []
  private var assistantState: ChatmenAssistantState = .hidden
  private var assistantHeaderText: String?
  private var suggestionTask: Task<Void, Never>?
  private var cachedRequestSignature: String?
  private var cachedSuggestions: [String] = []
  private var cachedNotice: String?
  private var cachedNoticeTitle: String?
  private var activePersonaLabel: String?
  private var latestScreenshotCandidate: ChatmenScreenshotCandidate?
  private var lastScreenshotNotificationAt: Date?
  private var screenshotObserver: NSObjectProtocol?
  private var screenshotRefreshTimer: Timer?
  private var pendingDetectedScreenshotIdentifier: String?
  private var suppressDetectedBanner = false
  // QA 3.2: UUID of the host-app input field (textDocumentProxy.documentIdentifier)
  // when the current screenshot candidate was first promoted. Compared against
  // the live document id on each viewDidAppear; a mismatch means the user has
  // navigated to a different chat and we drop the candidate before it can be
  // analyzed in the wrong context.
  private var currentInputSessionId: UUID?
  private var screenshotCapturedSessionId: UUID?
  // QA 3.2: pending invalidation triggered when the keyboard stays hidden
  // longer than HIDE_INVALIDATION_DELAY. Cancelled if the keyboard
  // reappears in time (brief blink-out within the same chat).
  private var hideInvalidationWorkItem: DispatchWorkItem?
  private lazy var geminiSession: URLSession = {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.timeoutIntervalForRequest = geminiRequestTimeout
    configuration.timeoutIntervalForResource = geminiResourceTimeout
    configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
    configuration.urlCache = nil
    configuration.waitsForConnectivity = true
    configuration.allowsExpensiveNetworkAccess = true
    configuration.allowsConstrainedNetworkAccess = true
    return URLSession(configuration: configuration)
  }()

  deinit {
    if let screenshotObserver {
      NotificationCenter.default.removeObserver(screenshotObserver)
    }
    PHPhotoLibrary.shared().unregisterChangeObserver(self)
    screenshotRefreshTimer?.invalidate()
    hideInvalidationWorkItem?.cancel()
  }

  override func viewDidLoad() {
    super.viewDidLoad()

    refreshKeyboardBackdropAppearance()
    setupRootLayout()
    setupTopBar()
    setupAssistantViews()
    setupKeyboardRows()
    setupEmojiViews()
    installEmojiSwipeRecognizers()
    installScreenshotObserver()
    installPhotoLibraryObserver()
    refreshSharedState()
    refreshLatestScreenshotCandidate(showOnlyIfRecent: true, allowSimulatorFallback: isRunningInSimulator)
    startScreenshotRefreshTimerIfNeeded()
    renderKeyboard()
    renderAssistant()
    markKeyboardAsUsed()
    refreshChatmenAccessGate()
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    cancelHideInvalidation()
    refreshSharedState()
    markKeyboardAsUsed()
    refreshKeyboardBackdropAppearance()
    startScreenshotRefreshTimerIfNeeded()
    invalidateScreenshotContextIfSessionChanged()
    refreshLatestScreenshotCandidate(showOnlyIfRecent: true, allowSimulatorFallback: isRunningInSimulator)
    refreshChatmenAccessGate()
  }

  private func cancelHideInvalidation() {
    hideInvalidationWorkItem?.cancel()
    hideInvalidationWorkItem = nil
  }

  private func scheduleHideInvalidation() {
    cancelHideInvalidation()
    let item = DispatchWorkItem { [weak self] in
      guard let self else { return }
      self.hideInvalidationWorkItem = nil
      self.invalidateScreenshotContextForExtendedHide()
    }
    hideInvalidationWorkItem = item
    DispatchQueue.main.asyncAfter(deadline: .now() + hideInvalidationDelay, execute: item)
  }

  private func invalidateScreenshotContextForExtendedHide() {
    if let consumedId = latestScreenshotCandidate?.localIdentifier {
      sharedDefaults?.set(consumedId, forKey: consumedScreenshotIdentifierKey)
    }
    dismissCurrentScreenshotContext()
    cachedRequestSignature = nil
    cachedSuggestions = []
    assistantState = .hidden
    assistantHeaderText = nil
    screenshotCapturedSessionId = nil
    sharedDefaults?.removeObject(forKey: screenshotCapturedSessionIdKey)
  }

  private var keyboardDocumentIdentifier: UUID? {
    if #available(iOS 14, *) {
      return textDocumentProxy.documentIdentifier
    }
    return nil
  }

  // QA 3.2: when the host app rebinds the keyboard to a different text field
  // (e.g. user navigated WhatsApp from Chat A's compose box to Chat B's),
  // documentIdentifier changes. If we still hold a screenshot stamped from the
  // previous session, drop it + cached results. Brief blink-outs that come
  // back to the same field have the same UUID and are no-ops here.
  private func invalidateScreenshotContextIfSessionChanged() {
    let newSessionId = keyboardDocumentIdentifier

    // Restore from persisted defaults if memory was wiped (e.g. extension
    // process was reloaded when switching from Telegram to WhatsApp).
    if screenshotCapturedSessionId == nil,
      let storedString = sharedDefaults?.string(forKey: screenshotCapturedSessionIdKey),
      let storedUUID = UUID(uuidString: storedString) {
      screenshotCapturedSessionId = storedUUID
    }

    if let stampedSessionId = screenshotCapturedSessionId,
      let newSessionId,
      stampedSessionId != newSessionId {
      // Only mark a specific photo as consumed if we actually have one in
      // memory. lastSeenScreenshotIdentifierKey can already be the user's
      // brand-new screenshot (the photo library observer updates it as soon
      // as a fresh shot lands) — stamping that would suppress detection.
      if let consumedId = latestScreenshotCandidate?.localIdentifier {
        sharedDefaults?.set(consumedId, forKey: consumedScreenshotIdentifierKey)
      }
      dismissCurrentScreenshotContext()
      cachedRequestSignature = nil
      cachedSuggestions = []
      assistantState = .hidden
      assistantHeaderText = nil
      screenshotCapturedSessionId = nil
      sharedDefaults?.removeObject(forKey: screenshotCapturedSessionIdKey)
    } else if screenshotCapturedSessionId == nil,
      latestScreenshotCandidate != nil,
      let newSessionId {
      // Backfill: viewDidLoad's refresh may have set a candidate before we had
      // a session id to stamp. Treat the first session we observe as the one
      // that owns the candidate; future viewDidAppears can then detect a real
      // chat switch.
      screenshotCapturedSessionId = newSessionId
      sharedDefaults?.set(newSessionId.uuidString, forKey: screenshotCapturedSessionIdKey)
    }

    currentInputSessionId = newSessionId
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    refreshKeyboardBackdropAppearance()
    if assistantContainer.bounds != assistantFadeMaskLayer.frame {
      CATransaction.begin()
      CATransaction.setDisableActions(true)
      assistantFadeMaskLayer.frame = assistantContainer.bounds
      CATransaction.commit()
    }
  }

  override func textDidChange(_ textInput: UITextInput?) {
    super.textDidChange(textInput)
    refreshSharedState()
    markKeyboardAsUsed()
    refreshChatmenAccessGate()
  }

  override func viewWillDisappear(_ animated: Bool) {
    super.viewWillDisappear(animated)
    suggestionTask?.cancel()
    screenshotRefreshTimer?.invalidate()
    screenshotRefreshTimer = nil
    scheduleHideInvalidation()
  }

  override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
    super.traitCollectionDidChange(previousTraitCollection)
    guard let previousTraitCollection,
      traitCollection.hasDifferentColorAppearance(comparedTo: previousTraitCollection)
    else {
      return
    }
    refreshKeyboardBackdropAppearance()
    renderKeyboard()
    renderAssistant()
    updateTopLabel()
    refreshChatmenAccessGate()
  }

  private func setupRootLayout() {
    backgroundBlurView.translatesAutoresizingMaskIntoConstraints = false
    backgroundBlurView.clipsToBounds = true
    backgroundBlurView.alpha = 1
    backgroundBlurView.isUserInteractionEnabled = false
    backgroundBlurView.contentView.backgroundColor = .clear
    view.addSubview(backgroundBlurView)

    rootStack.axis = .vertical
    rootStack.spacing = 8
    rootStack.backgroundColor = .clear
    rootStack.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(rootStack)

    NSLayoutConstraint.activate([
      backgroundBlurView.topAnchor.constraint(equalTo: view.topAnchor),
      backgroundBlurView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      backgroundBlurView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      backgroundBlurView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
      rootStack.topAnchor.constraint(equalTo: view.topAnchor, constant: 6),
      rootStack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 12),
      rootStack.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -12),
      rootStack.bottomAnchor.constraint(equalTo: view.bottomAnchor, constant: -6),
    ])

    setupChatmenAccessGate()
  }

  private func setupChatmenAccessGate() {
    accessGateStack.axis = .vertical
    accessGateStack.alignment = .fill
    accessGateStack.spacing = 16
    accessGateStack.isLayoutMarginsRelativeArrangement = true
    accessGateStack.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 24, leading: 16, bottom: 24, trailing: 16)
    accessGateStack.translatesAutoresizingMaskIntoConstraints = false
    accessGateStack.semanticContentAttribute = .forceRightToLeft
    accessGateStack.isHidden = true

    let gateTitle = UILabel()
    gateTitle.text = chatmenKeyboardAccessDeniedTitle
    gateTitle.textColor = .label
    gateTitle.font = .systemFont(ofSize: 17, weight: .semibold)
    gateTitle.numberOfLines = 0
    gateTitle.textAlignment = .center

    let gateBody = UILabel()
    gateBody.text = chatmenKeyboardAccessDeniedBody
    gateBody.textColor = .secondaryLabel
    gateBody.font = .systemFont(ofSize: 15, weight: .regular)
    gateBody.numberOfLines = 0
    gateBody.textAlignment = .center

    let openAppButton = UIButton(type: .custom)
    openAppButton.setTitle("הירשמו באפליקציה", for: .normal)
    openAppButton.setTitleColor(.white, for: .normal)
    openAppButton.titleLabel?.font = .systemFont(ofSize: 16, weight: .semibold)
    openAppButton.backgroundColor = KeyboardChrome.brandAccent
    openAppButton.layer.cornerRadius = 10
    openAppButton.clipsToBounds = true
    openAppButton.contentEdgeInsets = UIEdgeInsets(top: 10, left: 18, bottom: 10, right: 18)
    openAppButton.addTarget(self, action: #selector(handleOpenSubscribeFromGate), for: .touchUpInside)

    let switchImeButton = UIButton(type: .custom)
    switchImeButton.setTitle("החלפת מקלדת", for: .normal)
    switchImeButton.setTitleColor(.secondaryLabel, for: .normal)
    switchImeButton.titleLabel?.font = .systemFont(ofSize: 15, weight: .medium)
    switchImeButton.backgroundColor = .clear
    switchImeButton.contentEdgeInsets = UIEdgeInsets(top: 6, left: 12, bottom: 6, right: 12)
    switchImeButton.addTarget(self, action: #selector(handleSwitchKeyboardFromGate), for: .touchUpInside)

    accessGateStack.addArrangedSubview(gateTitle)
    accessGateStack.addArrangedSubview(gateBody)
    accessGateStack.addArrangedSubview(openAppButton)
    accessGateStack.addArrangedSubview(switchImeButton)

    view.addSubview(accessGateStack)
    NSLayoutConstraint.activate([
      accessGateStack.topAnchor.constraint(equalTo: view.topAnchor),
      accessGateStack.leadingAnchor.constraint(equalTo: view.leadingAnchor),
      accessGateStack.trailingAnchor.constraint(equalTo: view.trailingAnchor),
      accessGateStack.bottomAnchor.constraint(equalTo: view.bottomAnchor),
    ])
  }

  private var isChatmenAccessGranted: Bool {
    UserDefaults(suiteName: appGroupIdentifier)?.bool(forKey: chatmenAccessGrantedKey) ?? false
  }

  /// Kept under the legacy name so existing call sites don't drift; now reflects
  /// whether the keyboard has the Supabase proxy URL + credentials (access token
  /// OR refresh token + anon key) from the host app. The actual access token may
  /// be expired — `obtainProxyConfigForRequest` handles refresh on demand.
  private var isGeminiRuntimeConfigured: Bool {
    return loadProxyConfig() != nil
  }

  private func loadProxyConfig() -> ChatmenProxyConfig? {
    let defaults = UserDefaults(suiteName: appGroupIdentifier)
    let url = defaults?.string(forKey: proxySupabaseUrlKey)?
      .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    let token = defaults?.string(forKey: proxyAccessTokenKey)?
      .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    let expiresAt = defaults?.double(forKey: proxyTokenExpiresAtKey) ?? 0
    let refreshToken = defaults?.string(forKey: proxyRefreshTokenKey)?
      .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    let anonKey = defaults?.string(forKey: proxySupabaseAnonKeyKey)?
      .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""

    if url.isEmpty {
      return nil
    }

    // We need EITHER a usable access token OR enough to refresh one.
    // Without both an access token and a refresh path, there's nothing to do.
    if token.isEmpty && refreshToken.isEmpty {
      return nil
    }

    return ChatmenProxyConfig(
      supabaseUrl: url,
      accessToken: token,
      expiresAtMs: expiresAt,
      refreshToken: refreshToken,
      supabaseAnonKey: anonKey
    )
  }

  /// Returns a config with a usable access token, refreshing via Supabase's auth
  /// endpoint when the cached token is expired or missing. The keyboard owns
  /// this refresh because it cannot wake the host app; the new tokens are
  /// persisted back into shared UserDefaults so the host adopts them on next
  /// foreground (see `getProxyConfig` bridge consumed by session-context.tsx).
  private func obtainProxyConfigForRequest() async -> ChatmenProxyConfig? {
    guard let config = loadProxyConfig() else { return nil }
    if config.isAccessTokenUsable { return config }
    if !config.canRefresh { return nil }
    let appGroup = appGroupIdentifier
    return await TokenRefreshCoordinator.shared.refresh(
      config: config,
      session: geminiSession,
      persist: { refreshed in
        persistRefreshedProxyConfigToSharedDefaults(refreshed, appGroupIdentifier: appGroup)
      }
    )
  }

  private func refreshChatmenAccessGate() {
    let allowed = isChatmenAccessGranted
    accessGateStack.isHidden = allowed
    rootStack.isHidden = !allowed
  }

  @objc
  private func handleSwitchKeyboardFromGate() {
    advanceToNextInputMode()
  }

  @objc
  private func handleOpenSubscribeFromGate() {
    guard let url = URL(string: "chatmen://subscribe") else {
      return
    }
    openHostAppURL(url)
  }

  // Keyboard extensions cannot call UIApplication.shared.open directly (the
  // Swift-level API is annotated unavailable to extensions). Walk the responder
  // chain for UIApplication, then invoke the modern, non-deprecated selector
  // openURL:options:completionHandler: via runtime IMP — current iOS versions
  // explicitly refuse the deprecated openURL: with "BUG IN CLIENT OF UIKIT".
  // Requires RequestsOpenAccess=true in the extension Info.plist (already set).
  private func openHostAppURL(_ url: URL) {
    let selector = NSSelectorFromString("openURL:options:completionHandler:")
    typealias OpenURLFunction = @convention(c) (
      AnyObject, Selector, URL, NSDictionary, Any?
    ) -> Void

    var responder: UIResponder? = self
    while let current = responder {
      if let application = current as? UIApplication,
        let method = class_getInstanceMethod(type(of: application), selector) {
        let imp = method_getImplementation(method)
        let function = unsafeBitCast(imp, to: OpenURLFunction.self)
        function(application, selector, url, NSDictionary(), nil)
        return
      }
      responder = current.next
    }
  }

  private func setupTopBar() {
    topBar.axis = .horizontal
    topBar.alignment = .center
    topBar.spacing = 10
    topBar.semanticContentAttribute = .forceRightToLeft

    configureBrandButton(brandButton)
    brandButton.addTarget(self, action: #selector(handleBrandTap), for: .touchUpInside)

    topBarCenterContainer.translatesAutoresizingMaskIntoConstraints = false
    topBarCenterContainer.semanticContentAttribute = .forceRightToLeft
    topBarCenterContainer.isUserInteractionEnabled = false
    topBarCenterContainer.heightAnchor.constraint(equalToConstant: 34).isActive = true

    titleLabel.textColor = .label
    titleLabel.font = .systemFont(ofSize: 15, weight: .semibold)
    titleLabel.adjustsFontSizeToFitWidth = true
    titleLabel.minimumScaleFactor = 0.8
    titleLabel.textAlignment = .right
    titleLabel.numberOfLines = 1
    titleLabel.isHidden = true
    titleLabel.translatesAutoresizingMaskIntoConstraints = false

    screenshotBannerLabel.font = .systemFont(ofSize: 13, weight: .semibold)
    screenshotBannerLabel.minimumScaleFactor = 0.7
    screenshotBannerLabel.textAlignment = .right
    screenshotBannerLabel.isHidden = true
    screenshotBannerLabel.translatesAutoresizingMaskIntoConstraints = false

    topBarCenterContainer.addSubview(titleLabel)
    topBarCenterContainer.addSubview(screenshotBannerLabel)
    NSLayoutConstraint.activate([
      titleLabel.leadingAnchor.constraint(equalTo: topBarCenterContainer.leadingAnchor, constant: 2),
      titleLabel.trailingAnchor.constraint(equalTo: topBarCenterContainer.trailingAnchor, constant: -8),
      titleLabel.topAnchor.constraint(equalTo: topBarCenterContainer.topAnchor),
      titleLabel.bottomAnchor.constraint(equalTo: topBarCenterContainer.bottomAnchor),
      screenshotBannerLabel.leadingAnchor.constraint(equalTo: topBarCenterContainer.leadingAnchor, constant: 2),
      screenshotBannerLabel.trailingAnchor.constraint(equalTo: topBarCenterContainer.trailingAnchor, constant: -8),
      screenshotBannerLabel.topAnchor.constraint(equalTo: topBarCenterContainer.topAnchor),
      screenshotBannerLabel.bottomAnchor.constraint(equalTo: topBarCenterContainer.bottomAnchor),
    ])

    configureUtilityButton(composeButton, symbolName: "keyboard")
    composeButton.addTarget(self, action: #selector(handleComposeTap), for: .touchUpInside)
    // Hidden by default; only revealed while the assistant overlay is on
    // screen, where it serves as the way back to the typing keyboard.
    composeButton.isHidden = true

    topBar.addArrangedSubview(brandButton)
    topBar.addArrangedSubview(topBarCenterContainer)
    topBar.addArrangedSubview(composeButton)

    topBarCenterContainer.setContentHuggingPriority(.defaultLow, for: .horizontal)
    topBarCenterContainer.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)

    rootStack.addArrangedSubview(topBar)
  }

  private func setupAssistantViews() {
    assistantContainer.backgroundColor = .clear
    assistantContainer.isHidden = true
    // Soft fade-out at the bottom of the suggestions viewport — a clear
    // "more below" affordance before any user interaction.
    assistantContainer.layer.mask = assistantFadeMaskLayer

    assistantScrollView.showsVerticalScrollIndicator = true
    assistantScrollView.indicatorStyle = .white
    assistantScrollView.alwaysBounceVertical = true
    assistantScrollView.backgroundColor = .clear
    assistantScrollView.delegate = self
    assistantScrollView.translatesAutoresizingMaskIntoConstraints = false

    assistantStack.axis = .vertical
    assistantStack.spacing = 10
    assistantStack.translatesAutoresizingMaskIntoConstraints = false

    assistantContainer.addSubview(assistantScrollView)
    assistantScrollView.addSubview(assistantStack)
    assistantContainer.addSubview(assistantScrollHintView)
    NSLayoutConstraint.activate([
      assistantScrollHintView.centerXAnchor.constraint(equalTo: assistantContainer.centerXAnchor),
      assistantScrollHintView.bottomAnchor.constraint(equalTo: assistantContainer.bottomAnchor, constant: -8),
    ])
    startAssistantScrollHintBreathing()

    NSLayoutConstraint.activate([
      assistantScrollView.topAnchor.constraint(equalTo: assistantContainer.topAnchor),
      assistantScrollView.leadingAnchor.constraint(equalTo: assistantContainer.leadingAnchor),
      assistantScrollView.trailingAnchor.constraint(equalTo: assistantContainer.trailingAnchor),
      assistantScrollView.bottomAnchor.constraint(equalTo: assistantContainer.bottomAnchor),
      assistantScrollView.heightAnchor.constraint(equalToConstant: 228),

      assistantStack.topAnchor.constraint(equalTo: assistantScrollView.contentLayoutGuide.topAnchor),
      assistantStack.leadingAnchor.constraint(equalTo: assistantScrollView.contentLayoutGuide.leadingAnchor),
      assistantStack.trailingAnchor.constraint(equalTo: assistantScrollView.contentLayoutGuide.trailingAnchor),
      assistantStack.bottomAnchor.constraint(equalTo: assistantScrollView.contentLayoutGuide.bottomAnchor),
      assistantStack.widthAnchor.constraint(equalTo: assistantScrollView.frameLayoutGuide.widthAnchor),
    ])

    rootStack.addArrangedSubview(assistantContainer)
  }

  private func setupKeyboardRows() {
    keyboardContainer.axis = .vertical
    keyboardContainer.spacing = 6
    keyboardContainer.backgroundColor = .clear

    [rowOne, rowTwo, rowThree, rowFour].forEach { row in
      row.backgroundColor = .clear
      row.translatesAutoresizingMaskIntoConstraints = false
      row.heightAnchor.constraint(equalToConstant: 50).isActive = true
      keyboardContainer.addArrangedSubview(row)
    }

    rootStack.addArrangedSubview(keyboardContainer)
  }

  private func setupEmojiViews() {
    emojiContainer.axis = .vertical
    emojiContainer.spacing = 8
    emojiContainer.isHidden = true
    emojiContainer.backgroundColor = .clear

    emojiScrollView.showsVerticalScrollIndicator = false
    emojiScrollView.backgroundColor = .clear
    emojiScrollView.translatesAutoresizingMaskIntoConstraints = false
    emojiScrollView.heightAnchor.constraint(equalToConstant: 224).isActive = true

    emojiContent.axis = .vertical
    emojiContent.spacing = 6
    emojiContent.backgroundColor = .clear
    emojiContent.translatesAutoresizingMaskIntoConstraints = false

    emojiScrollView.addSubview(emojiContent)
    NSLayoutConstraint.activate([
      emojiContent.topAnchor.constraint(equalTo: emojiScrollView.contentLayoutGuide.topAnchor),
      emojiContent.leadingAnchor.constraint(equalTo: emojiScrollView.contentLayoutGuide.leadingAnchor),
      emojiContent.trailingAnchor.constraint(equalTo: emojiScrollView.contentLayoutGuide.trailingAnchor),
      emojiContent.bottomAnchor.constraint(equalTo: emojiScrollView.contentLayoutGuide.bottomAnchor),
      emojiContent.widthAnchor.constraint(equalTo: emojiScrollView.frameLayoutGuide.widthAnchor),
    ])

    emojiNavRow.heightAnchor.constraint(equalToConstant: 40).isActive = true

    emojiContainer.addArrangedSubview(emojiScrollView)
    emojiContainer.addArrangedSubview(emojiNavRow)
    rootStack.addArrangedSubview(emojiContainer)
  }

  private func installEmojiSwipeRecognizers() {
    let left = UISwipeGestureRecognizer(target: self, action: #selector(handleEmojiSwipe(_:)))
    left.direction = .left
    emojiScrollView.addGestureRecognizer(left)

    let right = UISwipeGestureRecognizer(target: self, action: #selector(handleEmojiSwipe(_:)))
    right.direction = .right
    emojiScrollView.addGestureRecognizer(right)
  }

  private func configureUtilityButton(_ button: UIButton, symbolName: String) {
    button.translatesAutoresizingMaskIntoConstraints = false
    button.widthAnchor.constraint(equalToConstant: 40).isActive = true
    button.heightAnchor.constraint(equalToConstant: 40).isActive = true
    button.backgroundColor = KeyboardChrome.brandAccent
    button.tintColor = .white
    button.layer.cornerRadius = 20
    let image = UIImage(systemName: symbolName, withConfiguration: UIImage.SymbolConfiguration(pointSize: 16, weight: .semibold))
    button.setImage(image, for: .normal)
  }

  private func configureBrandButton(_ button: UIButton) {
    configureUtilityButton(button, symbolName: "sparkles")
    button.tintColor = .white
    button.contentEdgeInsets = UIEdgeInsets(top: 8, left: 8, bottom: 8, right: 8)
    button.imageView?.contentMode = .scaleAspectFit
    button.adjustsImageWhenHighlighted = false

    if let brandImage = keyboardImage(named: "chatmen-mark-transparent")?.withRenderingMode(.alwaysTemplate) {
      button.setImage(brandImage, for: .normal)
    }
  }

  private func keyboardImage(named name: String) -> UIImage? {
    UIImage(named: name, in: Bundle(for: KeyboardViewController.self), compatibleWith: nil)
  }

  @objc
  private func handleBrandTap() {
    if case .loading = assistantState {
      return
    }

    if assistantState != .hidden {
      assistantState = .hidden
      assistantHeaderText = nil
      renderAssistant()
      return
    }

    Task { [weak self] in
      guard let self else { return }

      if await self.requestRecentScreenshotSuggestionsIfNeeded() {
        return
      }

      if self.showCachedScreenshotAssistantResultsIfAvailable() {
        return
      }

      self.showTakeScreenshotPrompt()
    }
  }

  @objc
  private func handleComposeTap() {
    suppressDetectedBanner = latestScreenshotCandidate != nil || pendingDetectedScreenshotIdentifier != nil
    pendingDetectedScreenshotIdentifier = nil
    assistantState = .hidden
    assistantHeaderText = nil
    keyboardMode = .alpha
    shifted = false
    renderAssistant()
    renderKeyboard()
  }

  @objc
  private func handleEmojiSwipe(_ recognizer: UISwipeGestureRecognizer) {
    let categories = ChatmenEmojiCategory.allCases
    guard let index = categories.firstIndex(of: emojiCategory) else { return }
    let nextIndex: Int

    switch recognizer.direction {
    case .left:
      nextIndex = min(index + 1, categories.count - 1)
    case .right:
      nextIndex = max(index - 1, 0)
    default:
      return
    }

    guard nextIndex != index else { return }
    emojiCategory = categories[nextIndex]
    renderEmojiGrid(animated: true)
  }

  private func refreshSharedState() {
    let defaults = UserDefaults(suiteName: appGroupIdentifier)
    activePersonaLabel = defaults?.string(forKey: activePersonaKey)
    if let storedLanguage = defaults?.string(forKey: keyboardLanguageKey),
      let parsedLanguage = ChatmenKeyboardLanguage(rawValue: storedLanguage) {
      keyboardLanguage = parsedLanguage
    } else {
      keyboardLanguage = .english
    }
    updateTopLabel()
    refreshChatmenAccessGate()
  }

  private func installScreenshotObserver() {
    guard screenshotObserver == nil else { return }

    screenshotObserver = NotificationCenter.default.addObserver(
      forName: screenshotNotificationName,
      object: nil,
      queue: .main
    ) { [weak self] _ in
      Task { @MainActor [weak self] in
        guard let self else { return }
        self.lastScreenshotNotificationAt = Date()
        if self.pendingDetectedScreenshotIdentifier == nil {
          self.pendingDetectedScreenshotIdentifier = "__pending__"
        }
        self.suppressDetectedBanner = false
        self.updateTopLabel()
        self.refreshLatestScreenshotCandidate(showOnlyIfRecent: true, allowSimulatorFallback: self.isRunningInSimulator)
      }
    }
  }

  private func installPhotoLibraryObserver() {
    PHPhotoLibrary.shared().register(self)
  }

  nonisolated func photoLibraryDidChange(_ changeInstance: PHChange) {
    Task { @MainActor [weak self] in
      guard let self else { return }
      self.refreshLatestScreenshotCandidate(
        showOnlyIfRecent: true,
        allowSimulatorFallback: self.isRunningInSimulator,
        markAsDetectedWhenChanged: true
      )
    }
  }

  private func startScreenshotRefreshTimerIfNeeded() {
    guard screenshotRefreshTimer == nil else { return }

    let timer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in
      Task { @MainActor [weak self] in
        guard let self else { return }
        self.refreshLatestScreenshotCandidate(showOnlyIfRecent: true, allowSimulatorFallback: self.isRunningInSimulator)
      }
    }
    timer.tolerance = 0.25
    RunLoop.main.add(timer, forMode: .common)
    screenshotRefreshTimer = timer
  }

  private func updateTopLabel() {
    let shouldShowScreenshotBanner = shouldShowScreenshotBannerInHeader
    let text = shouldShowScreenshotBanner ? nil : assistantHeaderText

    titleLabel.text = text
    titleLabel.isHidden = text?.isEmpty != false
    screenshotBannerLabel.text = shouldShowScreenshotBanner ? screenshotDetectedBannerText : nil
    screenshotBannerLabel.isHidden = !shouldShowScreenshotBanner
    if shouldShowScreenshotBanner {
      screenshotBannerLabel.startWaveAnimation()
    } else {
      screenshotBannerLabel.stopWaveAnimation()
    }
  }

  private var shouldShowScreenshotBannerInHeader: Bool {
    guard !suppressDetectedBanner else {
      return false
    }

    let hasPendingDetectedScreenshot = pendingDetectedScreenshotIdentifier != nil
    let hasRecentDetectionSignal = lastScreenshotNotificationAt.map {
      Date().timeIntervalSince($0) <= screenshotRecencyWindow
    } ?? false
    let hasRecentScreenshotAsset = latestScreenshotCandidate.map {
      Date().timeIntervalSince($0.createdAt) <= screenshotRecencyWindow
    } ?? false
    let hasFreshDetectedScreenshot =
      hasPendingDetectedScreenshot || hasRecentDetectionSignal || hasRecentScreenshotAsset

    guard hasFreshDetectedScreenshot else {
      return false
    }

    if case .loading = assistantState {
      return false
    }

    switch assistantState {
    case .hidden:
      return true
    case .notice, .suggestions:
      return false
    case .loading:
      return false
    }
  }

  private var currentScreenshotSignature: String? {
    guard let latestScreenshotCandidate else {
      return nil
    }

    return "screenshot::\(activePersonaLabel ?? "auto")::\(latestScreenshotCandidate.localIdentifier)"
  }

  private func markKeyboardAsUsed() {
    let defaults = UserDefaults(suiteName: appGroupIdentifier)
    defaults?.set(Date().timeIntervalSince1970, forKey: lastUsedAtKey)
    defaults?.set(hasFullAccess, forKey: hasFullAccessKey)
    defaults?.synchronize()
  }

  /// Drives the chevron-down scroll hint at the bottom of the suggestions
  /// viewport. Visible only when there's content below the fold AND the user
  /// hasn't already scrolled near the bottom — so it disappears on scroll and
  /// stays hidden if the list fits without scrolling.
  private func refreshScrollHintVisibility() {
    let scrollView = assistantScrollView
    let overflow = scrollView.contentSize.height - scrollView.bounds.height
    let distanceFromBottom = overflow - scrollView.contentOffset.y
    let shouldShow =
      assistantState != .hidden &&
      isShowingSuggestions &&
      overflow > 8 &&
      distanceFromBottom > 12

    let targetAlpha: CGFloat = shouldShow ? 1 : 0
    if abs(assistantScrollHintView.alpha - targetAlpha) < 0.01 { return }
    UIView.animate(withDuration: 0.18) { [weak self] in
      self?.assistantScrollHintView.alpha = targetAlpha
    }
  }

  private var isShowingSuggestions: Bool {
    if case .suggestions = assistantState { return true }
    return false
  }

  private func startAssistantScrollHintBreathing() {
    let bobDistance: CGFloat = 4
    UIView.animate(
      withDuration: 0.9,
      delay: 0,
      options: [.repeat, .autoreverse, .curveEaseInOut, .allowUserInteraction]
    ) { [weak self] in
      self?.assistantScrollHintView.transform = CGAffineTransform(translationX: 0, y: bobDistance)
    }
  }

  // MARK: - UIScrollViewDelegate

  func scrollViewDidScroll(_ scrollView: UIScrollView) {
    if scrollView === assistantScrollView {
      refreshScrollHintVisibility()
    }
  }

  private func renderAssistant() {
    updateTopLabel()

    // The compose-button-as-keyboard-icon only makes sense when the assistant
    // overlay is on screen. Toggle it here so it tracks every state change.
    composeButton.isHidden = assistantState == .hidden
    if assistantState == .hidden {
      assistantScrollHintView.alpha = 0
    }

    switch assistantState {
    case .hidden:
      assistantContainer.isHidden = true
      keyboardContainer.isHidden = keyboardMode == .emoji
      emojiContainer.isHidden = keyboardMode != .emoji
    case .loading(let message):
      assistantContainer.isHidden = false
      keyboardContainer.isHidden = true
      emojiContainer.isHidden = true
      assistantStack.arrangedSubviews.forEach { $0.removeFromSuperview() }

      let spinner = UIActivityIndicatorView(style: .medium)
      spinner.color = KeyboardChrome.brandAccent
      spinner.startAnimating()
      spinner.translatesAutoresizingMaskIntoConstraints = false

      let label = UILabel()
      label.text = message
      label.textColor = .label
      label.font = .systemFont(ofSize: 16, weight: .semibold)
      label.textAlignment = .center
      label.numberOfLines = 0

      let brand = makeLoadingBrandView()

      let spacerTop = UIView()
      spacerTop.heightAnchor.constraint(equalToConstant: 36).isActive = true
      let spacerBottom = UIView()
      spacerBottom.heightAnchor.constraint(equalToConstant: 42).isActive = true

      [spacerTop, spinner, label, brand, spacerBottom].forEach { assistantStack.addArrangedSubview($0) }
      assistantStack.setCustomSpacing(16, after: spinner)
      assistantStack.setCustomSpacing(26, after: label)
    case .notice(let message):
      assistantContainer.isHidden = false
      keyboardContainer.isHidden = true
      emojiContainer.isHidden = true
      assistantStack.arrangedSubviews.forEach { $0.removeFromSuperview() }

      let label = UILabel()
      label.text = message
      label.textColor = .label
      label.font = .systemFont(ofSize: 22, weight: .semibold)
      label.textAlignment = .center
      label.numberOfLines = 0

      let topSpacer = UIView()
      topSpacer.heightAnchor.constraint(equalToConstant: 56).isActive = true
      let bottomSpacer = UIView()
      bottomSpacer.heightAnchor.constraint(equalToConstant: 64).isActive = true

      assistantStack.addArrangedSubview(topSpacer)
      assistantStack.addArrangedSubview(label)
      assistantStack.addArrangedSubview(bottomSpacer)
    case .suggestions(let suggestions):
      assistantContainer.isHidden = false
      keyboardContainer.isHidden = true
      emojiContainer.isHidden = true
      assistantStack.arrangedSubviews.forEach { $0.removeFromSuperview() }

      for option in suggestions {
        assistantStack.addArrangedSubview(makeSuggestionCard(option))
      }

      DispatchQueue.main.async { [weak self] in
        self?.refreshScrollHintVisibility()
      }
    }
  }

  private func makeSuggestionCard(_ text: String) -> UIView {
    let card = UIView()
    card.backgroundColor = KeyboardChrome.suggestionCardFill
    card.layer.cornerRadius = 12
    card.translatesAutoresizingMaskIntoConstraints = false

    let tapRecognizer = UITapGestureRecognizer(target: self, action: #selector(handleSuggestionCardTap(_:)))
    card.addGestureRecognizer(tapRecognizer)
    card.accessibilityLabel = text

    let contentRow = UIStackView()
    contentRow.axis = .horizontal
    contentRow.alignment = .center
    contentRow.spacing = 12
    contentRow.translatesAutoresizingMaskIntoConstraints = false

    let label = UILabel()
    label.text = text
    label.textColor = .label
    label.font = .systemFont(ofSize: 16, weight: .medium)
    label.numberOfLines = 0
    label.textAlignment = .right
    label.semanticContentAttribute = .forceRightToLeft

    contentRow.semanticContentAttribute = .forceRightToLeft

    contentRow.addArrangedSubview(label)
    card.addSubview(contentRow)

    NSLayoutConstraint.activate([
      contentRow.topAnchor.constraint(equalTo: card.topAnchor, constant: 14),
      contentRow.leadingAnchor.constraint(equalTo: card.leadingAnchor, constant: 14),
      contentRow.trailingAnchor.constraint(equalTo: card.trailingAnchor, constant: -14),
      contentRow.bottomAnchor.constraint(equalTo: card.bottomAnchor, constant: -14),
    ])

    return card
  }

  @objc
  private func handleSuggestionCardTap(_ recognizer: UITapGestureRecognizer) {
    guard
      let card = recognizer.view,
      let text = card.accessibilityLabel?.trimmingCharacters(in: .whitespacesAndNewlines),
      !text.isEmpty
    else {
      return
    }

    textDocumentProxy.insertText(text)
    dismissCurrentScreenshotContext()
    assistantHeaderText = nil
    assistantState = .hidden
    renderAssistant()
  }

  private func makeLoadingBrandView() -> UIView {
    if let wordmark = keyboardImage(named: "chatmen-wordmark-transparent") {
      let container = UIView()
      container.translatesAutoresizingMaskIntoConstraints = false
      container.heightAnchor.constraint(equalToConstant: 30).isActive = true

      let imageView = UIImageView(image: wordmark.withRenderingMode(.alwaysTemplate))
      imageView.tintColor = .label
      imageView.translatesAutoresizingMaskIntoConstraints = false
      imageView.contentMode = .scaleAspectFit
      container.addSubview(imageView)

      NSLayoutConstraint.activate([
        imageView.centerXAnchor.constraint(equalTo: container.centerXAnchor),
        imageView.centerYAnchor.constraint(equalTo: container.centerYAnchor),
        imageView.heightAnchor.constraint(equalToConstant: 24),
        imageView.widthAnchor.constraint(lessThanOrEqualToConstant: 180),
        imageView.leadingAnchor.constraint(greaterThanOrEqualTo: container.leadingAnchor),
        imageView.trailingAnchor.constraint(lessThanOrEqualTo: container.trailingAnchor),
      ])

      return container
    }

    let brand = UILabel()
    brand.text = "chatmen"
    brand.textColor = KeyboardChrome.brandAccent
    brand.font = .systemFont(ofSize: 24, weight: .bold)
    brand.textAlignment = .center
    return brand
  }

  private func renderKeyboard() {
    switch keyboardMode {
    case .alpha:
      renderAlphaKeyboard()
    case .symbols:
      renderSymbolKeyboard()
    case .symbolsAlt:
      renderAltSymbolKeyboard()
    case .emoji:
      renderEmojiGrid(animated: false)
    }

    keyboardContainer.isHidden = keyboardMode == .emoji || assistantState != .hidden
    emojiContainer.isHidden = keyboardMode != .emoji || assistantState != .hidden
  }

  private func renderAlphaKeyboard() {
    if keyboardLanguage == .hebrew {
      renderHebrewAlphaKeyboard()
    } else {
      rowOne.contentInsets = .zero
      rowOne.setItems(makeLetterRow(["q","w","e","r","t","y","u","i","o","p"]))
      rowTwo.contentInsets = UIEdgeInsets(top: 0, left: 20, bottom: 0, right: 20)
      rowTwo.setItems(makeLetterRow(["a","s","d","f","g","h","j","k","l"]))
      rowThree.contentInsets = .zero
      rowThree.setItems([
        .init(view: makeKeyButton(symbol: shifted ? "shift.fill" : "shift", action: #selector(handleShiftTap)), weight: 1.15),
        .init(view: makeTextKey("z"), weight: 1),
        .init(view: makeTextKey("x"), weight: 1),
        .init(view: makeTextKey("c"), weight: 1),
        .init(view: makeTextKey("v"), weight: 1),
        .init(view: makeTextKey("b"), weight: 1),
        .init(view: makeTextKey("n"), weight: 1),
        .init(view: makeTextKey("m"), weight: 1),
        .init(view: makeBackspaceKey(), weight: 1.15),
      ])
    }
    rowFour.contentInsets = .zero
    rowFour.setItems(bottomRowItems(modeLabel: "123", modeSelector: #selector(handleSymbolsTap)))
  }

  private func renderHebrewAlphaKeyboard() {
    rowOne.contentInsets = .zero
    rowOne.setItems([
      .init(view: makeTextKey("\u{05E7}"), weight: 1),
      .init(view: makeTextKey("\u{05E8}"), weight: 1),
      .init(view: makeTextKey("\u{05D0}"), weight: 1),
      .init(view: makeTextKey("\u{05D8}"), weight: 1),
      .init(view: makeTextKey("\u{05D5}"), weight: 1),
      .init(view: makeTextKey("\u{05DF}"), weight: 1),
      .init(view: makeTextKey("\u{05DD}"), weight: 1),
      .init(view: makeTextKey("\u{05E4}"), weight: 1),
      .init(view: makeBackspaceKey(), weight: 1.15),
    ])
    rowTwo.contentInsets = .zero
    rowTwo.setItems(makeLetterRow([
      "\u{05E9}", "\u{05D3}", "\u{05D2}", "\u{05DB}", "\u{05E2}",
      "\u{05D9}", "\u{05D7}", "\u{05DC}", "\u{05DA}", "\u{05E3}",
    ]))
    rowThree.contentInsets = UIEdgeInsets(top: 0, left: 20, bottom: 0, right: 20)
    rowThree.setItems(makeLetterRow([
      "\u{05D6}",
      "\u{05E1}",
      "\u{05D1}",
      "\u{05D4}",
      "\u{05E0}",
      "\u{05DE}",
      "\u{05E6}",
      "\u{05EA}",
      "\u{05E5}",
    ]))
  }

  private func refreshKeyboardBackdropAppearance() {
    view.backgroundColor = .clear
    view.isOpaque = false
    inputView?.backgroundColor = .clear
    inputView?.isOpaque = false
    view.superview?.backgroundColor = .clear
    view.superview?.isOpaque = false
    // Keep the input chrome transparent (no material blur) so only key caps read as “surface”.
    backgroundBlurView.effect = nil
  }

  private func renderSymbolKeyboard() {
    rowOne.contentInsets = .zero
    rowOne.setItems(makeLiteralRow(["1","2","3","4","5","6","7","8","9","0"]))
    rowTwo.contentInsets = .zero
    rowTwo.setItems(makeLiteralRow(["@","#","$","-","&","-","+","(",")"], trailingWeight: 1))
    rowThree.contentInsets = .zero
    rowThree.setItems([
      .init(view: makeModeButton("#+=", action: #selector(handleSymbolsAltTap)), weight: 1.3),
      .init(view: makeLiteralKey("*"), weight: 1),
      .init(view: makeLiteralKey("\""), weight: 1),
      .init(view: makeLiteralKey("'"), weight: 1),
      .init(view: makeLiteralKey(":"), weight: 1),
      .init(view: makeLiteralKey(";"), weight: 1),
      .init(view: makeLiteralKey("!"), weight: 1),
      .init(view: makeLiteralKey("?"), weight: 1),
      .init(view: makeBackspaceKey(), weight: 1.15),
    ])
    rowFour.contentInsets = .zero
    rowFour.setItems(bottomRowItems(modeLabel: keyboardLanguage.alphaModeTitle, modeSelector: #selector(handleAlphaTap)))
  }

  private func renderAltSymbolKeyboard() {
    rowOne.contentInsets = .zero
    rowOne.setItems(makeLiteralRow(["Ã‚Â£","â‚¬","Ã‚Â¥","Ã‚Â¢","Ã‚Â©","Ã‚Â®","â„¢","~","Ã‚Â¿","Ã‚Â¡"]))
    rowTwo.contentInsets = .zero
    rowTwo.setItems(makeLiteralRow(["[","]","{","}","<",">","^","`","Ã‚Â§","Ã‚Â¶"]))
    rowThree.contentInsets = .zero
    rowThree.setItems([
      .init(view: makeModeButton("123", action: #selector(handleSymbolsTap)), weight: 1.25),
      .init(view: makeLiteralKey(";"), weight: 1),
      .init(view: makeLiteralKey(":"), weight: 1),
      .init(view: makeLiteralKey("/"), weight: 1),
      .init(view: makeLiteralKey("\\"), weight: 1),
      .init(view: makeLiteralKey("|"), weight: 1),
      .init(view: makeLiteralKey("ÃƒÂ·"), weight: 1),
      .init(view: makeLiteralKey("Ãƒâ€”"), weight: 1),
      .init(view: makeBackspaceKey(), weight: 1.15),
    ])
    rowFour.contentInsets = .zero
    rowFour.setItems(bottomRowItems(modeLabel: keyboardLanguage.alphaModeTitle, modeSelector: #selector(handleAlphaTap)))
  }

  private func renderEmojiGrid(animated: Bool) {
    let update = {
      self.emojiContent.arrangedSubviews.forEach { $0.removeFromSuperview() }
      self.emojiNavRow.contentInsets = .zero
      self.emojiNavRow.setItems(self.makeEmojiNavItems())

      let allEmojis = self.emojis(for: self.emojiCategory)
      let rows = stride(from: 0, to: allEmojis.count, by: 8).map {
        Array(allEmojis[$0..<min($0 + 8, allEmojis.count)])
      }

      for chunk in rows.prefix(6) {
        let row = WeightedRowView()
        row.heightAnchor.constraint(equalToConstant: 42).isActive = true
        row.setItems(
          chunk.map { emoji in
            .init(view: self.makeEmojiButton(emoji), weight: 1)
          }
        )
        self.emojiContent.addArrangedSubview(row)
      }

      self.emojiScrollView.setContentOffset(.zero, animated: false)
    }

    if animated {
      UIView.transition(
        with: emojiContent,
        duration: 0.2,
        options: [.transitionCrossDissolve, .allowAnimatedContent]
      ) {
        update()
      }
    } else {
      update()
    }
  }

  private func makeEmojiNavItems() -> [WeightedRowView.Item] {
    var items: [WeightedRowView.Item] = [
      .init(view: makeModeButton(keyboardLanguage.alphaModeTitle, action: #selector(handleAlphaTap)), weight: 1.2),
    ]

    items.append(
      contentsOf: ChatmenEmojiCategory.allCases.map { category in
        .init(view: makeEmojiCategoryButton(category), weight: 1)
      }
    )

    items.append(.init(view: makeBackspaceKey(), weight: 1.15))
    return items
  }

  private func makeEmojiCategoryButton(_ category: ChatmenEmojiCategory) -> UIButton {
    let button = UIButton(type: .system)
    button.setTitle(category.icon, for: .normal)
    button.titleLabel?.font = .systemFont(ofSize: 22)
    button.layer.cornerRadius = 8
    button.backgroundColor = category == emojiCategory
      ? KeyboardChrome.emojiCategorySelected
      : KeyboardChrome.emojiCategoryUnselected
    button.addAction(UIAction { [weak self] _ in
      self?.emojiCategory = category
      self?.renderEmojiGrid(animated: true)
    }, for: .touchUpInside)
    return button
  }

  private func bottomRowItems(modeLabel: String, modeSelector: Selector) -> [WeightedRowView.Item] {
    var items: [WeightedRowView.Item] = []

    if needsInputModeSwitchKey {
      items.append(.init(view: makeNextKeyboardButton(), weight: 1))
    }

    items.append(contentsOf: [
      .init(view: makeModeButton(modeLabel, action: modeSelector), weight: 1.05),
      .init(view: makeLanguageToggleKey(), weight: 0.92),
      .init(view: makeKeyButton(symbol: "face.smiling", action: #selector(handleEmojiTap)), weight: 0.92),
      .init(view: makeSpaceKey(), weight: 2.95),
      .init(view: makeLiteralKey("."), weight: 0.88),
      .init(view: makeReturnKey(), weight: 1.28),
    ])

    return items
  }

  private func makeLetterRow(_ letters: [String]) -> [WeightedRowView.Item] {
    return letters.map { .init(view: makeTextKey($0), weight: 1) }
  }

  private func makeLiteralRow(_ values: [String], trailingWeight: CGFloat? = nil) -> [WeightedRowView.Item] {
    return values.enumerated().map { index, value in
      let weight = index == values.count - 1 ? (trailingWeight ?? 1) : 1
      return .init(view: makeLiteralKey(value), weight: weight)
    }
  }

  private func makeTextKey(_ lower: String) -> UIButton {
    let title = shifted ? lower.uppercased() : lower
    let button = baseKeyButton()
    button.setTitle(title, for: .normal)
    button.titleLabel?.font = .systemFont(ofSize: 22.5, weight: .semibold)
    button.addAction(UIAction { [weak self] _ in
      self?.insertText(self?.shifted == true ? lower.uppercased() : lower)
      if self?.shifted == true {
        self?.shifted = false
        self?.renderKeyboard()
      }
    }, for: .touchUpInside)
    return button
  }

  private func makeLiteralKey(_ value: String) -> UIButton {
    let button = baseKeyButton()
    button.setTitle(value, for: .normal)
    button.titleLabel?.font = .systemFont(ofSize: 22.5, weight: .semibold)
    button.addAction(UIAction { [weak self] _ in
      self?.insertText(value)
    }, for: .touchUpInside)
    return button
  }

  private func makeModeButton(_ title: String, action: Selector? = nil) -> UIButton {
    let button = baseKeyButton()
    button.setTitle(title, for: .normal)
    button.titleLabel?.font = .systemFont(ofSize: 19, weight: .semibold)
    if let action {
      button.addTarget(self, action: action, for: .touchUpInside)
    }
    return button
  }

  private func makeLanguageToggleKey() -> UIButton {
    let button = baseKeyButton()
    button.setTitle(keyboardLanguage.displayTitle, for: .normal)
    button.titleLabel?.font = .systemFont(ofSize: 18, weight: .semibold)
    button.addTarget(self, action: #selector(handleLanguageTap), for: .touchUpInside)
    return button
  }

  private func makeSpaceKey() -> UIButton {
    let button = baseKeyButton()
    button.setTitle("רווח", for: .normal)
    button.setTitleColor(KeyboardChrome.spaceBarTitle, for: .normal)
    button.titleLabel?.font = .systemFont(ofSize: 20, weight: .semibold)
    button.addAction(UIAction { [weak self] _ in
      self?.insertText(" ")
    }, for: .touchUpInside)
    return button
  }

  private func makeReturnKey() -> UIButton {
    let button = baseKeyButton()
    let symbolName = keyboardLanguage == .hebrew ? "arrow.turn.down.right" : "arrow.turn.down.left"
    let image = UIImage(
      systemName: symbolName,
      withConfiguration: UIImage.SymbolConfiguration(pointSize: 18, weight: .semibold)
    )
    button.setImage(image, for: .normal)
    button.tintColor = KeyboardChrome.keyCapsTitle
    button.addAction(UIAction { [weak self] _ in
      guard let self, self.isChatmenAccessGranted else { return }
      self.textDocumentProxy.insertText("\n")
    }, for: .touchUpInside)
    return button
  }

  private func makeBackspaceKey() -> UIButton {
    let symbolName = keyboardLanguage == .hebrew ? "delete.right" : "delete.left"
    return makeKeyButton(symbol: symbolName, action: #selector(handleBackspaceTap))
  }

  private func makeNextKeyboardButton() -> UIButton {
    let button = baseKeyButton()
    let image = UIImage(systemName: "globe", withConfiguration: UIImage.SymbolConfiguration(pointSize: 17, weight: .medium))
    button.setImage(image, for: .normal)
    button.tintColor = KeyboardChrome.keyCapsTitle
    button.addTarget(self, action: #selector(handleNextKeyboardTap), for: .touchUpInside)
    button.isHidden = !needsInputModeSwitchKey
    return button
  }

  private func makeKeyButton(symbol: String, action: Selector) -> UIButton {
    let button = baseKeyButton()
    let image = UIImage(systemName: symbol, withConfiguration: UIImage.SymbolConfiguration(pointSize: 16, weight: .semibold))
    button.setImage(image, for: .normal)
    button.tintColor = KeyboardChrome.keyCapsTitle
    button.addTarget(self, action: action, for: .touchUpInside)
    return button
  }

  private func makeEmojiButton(_ emoji: String) -> UIButton {
    let button = UIButton(type: .system)
    button.backgroundColor = .clear
    button.layer.cornerRadius = 8
    button.setTitle(emoji, for: .normal)
    button.titleLabel?.font = .systemFont(ofSize: 28)
    button.addAction(UIAction { [weak self] _ in
      self?.insertText(emoji)
      self?.recentEmojis.removeAll(where: { $0 == emoji })
      self?.recentEmojis.insert(emoji, at: 0)
      self?.recentEmojis = Array(self?.recentEmojis.prefix(32) ?? [])
      if self?.emojiCategory == .recent {
        self?.renderEmojiGrid(animated: false)
      }
    }, for: .touchUpInside)
    return button
  }

  private func baseKeyButton() -> UIButton {
    let button = UIButton(type: .system)
    button.backgroundColor = KeyboardChrome.keyCapsFill
    button.layer.cornerRadius = 7
    button.setTitleColor(KeyboardChrome.keyCapsTitle, for: .normal)
    button.titleLabel?.font = .systemFont(ofSize: 22, weight: .semibold)
    button.titleLabel?.adjustsFontSizeToFitWidth = true
    button.titleLabel?.minimumScaleFactor = 0.8
    return button
  }

  private func insertText(_ text: String?) {
    guard isChatmenAccessGranted else { return }
    guard let text, !text.isEmpty else { return }
    textDocumentProxy.insertText(text)
  }

  @objc
  private func handleShiftTap() {
    shifted.toggle()
    renderKeyboard()
  }

  @objc
  private func handleBackspaceTap() {
    guard isChatmenAccessGranted else { return }
    textDocumentProxy.deleteBackward()
  }

  @objc
  private func handleSymbolsTap() {
    keyboardMode = .symbols
    shifted = false
    renderKeyboard()
  }

  @objc
  private func handleSymbolsAltTap() {
    keyboardMode = .symbolsAlt
    shifted = false
    renderKeyboard()
  }

  @objc
  private func handleAlphaTap() {
    keyboardMode = .alpha
    shifted = false
    renderKeyboard()
  }

  @objc
  private func handleEmojiTap() {
    keyboardMode = .emoji
    renderKeyboard()
  }

  @objc
  private func handleLanguageTap() {
    keyboardLanguage = keyboardLanguage == .english ? .hebrew : .english
    sharedDefaults?.set(keyboardLanguage.rawValue, forKey: keyboardLanguageKey)
    keyboardMode = .alpha
    shifted = false
    if assistantState != .hidden {
      assistantState = .hidden
      assistantHeaderText = nil
      renderAssistant()
    }
    renderKeyboard()
  }

  @objc
  private func handleNextKeyboardTap() {
    advanceToNextInputMode()
  }

  private func requestSuggestions() {
    guard hasFullAccess else {
      let message = "אפשרו גישה מלאה בהגדרות המקלדת ב-iOS כדי להשתמש בתשובות של Chatmen."
      cachedNotice = message
      showAssistantNotice(message)
      return
    }

    guard isChatmenAccessGranted else {
      cachedNotice = chatmenKeyboardAccessDeniedBody
      showAssistantNotice(chatmenKeyboardAccessDeniedBody, title: chatmenKeyboardAccessDeniedTitle)
      return
    }

    guard isGeminiRuntimeConfigured else {
      cachedNotice = chatmenAiRequiresSubscriptionNotice
      showAssistantNotice(chatmenAiRequiresSubscriptionNotice)
      return
    }

    guard let context = currentConversationContext() else {
      let notice = "הקלידו או הדביקו שיחה, ואז הקישו על Chatmen לקבלת הצעות תגובה."
      cachedNotice = notice
      showAssistantNotice(notice)
      return
    }

    let signature = "context::\(activePersonaLabel ?? "auto")::\(context)"
    if signature == cachedRequestSignature {
      if !cachedSuggestions.isEmpty {
        showAssistantSuggestions(cachedSuggestions)
      } else if let cachedNotice, !cachedNotice.isEmpty {
        showAssistantNotice(cachedNotice)
      }
      return
    }

    requestConversationSuggestions(for: context, signature: signature)
  }

  private func requestConversationSuggestions(for context: String, signature: String) {
    showAssistantLoading("מחשב תגובות...")
    suggestionTask?.cancel()
    suggestionTask = Task { [weak self] in
      guard let self else { return }
      do {
        let result = try await self.fetchSuggestions(for: context, personaLabel: self.activePersonaLabel)
        self.applyAssistantResult(result, signature: signature)
      } catch {
        self.showAssistantError(error)
      }
    }
  }

  private func requestScreenshotSuggestions(
    for candidate: ChatmenScreenshotCandidate,
    signature: String
  ) {
    pendingDetectedScreenshotIdentifier = nil
    showAssistantLoading("מנתח צילום מסך...")
    suggestionTask?.cancel()
    suggestionTask = Task { [weak self] in
      guard let self else { return }
      do {
        let result = try await self.fetchScreenshotSuggestions(
          for: candidate,
          personaLabel: self.activePersonaLabel
        )
        self.applyAssistantResult(result, signature: signature)
      } catch {
        self.showAssistantError(error)
      }
    }
  }

  private func applyAssistantResult(_ result: ChatmenSuggestionResult, signature: String) {
    guard !Task.isCancelled else { return }

    cachedRequestSignature = signature
    cachedSuggestions = result.options
    cachedNotice = result.message
    cachedNoticeTitle = nil

    if result.isRelevant, !result.options.isEmpty {
      suppressDetectedBanner = false
      showAssistantSuggestions(result.options)
      return
    }

    if signature.hasPrefix("screenshot::") {
      suppressDetectedBanner = true
      cachedNoticeTitle = "נדרש צילום מסך של שיחה"
    }

    let message = result.message.isEmpty
      ? "צילום מסך זה לא נראה כמו שיחה שניתן להגיב עליה."
      : result.message
    showAssistantNotice(message, title: cachedNoticeTitle)
  }

  private func showAssistantError(_ error: Error) {
    guard !Task.isCancelled else { return }
    let displayError = assistantDisplayError(for: error)
    cachedNotice = displayError.message
    cachedNoticeTitle = displayError.title
    showAssistantNotice(displayError.message, title: displayError.title)
  }

  private func assistantDisplayError(for error: Error) -> (title: String, message: String) {
    let nsError = error as NSError

    if nsError.domain == NSURLErrorDomain {
      let urlErrorCode = URLError.Code(rawValue: nsError.code)
      switch urlErrorCode {
      case .timedOut:
        return (
          "שגיאת ניתוח",
          "הניתוח לא הושלם בזמן. בדקו את החיבור ונסו שוב."
        )
      case .notConnectedToInternet, .networkConnectionLost, .cannotConnectToHost, .cannotFindHost, .dnsLookupFailed:
        return (
          "שגיאת ניתוח",
          "לא ניתן להתחבר לשרת הניתוח. בדקו את חיבור האינטרנט ונסו שוב."
        )
      default:
        break
      }
    }

    if nsError.domain == "ChatmenKeyboard" {
      let normalizedMessage = nsError.localizedDescription.trimmingCharacters(in: .whitespacesAndNewlines)
      if nsError.code == 400,
        normalizedMessage.localizedCaseInsensitiveContains("Unable to process input image")
      {
        return (
          "שגיאת ניתוח",
          "לא ניתן לעבד את צילום המסך. צלמו מסך ברור יותר ונסו שוב."
        )
      }

      switch nsError.code {
      case 401:
        return (
          "נדרשת התחברות מחדש",
          "פתחו את אפליקציית Chatmen והתחברו מחדש כדי להמשיך."
        )
      case 400, 403:
        return (
          "שגיאת ניתוח",
          "הניתוח נדחה. פתחו את אפליקציית Chatmen ונסו שוב."
        )
      case 408, 504:
        return (
          "שגיאת ניתוח",
          "הניתוח לא הושלם. נסו שוב בעוד רגע."
        )
      case 429:
        return (
          "שגיאת ניתוח",
          "חרגתם ממגבלת הבקשות. המתינו רגע ונסו שוב."
        )
      case 500...599:
        return (
          "שגיאת ניתוח",
          "הניתוח אינו זמין כרגע. נסו שוב בעוד רגע."
        )
      default:
        break
      }
    }

    let message = nsError.localizedDescription.trimmingCharacters(in: .whitespacesAndNewlines)
    return (
      "שגיאת ניתוח",
      message.isEmpty ? "הניתוח נכשל. נסו שוב." : message
    )
  }

  private func requestRecentScreenshotSuggestionsIfNeeded() async -> Bool {
    guard hasFullAccess else {
      let message = "אפשרו גישה מלאה בהגדרות המקלדת ב-iOS כדי ש-Chatmen יוכל לנתח צילומי מסך."
      cachedNotice = message
      showAssistantNotice(message)
      return true
    }

    let hasPhotoAccess = await ensurePhotoLibraryAccessForScreenshot()
    guard hasPhotoAccess else {
      let message = "אפשרו גישה לתמונות בהגדרות ה-iPhone כדי ש-Chatmen יוכל לנתח את צילום המסך האחרון."
      cachedNotice = message
      showAssistantNotice(message)
      return true
    }

    guard isChatmenAccessGranted else {
      cachedNotice = chatmenKeyboardAccessDeniedBody
      showAssistantNotice(chatmenKeyboardAccessDeniedBody, title: chatmenKeyboardAccessDeniedTitle)
      return true
    }

    guard isGeminiRuntimeConfigured else {
      cachedNotice = chatmenAiRequiresSubscriptionNotice
      showAssistantNotice(chatmenAiRequiresSubscriptionNotice)
      return true
    }

    refreshLatestScreenshotCandidate(showOnlyIfRecent: true, allowSimulatorFallback: isRunningInSimulator)

    guard let candidate = latestScreenshotCandidate else {
      showTakeScreenshotPrompt()
      return true
    }

    let signature = "screenshot::\(activePersonaLabel ?? "auto")::\(candidate.localIdentifier)"
    if signature == cachedRequestSignature {
      _ = showCachedScreenshotAssistantResultsIfAvailable()
      return true
    }

    requestScreenshotSuggestions(for: candidate, signature: signature)
    return true
  }

  private var shouldPrioritizeScreenshotSuggestions: Bool {
    let hasRecentScreenshotAsset = latestScreenshotCandidate.map {
      Date().timeIntervalSince($0.createdAt) <= screenshotRecencyWindow
    } ?? false
    let hasRecentDetectionSignal = lastScreenshotNotificationAt.map {
      Date().timeIntervalSince($0) <= screenshotRecencyWindow
    } ?? false

    return hasRecentScreenshotAsset || hasRecentDetectionSignal
  }

  private func refreshLatestScreenshotCandidate(
    showOnlyIfRecent: Bool,
    allowSimulatorFallback: Bool = false,
    markAsDetectedWhenChanged: Bool = false
  ) {
    let previousIdentifier = latestScreenshotCandidate?.localIdentifier
    let storedIdentifier = sharedDefaults?.string(forKey: lastSeenScreenshotIdentifierKey)

    guard isPhotoLibraryAccessGranted(photoLibraryAuthorizationStatus()) else {
      latestScreenshotCandidate = nil
      updateTopLabel()
      return
    }

    latestScreenshotCandidate = findLatestScreenshotCandidate(showOnlyIfRecent: showOnlyIfRecent)
    if latestScreenshotCandidate == nil, allowSimulatorFallback && isRunningInSimulator {
      latestScreenshotCandidate = findLatestScreenshotCandidate(showOnlyIfRecent: false)
    }

    // QA 3.2: if this exact file was already invalidated due to a chat-switch,
    // refuse to re-resurrect it as a candidate — even though it's still the
    // latest photo in the library. A new screenshot (different id) would land
    // here normally and clear past this guard.
    let consumedScreenshotIdentifier = sharedDefaults?.string(
      forKey: consumedScreenshotIdentifierKey
    )
    if let candidateId = latestScreenshotCandidate?.localIdentifier,
      candidateId == consumedScreenshotIdentifier {
      latestScreenshotCandidate = nil
    }

    let currentIdentifier = latestScreenshotCandidate?.localIdentifier
    let didChangeInMemory = currentIdentifier != previousIdentifier
    let didChangeAcrossSessions = currentIdentifier != storedIdentifier
    let hasRecentDetectionSignal = lastScreenshotNotificationAt.map {
      Date().timeIntervalSince($0) <= screenshotRecencyWindow
    } ?? false
    let isRecentCandidate = latestScreenshotCandidate.map {
      Date().timeIntervalSince($0.createdAt) <= screenshotRecencyWindow
    } ?? false
    let shouldPromoteDetectedScreenshot =
      currentIdentifier != nil
      && isRecentCandidate
      && (
        didChangeAcrossSessions
          || (didChangeInMemory && (markAsDetectedWhenChanged || hasRecentDetectionSignal))
      )

    if let currentIdentifier {
      sharedDefaults?.set(currentIdentifier, forKey: lastSeenScreenshotIdentifierKey)
    } else if previousIdentifier != nil {
      sharedDefaults?.removeObject(forKey: lastSeenScreenshotIdentifierKey)
    }

    if shouldPromoteDetectedScreenshot {
      pendingDetectedScreenshotIdentifier = currentIdentifier
      // QA 3.2: only stamp the session on initial promotion (a genuinely fresh
      // screenshot). Re-discoveries of the same id do not pass this branch, so
      // the stamp keeps the session in which the screenshot was first detected.
      // Also persist so a process restart in another host app can compare.
      screenshotCapturedSessionId = currentInputSessionId
      if let sessionId = currentInputSessionId {
        sharedDefaults?.set(sessionId.uuidString, forKey: screenshotCapturedSessionIdKey)
      } else {
        sharedDefaults?.removeObject(forKey: screenshotCapturedSessionIdKey)
      }
      suppressDetectedBanner = false
      suggestionTask?.cancel()
      assistantState = .hidden
      assistantHeaderText = nil
      lastScreenshotNotificationAt = Date()
      renderAssistant()
      return
    } else if currentIdentifier == nil || !isRecentCandidate {
      pendingDetectedScreenshotIdentifier = nil
    }
    updateTopLabel()
  }

  private func showCachedScreenshotAssistantResultsIfAvailable() -> Bool {
    guard isChatmenAccessGranted, isGeminiRuntimeConfigured else {
      return false
    }

    guard cachedRequestSignature?.hasPrefix("screenshot::") == true else {
      return false
    }

    if !cachedSuggestions.isEmpty {
      showAssistantSuggestions(cachedSuggestions)
      return true
    }

    if let cachedNotice, !cachedNotice.isEmpty {
      showAssistantNotice(cachedNotice, title: cachedNoticeTitle)
      return true
    }

    return false
  }

  private func showTakeScreenshotPrompt() {
    let title: String
    let message: String

    if isRunningInSimulator {
      title = "לא נמצא צילום מסך"
      message = "לא נמצא צילום מסך בספרייה של הסימולטור עדיין. אם הוא גלוי שם, הקישו שוב על Chatmen ויעשה שימוש בתמונה האחרונה."
    } else {
      title = "צלמו מסך להתחלה"
      message = "צלמו מסך ואז הקישו על Chatmen לניתוח."
    }

    cachedNotice = message
    cachedNoticeTitle = title
    showAssistantNotice(message, title: title)
  }

  private var isRunningInSimulator: Bool {
    #if targetEnvironment(simulator)
      return true
    #else
      return false
    #endif
  }

  private func photoLibraryAuthorizationStatus() -> PHAuthorizationStatus {
    if #available(iOS 14, *) {
      return PHPhotoLibrary.authorizationStatus(for: .readWrite)
    }

    return PHPhotoLibrary.authorizationStatus()
  }

  private func isPhotoLibraryAccessGranted(_ status: PHAuthorizationStatus) -> Bool {
    switch status {
    case .authorized, .limited:
      return true
    default:
      return false
    }
  }

  private func ensurePhotoLibraryAccessForScreenshot() async -> Bool {
    let status = photoLibraryAuthorizationStatus()
    if isPhotoLibraryAccessGranted(status) {
      return true
    }

    guard status == .notDetermined else {
      return false
    }

    let nextStatus: PHAuthorizationStatus = await withCheckedContinuation { continuation in
      if #available(iOS 14, *) {
        PHPhotoLibrary.requestAuthorization(for: .readWrite) { authorizationStatus in
          continuation.resume(returning: authorizationStatus)
        }
      } else {
        PHPhotoLibrary.requestAuthorization { authorizationStatus in
          continuation.resume(returning: authorizationStatus)
        }
      }
    }

    return isPhotoLibraryAccessGranted(nextStatus)
  }

  private func findLatestScreenshotCandidate(showOnlyIfRecent: Bool) -> ChatmenScreenshotCandidate? {
    if let screenshotCollection = PHAssetCollection.fetchAssetCollections(
      with: .smartAlbum,
      subtype: .smartAlbumScreenshots,
      options: nil
    ).firstObject,
      let candidate = latestScreenshotCandidate(
        from: PHAsset.fetchAssets(in: screenshotCollection, options: latestImageFetchOptions()),
        showOnlyIfRecent: showOnlyIfRecent
      )
    {
      return candidate
    }

    if isRunningInSimulator {
      return latestScreenshotCandidate(
        from: PHAsset.fetchAssets(with: latestImageFetchOptions()),
        showOnlyIfRecent: showOnlyIfRecent
      )
    }

    guard lastScreenshotNotificationAt != nil else {
      return nil
    }

    return latestScreenshotCandidate(
      from: PHAsset.fetchAssets(with: latestImageFetchOptions()),
      showOnlyIfRecent: showOnlyIfRecent
    )
  }

  private func latestImageFetchOptions() -> PHFetchOptions {
    let options = PHFetchOptions()
    options.fetchLimit = 4
    options.predicate = NSPredicate(format: "mediaType == %d", PHAssetMediaType.image.rawValue)
    options.sortDescriptors = [NSSortDescriptor(key: "creationDate", ascending: false)]
    return options
  }

  private func latestScreenshotCandidate(
    from assets: PHFetchResult<PHAsset>,
    showOnlyIfRecent: Bool
  ) -> ChatmenScreenshotCandidate? {
    let itemCount = min(assets.count, 4)
    guard itemCount > 0 else { return nil }

    for index in 0..<itemCount {
      let asset = assets.object(at: index)
      let createdAt = asset.creationDate ?? asset.modificationDate ?? .distantPast

      if showOnlyIfRecent && Date().timeIntervalSince(createdAt) > screenshotRecencyWindow {
        continue
      }

      return ChatmenScreenshotCandidate(localIdentifier: asset.localIdentifier, createdAt: createdAt)
    }

    return nil
  }

  private var sharedDefaults: UserDefaults? {
    UserDefaults(suiteName: appGroupIdentifier)
  }

  private func showAssistantLoading(_ message: String) {
    assistantHeaderText = "מנתח..."
    assistantState = .loading(message)
    renderAssistant()
  }

  private func showAssistantSuggestions(_ suggestions: [String]) {
    assistantHeaderText = "אמרו במקום זה"
    assistantState = .suggestions(suggestions)
    renderAssistant()
  }

  private func showAssistantNotice(_ message: String, title: String? = nil) {
    assistantHeaderText = title ?? "CHATMEN"
    assistantState = .notice(message)
    renderAssistant()
  }

  private func dismissCurrentScreenshotContext() {
    latestScreenshotCandidate = nil
    lastScreenshotNotificationAt = nil
    pendingDetectedScreenshotIdentifier = nil
    suppressDetectedBanner = false
  }

  private func currentConversationContext() -> String? {
    let before = textDocumentProxy.documentContextBeforeInput?.trimmingCharacters(in: .whitespacesAndNewlines)
    let after = textDocumentProxy.documentContextAfterInput?.trimmingCharacters(in: .whitespacesAndNewlines)
    let combined = [before, after]
      .compactMap { $0 }
      .filter { !$0.isEmpty }
      .joined(separator: "\n")
      .trimmingCharacters(in: .whitespacesAndNewlines)

    guard !combined.isEmpty else {
      return nil
    }

    return String(combined.suffix(1600))
  }

  private func fetchSuggestions(
    for context: String,
    personaLabel: String?
  ) async throws -> ChatmenSuggestionResult {
    let body = makeGeminiConversationRequestBody(context: context, personaLabel: personaLabel)
    return try await performGeminiRequest(body: body)
  }

  private func fetchScreenshotSuggestions(
    for candidate: ChatmenScreenshotCandidate,
    personaLabel: String?
  ) async throws -> ChatmenSuggestionResult {
    let payload = try await screenshotPayload(for: candidate)
    let body = makeGeminiScreenshotRequestBody(
      payload: payload,
      context: currentConversationContext(),
      personaLabel: personaLabel
    )
    return try await performGeminiRequest(body: body)
  }

  private func performGeminiRequest(body: [String: Any]) async throws -> ChatmenSuggestionResult {
    guard var proxy = await obtainProxyConfigForRequest() else {
      throw NSError(domain: "ChatmenKeyboard", code: 1, userInfo: [
        NSLocalizedDescriptionKey: chatmenAiRequiresSubscriptionNotice,
      ])
    }

    guard let url = makeProxyURL(supabaseUrl: proxy.supabaseUrl) else {
      NSLog("[Chatmen] proxy: invalid Supabase URL=%@", proxy.supabaseUrl)
      throw NSError(domain: "ChatmenKeyboard", code: 8, userInfo: [
        NSLocalizedDescriptionKey: "Invalid Chatmen proxy URL."
      ])
    }

    let payload = try JSONSerialization.data(withJSONObject: body, options: [])

    // Retry transient failures (network blip, 429, 5xx) with exponential backoff.
    let retryDelaysMs: [UInt64] = [0, 600, 1500]
    var lastError: Error?
    var didRefreshOn401 = false

    for (attempt, delayMs) in retryDelaysMs.enumerated() {
      if delayMs > 0 {
        try? await Task.sleep(nanoseconds: delayMs * 1_000_000)
      }

      var request = URLRequest(url: url)
      request.httpMethod = "POST"
      request.setValue("application/json", forHTTPHeaderField: "Content-Type")
      request.setValue("Bearer \(proxy.accessToken)", forHTTPHeaderField: "Authorization")
      request.timeoutInterval = geminiRequestTimeout
      request.httpBody = payload

      do {
        let (data, response) = try await geminiSession.data(for: request)
        guard let httpResponse = response as? HTTPURLResponse else {
          throw NSError(domain: "ChatmenKeyboard", code: 2, userInfo: [
            NSLocalizedDescriptionKey: "The analysis service returned an invalid response."
          ])
        }

        if (200..<300).contains(httpResponse.statusCode) {
          return try parseProxySuccess(data: data)
        }

        // The cached token claimed to be valid but the server rejected it
        // (clock skew, key rotation, revocation). Refresh once and retry on
        // the same attempt budget — better than asking the user to reopen
        // the host app for what's a transient credential issue.
        if httpResponse.statusCode == 401 && !didRefreshOn401 && proxy.canRefresh {
          didRefreshOn401 = true
          let appGroup = appGroupIdentifier
          if let refreshed = await TokenRefreshCoordinator.shared.refresh(
            config: proxy,
            session: geminiSession,
            persist: { cfg in
              persistRefreshedProxyConfigToSharedDefaults(cfg, appGroupIdentifier: appGroup)
            }
          ) {
            proxy = refreshed
            lastError = makeProxyHttpError(
              status: 401, data: data, url: url, attempt: attempt
            )
            continue
          }
        }

        let isRetryable = httpResponse.statusCode == 429 || (500...599).contains(httpResponse.statusCode)
        let error = makeProxyHttpError(
          status: httpResponse.statusCode,
          data: data,
          url: url,
          attempt: attempt
        )

        if isRetryable && attempt < retryDelaysMs.count - 1 {
          lastError = error
          continue
        }

        throw error
      } catch let urlError as URLError where attempt < retryDelaysMs.count - 1
        && [.timedOut, .networkConnectionLost, .notConnectedToInternet, .cannotConnectToHost]
          .contains(urlError.code) {
        NSLog(
          "[Chatmen] proxy: transient URL error attempt=%d code=%d message=%@",
          attempt, urlError.errorCode, urlError.localizedDescription
        )
        lastError = urlError
        continue
      }
    }

    throw lastError ?? NSError(domain: "ChatmenKeyboard", code: 9, userInfo: [
      NSLocalizedDescriptionKey: "The analysis service is unavailable. Please try again."
    ])
  }

  private func makeProxyURL(supabaseUrl: String) -> URL? {
    let trimmed = supabaseUrl.trimmingCharacters(in: CharacterSet(charactersIn: "/ "))
    return URL(string: "\(trimmed)/functions/v1/chatmen-reply")
  }

  private func parseProxySuccess(data: Data) throws -> ChatmenSuggestionResult {
    let root = (try? JSONSerialization.jsonObject(with: data, options: [])) as? [String: Any]
    let rawText = (root?["rawText"] as? String)?
      .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""

    if rawText.isEmpty {
      let serverError = (root?["error"] as? String)?
        .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
      NSLog("[Chatmen] proxy: empty response error=%@", serverError)
      throw NSError(domain: "ChatmenKeyboard", code: 3, userInfo: [
        NSLocalizedDescriptionKey: serverError.isEmpty
          ? "The analysis service returned an empty response."
          : serverError
      ])
    }

    return try parseGeminiResult(rawText)
  }

  private func makeProxyHttpError(
    status: Int,
    data: Data,
    url: URL,
    attempt: Int
  ) -> NSError {
    let bodyPreview = String(data: data.prefix(800), encoding: .utf8) ?? "<binary>"
    NSLog(
      "[Chatmen] proxy: HTTP %d attempt=%d url=%@ body=%@",
      status, attempt, url.absoluteString, bodyPreview
    )

    let parsed = (try? JSONSerialization.jsonObject(with: data, options: [])) as? [String: Any]
    let serverMessage = (parsed?["error"] as? String)?
      .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""

    let userMessage: String
    if status == 401 {
      userMessage = "הסשן פג. פתח את אפליקציית Chatmen כדי להתחבר מחדש."
    } else if status == 402 || serverMessage == "subscription_required" {
      userMessage = chatmenAiRequiresSubscriptionNotice
    } else if !serverMessage.isEmpty {
      userMessage = serverMessage
    } else if status == 429 {
      userMessage = "Rate limit reached. Please try again shortly."
    } else if (500...599).contains(status) {
      userMessage = "Chatmen service is temporarily unavailable (HTTP \(status))."
    } else {
      userMessage = "Analysis service HTTP \(status)"
    }

    return NSError(domain: "ChatmenKeyboard", code: status, userInfo: [
      NSLocalizedDescriptionKey: userMessage
    ])
  }

  private func makeGeminiConversationRequestBody(
    context: String,
    personaLabel: String?
  ) -> [String: Any] {
    var body: [String: Any] = [
      "mode": "kb-conversation",
      "context": context,
    ]
    if let personaLabel, !personaLabel.isEmpty {
      body["persona"] = personaLabel
    } else {
      body["persona"] = NSNull()
    }
    return body
  }

  private func makeGeminiScreenshotRequestBody(
    payload: ChatmenScreenshotPayload,
    context: String?,
    personaLabel: String?
  ) -> [String: Any] {
    var body: [String: Any] = [
      "mode": "kb-screenshot",
      "screenshot": [
        "mimeType": payload.mimeType,
        "base64": payload.base64,
      ],
    ]
    if let personaLabel, !personaLabel.isEmpty {
      body["persona"] = personaLabel
    } else {
      body["persona"] = NSNull()
    }
    if let context, !context.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      body["context"] = context
    } else {
      body["context"] = NSNull()
    }
    return body
  }

  private func screenshotPayload(for candidate: ChatmenScreenshotCandidate) async throws -> ChatmenScreenshotPayload {
    let assets = PHAsset.fetchAssets(withLocalIdentifiers: [candidate.localIdentifier], options: nil)
    guard let asset = assets.firstObject else {
      throw NSError(domain: "ChatmenKeyboard", code: 4, userInfo: [
        NSLocalizedDescriptionKey: "The latest screenshot is no longer available."
      ])
    }

    let (data, dataUTI) = try await requestRawImageData(for: asset)
    let prepared = try prepareScreenshotPayload(data: data, dataUTI: dataUTI)

    return ChatmenScreenshotPayload(
      base64: prepared.data.base64EncodedString(),
      mimeType: prepared.mimeType
    )
  }

  private func requestRawImageData(for asset: PHAsset) async throws -> (data: Data, dataUTI: String?) {
    try await withCheckedThrowingContinuation { continuation in
      let options = PHImageRequestOptions()
      options.deliveryMode = .highQualityFormat
      options.isNetworkAccessAllowed = true
      options.isSynchronous = false
      options.resizeMode = .none
      options.version = .current

      PHImageManager.default().requestImageDataAndOrientation(for: asset, options: options) { data, dataUTI, _, info in
        if let isCancelled = info?[PHImageCancelledKey] as? Bool, isCancelled {
          continuation.resume(throwing: CancellationError())
          return
        }

        if let error = info?[PHImageErrorKey] as? Error {
          continuation.resume(throwing: error)
          return
        }

        guard let data, !data.isEmpty else {
          continuation.resume(throwing: NSError(domain: "ChatmenKeyboard", code: 5, userInfo: [
            NSLocalizedDescriptionKey: "Could not read the latest screenshot."
          ]))
          return
        }

        continuation.resume(returning: (data, dataUTI))
      }
    }
  }

  private func prepareScreenshotPayload(
    data: Data,
    dataUTI: String?
  ) throws -> (data: Data, mimeType: String) {
    guard let image = UIImage(data: data) else {
      throw NSError(domain: "ChatmenKeyboard", code: 6, userInfo: [
        NSLocalizedDescriptionKey: "Could not decode the latest screenshot."
      ])
    }

    _ = dataUTI

    // PNG is lossless — it preserves the small Hebrew glyphs and 1px UI strokes
    // that determine how well the model reads the conversation. We try PNG at
    // descending dimensions first, then fall back to JPEG only when bandwidth
    // forces it.
    for dimension in [preferredGeminiScreenshotDimension, fallbackGeminiScreenshotDimension] {
      let scaled = resizedImageIfNeeded(image, maxDimension: dimension)
      if let pngData = scaled.pngData(), pngData.count <= preferredGeminiScreenshotBytes {
        return (pngData, "image/png")
      }
    }

    let highQualityJpeg = resizedImageIfNeeded(image, maxDimension: preferredGeminiScreenshotDimension)
    for quality in [CGFloat(0.92), 0.86, 0.8, 0.74] {
      if let jpegData = highQualityJpeg.jpegData(compressionQuality: quality),
        jpegData.count <= preferredGeminiScreenshotBytes
      {
        return (jpegData, "image/jpeg")
      }
    }

    let compactImage = resizedImageIfNeeded(image, maxDimension: lowQualityGeminiScreenshotDimension)
    for quality in [CGFloat(0.78), 0.7, 0.62, 0.55, 0.48] {
      if let jpegData = compactImage.jpegData(compressionQuality: quality),
        jpegData.count <= maxGeminiScreenshotBytes
      {
        return (jpegData, "image/jpeg")
      }
    }

    throw NSError(domain: "ChatmenKeyboard", code: 7, userInfo: [
      NSLocalizedDescriptionKey: "The latest screenshot is too large to analyze."
    ])
  }

  private func resizedImageIfNeeded(_ image: UIImage, maxDimension: CGFloat) -> UIImage {
    let currentMaxDimension = max(image.size.width, image.size.height)
    guard currentMaxDimension > maxDimension else {
      return image
    }

    let scale = maxDimension / currentMaxDimension
    let targetSize = CGSize(
      width: max(image.size.width * scale, 1),
      height: max(image.size.height * scale, 1)
    )

    let format = UIGraphicsImageRendererFormat.default()
    format.scale = 1
    let renderer = UIGraphicsImageRenderer(size: targetSize, format: format)
    return renderer.image { _ in
      image.draw(in: CGRect(origin: .zero, size: targetSize))
    }
  }

  private func normalizedImageMimeType(from dataUTI: String?, data: Data) -> String {
    if let dataUTI,
      let resolvedType = UTType(importedAs: dataUTI).preferredMIMEType
    {
      return normalizeGeminiMimeType(resolvedType)
    }

    if data.starts(with: Data([0x89, 0x50, 0x4E, 0x47])) {
      return "image/png"
    }

    if data.starts(with: Data([0xFF, 0xD8, 0xFF])) {
      return "image/jpeg"
    }

    if data.count >= 12 {
      let prefix = String(decoding: data.prefix(12), as: UTF8.self)
      if prefix.hasPrefix("RIFF"), prefix.contains("WEBP") {
        return "image/webp"
      }
    }

    return "image/jpeg"
  }

  private func normalizeGeminiMimeType(_ mimeType: String) -> String {
    switch mimeType.lowercased() {
    case "image/jpg":
      return "image/jpeg"
    case "image/jpeg", "image/png", "image/webp":
      return mimeType.lowercased()
    default:
      return "image/jpeg"
    }
  }

  private func parseGeminiResult(_ rawText: String) throws -> ChatmenSuggestionResult {
    let cleaned = rawText
      .replacingOccurrences(of: "```json", with: "")
      .replacingOccurrences(of: "```", with: "")
      .trimmingCharacters(in: .whitespacesAndNewlines)

    guard
      let start = cleaned.firstIndex(of: "{"),
      let end = cleaned.lastIndex(of: "}")
    else {
      return ChatmenSuggestionResult(
        isRelevant: true,
        message: "",
        options: cleaned
          .split(separator: "\n")
          .map { String($0).trimmingCharacters(in: .whitespacesAndNewlines) }
          .filter { !$0.isEmpty }
          .prefix(8)
          .map { $0 }
      )
    }

    let jsonText = String(cleaned[start...end])
    let object = try JSONSerialization.jsonObject(with: Data(jsonText.utf8), options: []) as? [String: Any]
    let isRelevant = object?["isRelevant"] as? Bool ?? true
    let rawMessage = (object?["message"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    let options = ((object?["options"] as? [String]) ?? [])
      .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
      .filter { !$0.isEmpty }
    let message = rawMessage.isEmpty && isRelevant ? "" : rawMessage

    return ChatmenSuggestionResult(
      isRelevant: isRelevant,
      message: message.isEmpty ? "No reply suggestions were returned." : message,
      options: Array(options.prefix(10))
    )
  }

  private func emojis(for category: ChatmenEmojiCategory) -> [String] {
    switch category {
    case .recent:
      return recentEmojis
    case .smileys:
      return ["😀","😄","😁","😆","😅","😂","🙂","😉","😊","😍","😘","😎","🤔","😴","😭","🥹","😤","🙃","🤭","😇","😏","😌","🥰","😜","🤍","🔥","✨","👀","🙌","🥳","🤝","💯","😮","😬","😳","🥲","🤷","🤗","😵","🫶","😶","😐","😔","😢","🤨","😡","🤯","🥶"]
    case .animals:
      return ["🐶","🐱","🐭","🐹","🐰","🦊","🐻","🐼","🐨","🐯","🦁","🐮","🐷","🐸","🐵","🐔","🐧","🐦","🐤","🦄","🐺","🐗","🐴","🦋","🐝","🐢","🐬","🐙","🦖","🐍","🦓","🦬","🦒","🐘","🐫","🐪","🦥","🦦","🐇","🪿","🪼","🦚","🦩","🐿️","🦔","🐾","🐟","🐠"]
    case .food:
      return ["🍏","🍎","🍐","🍊","🍋","🍌","🍉","🍇","🍓","🫐","🍒","🍑","🥭","🍍","🥥","🥝","🍅","🥑","🥦","🌽","🥕","🫑","🍔","🍟","🍕","🌮","🌯","🥪","🍝","🍣","🍜","🍩","🍪","🎂","🍫","🍿","🥤","☕️","🍵","🥂","🍺","🍷","🥛","🧃","🍳","🥞","🧁","🍓"]
    case .travel:
      return ["🚗","🚕","🚙","🚌","🚎","🏎️","🚓","🚑","🚒","🚐","🛻","🚚","✈️","🛫","🛬","🚁","⛵️","🚤","🛳️","🚀","🌍","🌎","🌏","🏖️","🏝️","🏕️","🏜️","🏔️","🗽","🗼","🏰","🏟️","🏙️","🌆","🌃","🌁","🎡","🎢","🚏","🚦","🛣️","⛽️","🧭","🗺️","🏠","🏡","🏨","🛎️"]
    case .activities:
      return ["🏆","🥇","🥈","🥉","⚽️","🏀","🏈","⚾️","🎾","🏐","🎱","🏓","🏸","🥊","🥋","🎯","🎮","🎲","🧩","🎳","🎤","🎧","🎸","🎹","🥁","🎻","🎬","📸","📚","🧘","🏋️","🤸","🏄","🚴","🎨","🪩","🎟️","🎭","🎪","🕹️","🃏","🎰","🪄","🥏","🏹","🎣","🥾","🛹"]
    case .objects:
      return ["💡","📱","💻","⌚️","🎧","📷","📹","🖨️","🕹️","⌨️","🖱️","💿","📀","📎","📌","📍","📓","📔","📕","📗","📘","📙","🧠","🫀","💼","🧳","🔑","🪪","💳","🪙","🧸","🛏️","🪞","🛋️","🚿","🪥","🧴","🪮","💄","💍","💎","🔮","🧿","🕯️","🧯","🪫","🔋","📡"]
    case .symbols:
      return ["✨","❤️","🧡","💛","💚","💙","💜","🖤","🤍","🤎","💔","❣️","💕","💞","💓","💗","💖","💘","💝","🔥","⭐️","🌟","💫","⚡️","☀️","🌙","☁️","❄️","☔️","✅","❌","⭕️","❗️","❓","‼️","💯","🔁","🔄","🔒","🔓","📍","🔗","➕","➖","➗","✖️","↗️","↩️"]
    }
  }
}

private extension Optional where Wrapped == String {
  var isNilOrEmpty: Bool {
    switch self {
    case .none:
      return true
    case .some(let value):
      return value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }
  }
}

// MARK: - Token refresh
//
// The keyboard cannot wake the host app, so when the cached Supabase access
// token expires it refreshes itself by calling Supabase's auth endpoint
// directly with the refresh token + publishable (anon) key the host pushed
// into shared UserDefaults. Successful refresh persists the rotated tokens
// back to shared storage so the host adopts them on next foreground (see
// `getProxyConfig` in ChatmenKeyboardModule.m / chatmen-keyboard.ts).
//
// Refreshes are serialized through an actor — Supabase rotates the refresh
// token on use and rejects concurrent reuse, so two parallel refreshes would
// race and one would 400.

/// Writes refreshed tokens back to the keyboard's shared UserDefaults. Free
/// function (not a method) so it can be called from a `@Sendable` context
/// without capturing the MainActor-isolated `KeyboardViewController` self.
fileprivate func persistRefreshedProxyConfigToSharedDefaults(
  _ config: ChatmenProxyConfig,
  appGroupIdentifier: String
) {
  let defaults = UserDefaults(suiteName: appGroupIdentifier)
  defaults?.set(config.accessToken, forKey: "keyboard.proxyAccessToken")
  defaults?.set(config.expiresAtMs, forKey: "keyboard.proxyTokenExpiresAt")
  if !config.refreshToken.isEmpty {
    defaults?.set(config.refreshToken, forKey: "keyboard.proxyRefreshToken")
  }
  defaults?.synchronize()
}

fileprivate struct ChatmenProxyConfig: Sendable {
  let supabaseUrl: String
  var accessToken: String
  var expiresAtMs: Double
  var refreshToken: String
  let supabaseAnonKey: String

  var isAccessTokenUsable: Bool {
    if accessToken.isEmpty { return false }
    if expiresAtMs <= 0 { return true }
    return expiresAtMs > Date().timeIntervalSince1970 * 1000 + 60_000
  }

  var canRefresh: Bool {
    return !refreshToken.isEmpty && !supabaseAnonKey.isEmpty
  }
}

fileprivate actor TokenRefreshCoordinator {
  static let shared = TokenRefreshCoordinator()

  private var inflight: Task<ChatmenProxyConfig?, Never>?

  func refresh(
    config: ChatmenProxyConfig,
    session: URLSession,
    persist: @escaping @Sendable (ChatmenProxyConfig) -> Void
  ) async -> ChatmenProxyConfig? {
    if let existing = inflight {
      return await existing.value
    }

    let task = Task<ChatmenProxyConfig?, Never> {
      return await Self.performRefresh(config: config, session: session, persist: persist)
    }
    inflight = task
    let result = await task.value
    inflight = nil
    return result
  }

  private static func performRefresh(
    config: ChatmenProxyConfig,
    session: URLSession,
    persist: @escaping @Sendable (ChatmenProxyConfig) -> Void
  ) async -> ChatmenProxyConfig? {
    let trimmed = config.supabaseUrl.trimmingCharacters(in: CharacterSet(charactersIn: "/ "))
    guard let url = URL(string: "\(trimmed)/auth/v1/token?grant_type=refresh_token") else {
      NSLog("[Chatmen] refresh: invalid Supabase URL=%@", config.supabaseUrl)
      return nil
    }

    var request = URLRequest(url: url)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue(config.supabaseAnonKey, forHTTPHeaderField: "apikey")
    request.timeoutInterval = 20

    let body: [String: Any] = ["refresh_token": config.refreshToken]
    request.httpBody = try? JSONSerialization.data(withJSONObject: body, options: [])

    do {
      let (data, response) = try await session.data(for: request)
      guard let http = response as? HTTPURLResponse else {
        NSLog("[Chatmen] refresh: non-HTTP response")
        return nil
      }
      if !(200..<300).contains(http.statusCode) {
        let preview = String(data: data.prefix(400), encoding: .utf8) ?? "<binary>"
        NSLog("[Chatmen] refresh: HTTP %d body=%@", http.statusCode, preview)
        return nil
      }
      guard
        let parsed = try? JSONSerialization.jsonObject(with: data, options: []) as? [String: Any],
        let newAccessToken = (parsed["access_token"] as? String)?
          .trimmingCharacters(in: .whitespacesAndNewlines),
        !newAccessToken.isEmpty
      else {
        NSLog("[Chatmen] refresh: missing access_token in response")
        return nil
      }

      // Supabase returns `expires_in` in seconds; convert to absolute ms to
      // match the format the host writes via setProxyConfig.
      let expiresInSeconds = (parsed["expires_in"] as? Double)
        ?? Double((parsed["expires_in"] as? Int) ?? 3600)
      let newExpiresAtMs = Date().timeIntervalSince1970 * 1000 + expiresInSeconds * 1000

      let rotatedRefreshToken = ((parsed["refresh_token"] as? String) ?? "")
        .trimmingCharacters(in: .whitespacesAndNewlines)

      var refreshed = config
      refreshed.accessToken = newAccessToken
      refreshed.expiresAtMs = newExpiresAtMs
      if !rotatedRefreshToken.isEmpty {
        refreshed.refreshToken = rotatedRefreshToken
      }

      persist(refreshed)
      NSLog("[Chatmen] refresh: succeeded (expiresAt=%.0f)", newExpiresAtMs)
      return refreshed
    } catch {
      NSLog("[Chatmen] refresh: network error %@", error.localizedDescription)
      return nil
    }
  }
}
