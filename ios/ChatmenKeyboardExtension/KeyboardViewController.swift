import Photos
import UIKit
import UniformTypeIdentifiers

private let maxGeminiScreenshotBytes = 5 * 1024 * 1024
private let preferredGeminiScreenshotBytes = 1_500_000
private let preferredGeminiScreenshotDimension: CGFloat = 1400
private let fallbackGeminiScreenshotDimension: CGFloat = 1180
private let geminiRequestTimeout: TimeInterval = 60
private let geminiResourceTimeout: TimeInterval = 120
private let screenshotNotificationName = Notification.Name("UIApplicationUserDidTakeScreenshotNotification")
private let screenshotRecencyWindow: TimeInterval = 60
private let screenshotReplyCount = 8
private let screenshotDetectedBannerText = "\u{2190} Screenshot detected. Tap to start!"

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
    case .recent: return "Ã°Å¸â€¢Ëœ"
    case .smileys: return "Ã°Å¸â„¢â€š"
    case .animals: return "Ã°Å¸ÂÂ»"
    case .food: return "Ã°Å¸Ââ€"
    case .travel: return "Ã°Å¸Å¡â€”"
    case .activities: return "Ã°Å¸Ââ€ "
    case .objects: return "Ã°Å¸â€™Â¡"
    case .symbols: return "Ã¢Å“Â¨"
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

    isUserInteractionEnabled = false

    fallbackLabel.textColor = .white
    fallbackLabel.numberOfLines = 1
    fallbackLabel.adjustsFontSizeToFitWidth = true
    fallbackLabel.minimumScaleFactor = 0.72
    fallbackLabel.lineBreakMode = .byTruncatingTail
    fallbackLabel.layer.contentsScale = UIScreen.main.scale
    fallbackLabel.backgroundColor = .clear

    gradientHostView.isUserInteractionEnabled = false
    gradientHostView.backgroundColor = .clear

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
    gradientLayer.locations = [0, 0.3, 0.39, 0.46, 0.5, 0.54, 0.61, 0.7, 1].map {
      NSNumber(value: $0)
    }
    gradientLayer.startPoint = CGPoint(x: 0, y: 0.5)
    gradientLayer.endPoint = CGPoint(x: 1, y: 0.5)

    maskLabel.textColor = .white
    maskLabel.backgroundColor = .clear
    maskLabel.numberOfLines = 1
    maskLabel.adjustsFontSizeToFitWidth = true
    maskLabel.minimumScaleFactor = 0.72
    maskLabel.lineBreakMode = .byTruncatingTail
    maskLabel.layer.contentsScale = UIScreen.main.scale

    addSubview(fallbackLabel)
    addSubview(gradientHostView)
    gradientHostView.layer.addSublayer(gradientLayer)
    gradientHostView.mask = maskLabel
  }

  required init?(coder: NSCoder) {
    fatalError("init(coder:) has not been implemented")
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
final class KeyboardViewController: UIInputViewController, PHPhotoLibraryChangeObserver {
  private let appGroupIdentifier = "group.com.dply.chatmen.shared"
  private let activePersonaKey = "keyboard.activePersona"
  private let geminiApiKeyKey = "keyboard.geminiApiKey"
  private let geminiModelKey = "keyboard.geminiModel"
  private let lastUsedAtKey = "keyboard.lastUsedAt"
  private let hasFullAccessKey = "keyboard.hasFullAccess"
  private let lastSeenScreenshotIdentifierKey = "keyboard.lastSeenScreenshotIdentifier"
  private let keyboardLanguageKey = "keyboard.language"

  private let rootStack = UIStackView()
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
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    refreshSharedState()
    markKeyboardAsUsed()
    refreshKeyboardBackdropAppearance()
    startScreenshotRefreshTimerIfNeeded()
    refreshLatestScreenshotCandidate(showOnlyIfRecent: true, allowSimulatorFallback: isRunningInSimulator)
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    refreshKeyboardBackdropAppearance()
  }

  override func textDidChange(_ textInput: UITextInput?) {
    super.textDidChange(textInput)
    refreshSharedState()
    markKeyboardAsUsed()
  }

  override func viewWillDisappear(_ animated: Bool) {
    super.viewWillDisappear(animated)
    suggestionTask?.cancel()
    screenshotRefreshTimer?.invalidate()
    screenshotRefreshTimer = nil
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
      rootStack.leadingAnchor.constraint(equalTo: view.leadingAnchor, constant: 6),
      rootStack.trailingAnchor.constraint(equalTo: view.trailingAnchor, constant: -6),
      rootStack.bottomAnchor.constraint(equalTo: view.bottomAnchor, constant: -6),
    ])
  }

  private func setupTopBar() {
    topBar.axis = .horizontal
    topBar.alignment = .center
    topBar.spacing = 10

    configureBrandButton(brandButton)
    brandButton.addTarget(self, action: #selector(handleBrandTap), for: .touchUpInside)

    topBarCenterContainer.translatesAutoresizingMaskIntoConstraints = false
    topBarCenterContainer.isUserInteractionEnabled = false
    topBarCenterContainer.heightAnchor.constraint(equalToConstant: 34).isActive = true

    titleLabel.textColor = .white
    titleLabel.font = .systemFont(ofSize: 15, weight: .semibold)
    titleLabel.adjustsFontSizeToFitWidth = true
    titleLabel.minimumScaleFactor = 0.8
    titleLabel.textAlignment = .left
    titleLabel.numberOfLines = 1
    titleLabel.isHidden = true
    titleLabel.translatesAutoresizingMaskIntoConstraints = false

    screenshotBannerLabel.font = .systemFont(ofSize: 13, weight: .semibold)
    screenshotBannerLabel.minimumScaleFactor = 0.7
    screenshotBannerLabel.textAlignment = .left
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

    configureUtilityButton(composeButton, symbolName: "square.and.pencil")
    composeButton.addTarget(self, action: #selector(handleComposeTap), for: .touchUpInside)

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

    assistantScrollView.showsVerticalScrollIndicator = false
    assistantScrollView.backgroundColor = .clear
    assistantScrollView.translatesAutoresizingMaskIntoConstraints = false

    assistantStack.axis = .vertical
    assistantStack.spacing = 10
    assistantStack.translatesAutoresizingMaskIntoConstraints = false

    assistantContainer.addSubview(assistantScrollView)
    assistantScrollView.addSubview(assistantStack)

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
    button.widthAnchor.constraint(equalToConstant: 34).isActive = true
    button.heightAnchor.constraint(equalToConstant: 34).isActive = true
    button.backgroundColor = UIColor(red: 0.95, green: 0.36, blue: 0.34, alpha: 1)
    button.tintColor = .white
    button.layer.cornerRadius = 17
    let image = UIImage(systemName: symbolName, withConfiguration: UIImage.SymbolConfiguration(pointSize: 14, weight: .semibold))
    button.setImage(image, for: .normal)
  }

  private func configureBrandButton(_ button: UIButton) {
    configureUtilityButton(button, symbolName: "sparkles")
    button.tintColor = .white
    button.contentEdgeInsets = UIEdgeInsets(top: 6, left: 6, bottom: 6, right: 6)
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

  private func renderAssistant() {
    updateTopLabel()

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
      spinner.color = UIColor(red: 0.95, green: 0.36, blue: 0.34, alpha: 1)
      spinner.startAnimating()
      spinner.translatesAutoresizingMaskIntoConstraints = false

      let label = UILabel()
      label.text = message
      label.textColor = .white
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
      label.textColor = .white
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
    }
  }

  private func makeSuggestionCard(_ text: String) -> UIView {
    let card = UIView()
    card.backgroundColor = UIColor(red: 0.17, green: 0.16, blue: 0.18, alpha: 1)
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
    label.textColor = .white
    label.font = .systemFont(ofSize: 16, weight: .medium)
    label.numberOfLines = 0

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

      let imageView = UIImageView(image: wordmark.withRenderingMode(.alwaysOriginal))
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
    brand.textColor = UIColor(red: 0.95, green: 0.36, blue: 0.34, alpha: 1)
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
    rowOne.setItems(makeLiteralRow(["Ã‚Â£","Ã¢â€šÂ¬","Ã‚Â¥","Ã‚Â¢","Ã‚Â©","Ã‚Â®","Ã¢â€žÂ¢","~","Ã‚Â¿","Ã‚Â¡"]))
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
      ? UIColor(red: 0.39, green: 0.39, blue: 0.42, alpha: 1)
      : UIColor(red: 0.17, green: 0.16, blue: 0.18, alpha: 1)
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
    button.setTitle("space", for: .normal)
    button.setTitleColor(UIColor(white: 0.86, alpha: 1), for: .normal)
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
    button.tintColor = .white
    button.addAction(UIAction { [weak self] _ in
      self?.textDocumentProxy.insertText("\n")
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
    button.tintColor = .white
    button.addTarget(self, action: #selector(handleNextKeyboardTap), for: .touchUpInside)
    button.isHidden = !needsInputModeSwitchKey
    return button
  }

  private func makeKeyButton(symbol: String, action: Selector) -> UIButton {
    let button = baseKeyButton()
    let image = UIImage(systemName: symbol, withConfiguration: UIImage.SymbolConfiguration(pointSize: 16, weight: .semibold))
    button.setImage(image, for: .normal)
    button.tintColor = .white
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
    button.backgroundColor = UIColor(red: 0.35, green: 0.35, blue: 0.37, alpha: 1)
    button.layer.cornerRadius = 7
    button.setTitleColor(.white, for: .normal)
    button.titleLabel?.font = .systemFont(ofSize: 22, weight: .semibold)
    button.titleLabel?.adjustsFontSizeToFitWidth = true
    button.titleLabel?.minimumScaleFactor = 0.8
    return button
  }

  private func insertText(_ text: String?) {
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
      let message = "Allow Full Access in iOS keyboard settings to use Chatmen replies."
      cachedNotice = message
      showAssistantNotice(message)
      return
    }

    guard let context = currentConversationContext() else {
      let notice = "Type or paste a conversation, then tap Chatmen for reply suggestions."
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
    showAssistantLoading("Thinking up replies...")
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
    showAssistantLoading("Analyzing screenshot...")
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
      cachedNoticeTitle = "NEED A CHAT SCREENSHOT"
    }

    let message = result.message.isEmpty
      ? "This screenshot does not look like a conversation I can reply to."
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
          "LIVE ANALYSIS ERROR",
          "Live analysis timed out. Check your connection and try again."
        )
      case .notConnectedToInternet, .networkConnectionLost, .cannotConnectToHost, .cannotFindHost, .dnsLookupFailed:
        return (
          "LIVE ANALYSIS ERROR",
          "Live analysis could not reach Gemini. Check your internet connection and try again."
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
          "LIVE ANALYSIS ERROR",
          "Live analysis could not process this screenshot image. Take a clearer screenshot and try again."
        )
      }

      switch nsError.code {
      case 400, 401, 403:
        return (
          "LIVE ANALYSIS ERROR",
          "Live analysis was rejected by Gemini. Check the shared API key and model configuration."
        )
      case 408, 504:
        return (
          "LIVE ANALYSIS ERROR",
          "Live analysis timed out. Try again in a moment."
        )
      case 429:
        return (
          "LIVE ANALYSIS ERROR",
          "Live analysis is rate-limited right now. Wait a moment and try again."
        )
      case 500...599:
        return (
          "LIVE ANALYSIS ERROR",
          "Live analysis is temporarily unavailable. Try again in a moment."
        )
      default:
        break
      }
    }

    let message = nsError.localizedDescription.trimmingCharacters(in: .whitespacesAndNewlines)
    return (
      "LIVE ANALYSIS ERROR",
      message.isEmpty ? "Live analysis failed. Try again." : message
    )
  }

  private func requestRecentScreenshotSuggestionsIfNeeded() async -> Bool {
    guard hasFullAccess else {
      let message = "Allow Full Access in iOS keyboard settings so Chatmen can analyze screenshots."
      cachedNotice = message
      showAssistantNotice(message)
      return true
    }

    let hasPhotoAccess = await ensurePhotoLibraryAccessForScreenshot()
    guard hasPhotoAccess else {
      let message = "Allow Photos access in iPhone Settings so Chatmen can analyze your latest screenshot."
      cachedNotice = message
      showAssistantNotice(message)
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
      title = "NO SCREENSHOT FOUND"
      message = "No screenshot was found in Simulator Photos yet. If it is visible there, tap Chatmen again and Chatmen will use the latest image from the simulator photo library."
    } else {
      title = "TAKE A SCREENSHOT TO START"
      message = "Take a screenshot, then tap Chatmen to analyze it."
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
    assistantHeaderText = "ANALYZING..."
    assistantState = .loading(message)
    renderAssistant()
  }

  private func showAssistantSuggestions(_ suggestions: [String]) {
    assistantHeaderText = "SAY THIS INSTEAD"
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
    let defaults = UserDefaults(suiteName: appGroupIdentifier)
    let apiKey = defaults?.string(forKey: geminiApiKeyKey)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    let modelValue = defaults?.string(forKey: geminiModelKey)
    let model = modelValue.isNilOrEmpty ? "gemini-2.5-flash" : (modelValue ?? "gemini-2.5-flash")

    guard !apiKey.isEmpty else {
      throw NSError(domain: "ChatmenKeyboard", code: 1, userInfo: [
        NSLocalizedDescriptionKey: "Gemini API key is missing in the shared Chatmen config."
      ])
    }

    var request = URLRequest(url: URL(string: "https://generativelanguage.googleapis.com/v1beta/models/\(model):generateContent")!)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue(apiKey, forHTTPHeaderField: "x-goog-api-key")
    request.timeoutInterval = geminiRequestTimeout

    request.httpBody = try JSONSerialization.data(withJSONObject: body, options: [])

    let (data, response) = try await geminiSession.data(for: request)
    guard let httpResponse = response as? HTTPURLResponse else {
      throw NSError(domain: "ChatmenKeyboard", code: 2, userInfo: [
        NSLocalizedDescriptionKey: "Gemini returned an invalid response."
      ])
    }

    let root = (try? JSONSerialization.jsonObject(with: data, options: [])) as? [String: Any]
    guard (200..<300).contains(httpResponse.statusCode) else {
      let message =
        ((root?["error"] as? [String: Any])?["message"] as? String)?
          .trimmingCharacters(in: .whitespacesAndNewlines) ??
        "Gemini HTTP \(httpResponse.statusCode)"
      throw NSError(domain: "ChatmenKeyboard", code: httpResponse.statusCode, userInfo: [
        NSLocalizedDescriptionKey: message
      ])
    }

    let candidates = root?["candidates"] as? [[String: Any]]
    let parts = candidates?.first?["content"] as? [String: Any]
    let textParts = parts?["parts"] as? [[String: Any]]
    let rawText = textParts?
      .compactMap { $0["text"] as? String }
      .joined()
      .trimmingCharacters(in: .whitespacesAndNewlines) ?? ""

    if rawText.isEmpty {
      throw NSError(domain: "ChatmenKeyboard", code: 3, userInfo: [
        NSLocalizedDescriptionKey: "Gemini returned an empty response."
      ])
    }

    return try parseGeminiResult(rawText)
  }

  private func makeGeminiConversationRequestBody(
    context: String,
    personaLabel: String?
  ) -> [String: Any] {
    let systemInstruction = buildSystemInstruction(personaLabel: personaLabel)
    return [
      "system_instruction": [
        "parts": [
          [
            "text": systemInstruction
          ]
        ]
      ],
      "generationConfig": [
        "responseMimeType": "application/json",
        "temperature": 0.85,
        "candidateCount": 1,
        "maxOutputTokens": 256,
        "thinkingConfig": [
          "thinkingBudget": 0
        ]
      ],
      "contents": [
        [
          "role": "user",
          "parts": [
            [
              "text": "Analyze this conversation context and return 6 natural reply options I could send next. Context: \(context)"
            ]
          ]
        ]
      ]
    ]
  }

  private func makeGeminiScreenshotRequestBody(
    payload: ChatmenScreenshotPayload,
    context: String?,
    personaLabel: String?
  ) -> [String: Any] {
    return [
      "system_instruction": [
        "parts": [
          [
            "text": buildScreenshotSystemInstruction(personaLabel: personaLabel)
          ]
        ]
      ],
      "generationConfig": [
        "responseMimeType": "application/json",
        "temperature": 0.82,
        "candidateCount": 1,
        "maxOutputTokens": 384,
        "thinkingConfig": [
          "thinkingBudget": 0
        ]
      ],
      "contents": [
        [
          "role": "user",
          "parts": [
            [
              "text": buildScreenshotUserPrompt(context: context)
            ],
            [
              "inline_data": [
                "mime_type": payload.mimeType,
                "data": payload.base64
              ]
            ]
          ]
        ]
      ]
    ]
  }

  private func buildSystemInstruction(personaLabel: String?) -> String {
    let personaInstruction: String
    if let personaLabel, !personaLabel.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      personaInstruction = "Adopt the \"\(personaLabel)\" persona. \(personaDescription(for: personaLabel))"
    } else {
      personaInstruction = "Use the best fitting tone for the conversation."
    }

    return [
      "You are Chatmen, an iOS keyboard texting assistant.",
      "Read the provided conversation context and generate JSON only.",
      "Return exactly this shape: {\"isRelevant\":true,\"message\":\"...\",\"options\":[\"...\",\"...\"]}.",
      "If the context is not conversational or reply suggestions do not make sense, set isRelevant to false, set message to a short explanation, and return options as an empty array.",
      "If relevant, return between 6 and 8 concise reply options.",
      "Every option must be natural, text-ready, different from the others, and under 160 characters.",
      "No markdown. No numbering. No extra prose outside JSON.",
      personaInstruction
    ].joined(separator: " ")
  }

  private func buildScreenshotSystemInstruction(personaLabel: String?) -> String {
    let personaInstruction: String
    if let personaLabel, !personaLabel.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      personaInstruction = "Adopt the \"\(personaLabel)\" persona. \(personaDescription(for: personaLabel)) Keep replies specific to the screenshot."
    } else {
      personaInstruction = "Use the best fitting tone for the conversation shown in the screenshot."
    }

    return [
      "You are Chatmen, an iOS keyboard texting assistant.",
      "Analyze the attached screenshot.",
      "First decide whether it is actually a conversation screenshot, chat thread, DM, dating app chat, or a profile or social context where reply suggestions make sense.",
      "Return exactly this shape: {\"isRelevant\":true,\"message\":\"...\",\"options\":[\"...\",\"...\"]}.",
      "If the screenshot is not a conversation or social context, set isRelevant to false, set message to a short explanation, and return options as an empty array.",
      "If the screenshot is relevant, return exactly \(screenshotReplyCount) concise reply options.",
      "Every option must be natural, message-ready, different from the others, and under 160 characters.",
      "Base each option on the actual screenshot details, names, tone, and topic when visible.",
      "No markdown. No numbering. No extra prose outside JSON.",
      personaInstruction
    ].joined(separator: " ")
  }

  private func buildScreenshotUserPrompt(context: String?) -> String {
    let trimmedContext = context?.trimmingCharacters(in: .whitespacesAndNewlines)
    let contextBlock = trimmedContext.flatMap { value in
      value.isEmpty ? nil : "Use this extra context if it helps: \"\(value)\"."
    } ?? ""

    return "Analyze this screenshot and give me \(screenshotReplyCount) strong, screenshot-specific reply options I could send next. \(contextBlock)".trimmingCharacters(in: .whitespacesAndNewlines)
  }

  private func personaDescription(for label: String) -> String {
    switch label.trimmingCharacters(in: .whitespacesAndNewlines) {
    case "Balanced":
      return "Stay grounded, calm, and easy to reply to."
    case "Pickup":
      return "Use bold flirt energy, sharper lines, and playful confidence."
    case "Friendly":
      return "Keep the tone warm, open, and approachable."
    case "Romantic":
      return "Lean soft, intimate, and emotionally warm."
    case "Banter":
      return "Use jokes, teasing, and quick playful back-and-forth."
    case "Diplomat":
      return "Handle sensitive moments with grace, composure, and tact."
    case "Socialite":
      return "Be polished, socially fluid, and group-savvy."
    default:
      return "Match the persona name while keeping replies natural and message-ready."
    }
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
    let preferredImage = resizedImageIfNeeded(image, maxDimension: preferredGeminiScreenshotDimension)
    let preferredQualities: [CGFloat] = [0.88, 0.8, 0.72, 0.64]

    for quality in preferredQualities {
      if let jpegData = preferredImage.jpegData(compressionQuality: quality),
        jpegData.count <= preferredGeminiScreenshotBytes
      {
        return (jpegData, "image/jpeg")
      }
    }

    let compactImage = resizedImageIfNeeded(preferredImage, maxDimension: fallbackGeminiScreenshotDimension)
    let fallbackQualities: [CGFloat] = [0.74, 0.66, 0.58, 0.5, 0.42]
    for quality in fallbackQualities {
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
      return ["Ã°Å¸Ëœâ‚¬","Ã°Å¸Ëœâ€ž","Ã°Å¸ËœÂ","Ã°Å¸Ëœâ€ ","Ã°Å¸Ëœâ€¦","Ã°Å¸Ëœâ€š","Ã°Å¸â„¢â€š","Ã°Å¸Ëœâ€°","Ã°Å¸ËœÅ ","Ã°Å¸ËœÂ","Ã°Å¸ËœËœ","Ã°Å¸ËœÅ½","Ã°Å¸Â¤â€","Ã°Å¸ËœÂ´","Ã°Å¸ËœÂ­","Ã°Å¸Â¥Â¹","Ã°Å¸ËœÂ¤","Ã°Å¸â„¢Æ’","Ã°Å¸Â¤Â­","Ã°Å¸Ëœâ€¡","Ã°Å¸ËœÂ","Ã°Å¸ËœÅ’","Ã°Å¸Â¥Â°","Ã°Å¸ËœÅ“","Ã°Å¸Â¤Â","Ã°Å¸â€Â¥","Ã¢Å“Â¨","Ã°Å¸â€˜â‚¬","Ã°Å¸â„¢Å’","Ã°Å¸Â¥Â³","Ã°Å¸Â¤Â","Ã°Å¸â€™Â¯","Ã°Å¸ËœÂ®","Ã°Å¸ËœÂ¬","Ã°Å¸ËœÂ³","Ã°Å¸Â¥Â²","Ã°Å¸Â¤Â·","Ã°Å¸Â¤â€”","Ã°Å¸ËœÂµ","Ã°Å¸Â«Â¶","Ã°Å¸ËœÂ¶","Ã°Å¸ËœÂ","Ã°Å¸Ëœâ€","Ã°Å¸ËœÂ¢","Ã°Å¸Â¤Â¨","Ã°Å¸ËœÂ¡","Ã°Å¸Â¤Â¯","Ã°Å¸Â¥Â¶"]
    case .animals:
      return ["Ã°Å¸ÂÂ¶","Ã°Å¸ÂÂ±","Ã°Å¸ÂÂ­","Ã°Å¸ÂÂ¹","Ã°Å¸ÂÂ°","Ã°Å¸Â¦Å ","Ã°Å¸ÂÂ»","Ã°Å¸ÂÂ¼","Ã°Å¸ÂÂ¨","Ã°Å¸ÂÂ¯","Ã°Å¸Â¦Â","Ã°Å¸ÂÂ®","Ã°Å¸ÂÂ·","Ã°Å¸ÂÂ¸","Ã°Å¸ÂÂµ","Ã°Å¸Ââ€","Ã°Å¸ÂÂ§","Ã°Å¸ÂÂ¦","Ã°Å¸ÂÂ¤","Ã°Å¸Â¦â€ž","Ã°Å¸ÂÂº","Ã°Å¸Ââ€”","Ã°Å¸ÂÂ´","Ã°Å¸Â¦â€¹","Ã°Å¸ÂÂ","Ã°Å¸ÂÂ¢","Ã°Å¸ÂÂ¬","Ã°Å¸Ââ„¢","Ã°Å¸Â¦â€“","Ã°Å¸ÂÂ","Ã°Å¸Â¦â€œ","Ã°Å¸Â¦Â¬","Ã°Å¸Â¦â€™","Ã°Å¸ÂËœ","Ã°Å¸ÂÂ«","Ã°Å¸ÂÂª","Ã°Å¸Â¦Â¥","Ã°Å¸Â¦Â¦","Ã°Å¸Ââ€¡","Ã°Å¸ÂªÂ¿","Ã°Å¸ÂªÂ¼","Ã°Å¸Â¦Å¡","Ã°Å¸Â¦Â©","Ã°Å¸ÂÂ¿Ã¯Â¸Â","Ã°Å¸Â¦â€","Ã°Å¸ÂÂ¾","Ã°Å¸ÂÅ¸","Ã°Å¸ÂÂ "]
    case .food:
      return ["Ã°Å¸ÂÂ","Ã°Å¸ÂÅ½","Ã°Å¸ÂÂ","Ã°Å¸ÂÅ ","Ã°Å¸Ââ€¹","Ã°Å¸ÂÅ’","Ã°Å¸Ââ€°","Ã°Å¸Ââ€¡","Ã°Å¸Ââ€œ","Ã°Å¸Â«Â","Ã°Å¸Ââ€™","Ã°Å¸Ââ€˜","Ã°Å¸Â¥Â­","Ã°Å¸ÂÂ","Ã°Å¸Â¥Â¥","Ã°Å¸Â¥Â","Ã°Å¸Ââ€¦","Ã°Å¸Â¥â€˜","Ã°Å¸Â¥Â¦","Ã°Å¸Å’Â½","Ã°Å¸Â¥â€¢","Ã°Å¸Â«â€˜","Ã°Å¸Ââ€","Ã°Å¸ÂÅ¸","Ã°Å¸Ââ€¢","Ã°Å¸Å’Â®","Ã°Å¸Å’Â¯","Ã°Å¸Â¥Âª","Ã°Å¸ÂÂ","Ã°Å¸ÂÂ£","Ã°Å¸ÂÅ“","Ã°Å¸ÂÂ©","Ã°Å¸ÂÂª","Ã°Å¸Å½â€š","Ã°Å¸ÂÂ«","Ã°Å¸ÂÂ¿","Ã°Å¸Â¥Â¤","Ã¢Ëœâ€¢Ã¯Â¸Â","Ã°Å¸ÂÂµ","Ã°Å¸Â¥â€š","Ã°Å¸ÂÂº","Ã°Å¸ÂÂ·","Ã°Å¸Â¥â€º","Ã°Å¸Â§Æ’","Ã°Å¸ÂÂ³","Ã°Å¸Â¥Å¾","Ã°Å¸Â§Â","Ã°Å¸Ââ€œ"]
    case .travel:
      return ["Ã°Å¸Å¡â€”","Ã°Å¸Å¡â€¢","Ã°Å¸Å¡â„¢","Ã°Å¸Å¡Å’","Ã°Å¸Å¡Å½","Ã°Å¸ÂÅ½Ã¯Â¸Â","Ã°Å¸Å¡â€œ","Ã°Å¸Å¡â€˜","Ã°Å¸Å¡â€™","Ã°Å¸Å¡Â","Ã°Å¸â€ºÂ»","Ã°Å¸Å¡Å¡","Ã¢Å“Ë†Ã¯Â¸Â","Ã°Å¸â€ºÂ«","Ã°Å¸â€ºÂ¬","Ã°Å¸Å¡Â","Ã¢â€ºÂµÃ¯Â¸Â","Ã°Å¸Å¡Â¤","Ã°Å¸â€ºÂ³Ã¯Â¸Â","Ã°Å¸Å¡â‚¬","Ã°Å¸Å’Â","Ã°Å¸Å’Å½","Ã°Å¸Å’Â","Ã°Å¸Ââ€“Ã¯Â¸Â","Ã°Å¸ÂÂÃ¯Â¸Â","Ã°Å¸Ââ€¢Ã¯Â¸Â","Ã°Å¸ÂÅ“Ã¯Â¸Â","Ã°Å¸Ââ€Ã¯Â¸Â","Ã°Å¸â€”Â½","Ã°Å¸â€”Â¼","Ã°Å¸ÂÂ°","Ã°Å¸ÂÅ¸Ã¯Â¸Â","Ã°Å¸Ââ„¢Ã¯Â¸Â","Ã°Å¸Å’â€ ","Ã°Å¸Å’Æ’","Ã°Å¸Å’Â","Ã°Å¸Å½Â¡","Ã°Å¸Å½Â¢","Ã°Å¸Å¡Â","Ã°Å¸Å¡Â¦","Ã°Å¸â€ºÂ£Ã¯Â¸Â","Ã¢â€ºÂ½Ã¯Â¸Â","Ã°Å¸Â§Â­","Ã°Å¸â€”ÂºÃ¯Â¸Â","Ã°Å¸ÂÂ ","Ã°Å¸ÂÂ¡","Ã°Å¸ÂÂ¨","Ã°Å¸â€ºÅ½Ã¯Â¸Â"]
    case .activities:
      return ["Ã°Å¸Ââ€ ","Ã°Å¸Â¥â€¡","Ã°Å¸Â¥Ë†","Ã°Å¸Â¥â€°","Ã¢Å¡Â½Ã¯Â¸Â","Ã°Å¸Ââ‚¬","Ã°Å¸ÂË†","Ã¢Å¡Â¾Ã¯Â¸Â","Ã°Å¸Å½Â¾","Ã°Å¸ÂÂ","Ã°Å¸Å½Â±","Ã°Å¸Ââ€œ","Ã°Å¸ÂÂ¸","Ã°Å¸Â¥Å ","Ã°Å¸Â¥â€¹","Ã°Å¸Å½Â¯","Ã°Å¸Å½Â®","Ã°Å¸Å½Â²","Ã°Å¸Â§Â©","Ã°Å¸Å½Â³","Ã°Å¸Å½Â¤","Ã°Å¸Å½Â§","Ã°Å¸Å½Â¸","Ã°Å¸Å½Â¹","Ã°Å¸Â¥Â","Ã°Å¸Å½Â»","Ã°Å¸Å½Â¬","Ã°Å¸â€œÂ¸","Ã°Å¸â€œÅ¡","Ã°Å¸Â§Ëœ","Ã°Å¸Ââ€¹Ã¯Â¸Â","Ã°Å¸Â¤Â¸","Ã°Å¸Ââ€ž","Ã°Å¸Å¡Â´","Ã°Å¸Å½Â¨","Ã°Å¸ÂªÂ©","Ã°Å¸Å½Å¸Ã¯Â¸Â","Ã°Å¸Å½Â­","Ã°Å¸Å½Âª","Ã°Å¸â€¢Â¹Ã¯Â¸Â","Ã°Å¸Æ’Â","Ã°Å¸Å½Â°","Ã°Å¸Âªâ€ž","Ã°Å¸Â¥Â","Ã°Å¸ÂÂ¹","Ã°Å¸Å½Â£","Ã°Å¸Â¥Â¾","Ã°Å¸â€ºÂ¹"]
    case .objects:
      return ["Ã°Å¸â€™Â¡","Ã°Å¸â€œÂ±","Ã°Å¸â€™Â»","Ã¢Å’Å¡Ã¯Â¸Â","Ã°Å¸Å½Â§","Ã°Å¸â€œÂ·","Ã°Å¸â€œÂ¹","Ã°Å¸â€“Â¨Ã¯Â¸Â","Ã°Å¸â€¢Â¹Ã¯Â¸Â","Ã¢Å’Â¨Ã¯Â¸Â","Ã°Å¸â€“Â±Ã¯Â¸Â","Ã°Å¸â€™Â¿","Ã°Å¸â€œâ‚¬","Ã°Å¸â€œÅ½","Ã°Å¸â€œÅ’","Ã°Å¸â€œÂ","Ã°Å¸â€œâ€œ","Ã°Å¸â€œâ€","Ã°Å¸â€œâ€¢","Ã°Å¸â€œâ€”","Ã°Å¸â€œËœ","Ã°Å¸â€œâ„¢","Ã°Å¸Â§Â ","Ã°Å¸Â«â‚¬","Ã°Å¸â€™Â¼","Ã°Å¸Â§Â³","Ã°Å¸â€â€˜","Ã°Å¸ÂªÂª","Ã°Å¸â€™Â³","Ã°Å¸Âªâ„¢","Ã°Å¸Â§Â¸","Ã°Å¸â€ºÂÃ¯Â¸Â","Ã°Å¸ÂªÅ¾","Ã°Å¸â€ºâ€¹Ã¯Â¸Â","Ã°Å¸Å¡Â¿","Ã°Å¸ÂªÂ¥","Ã°Å¸Â§Â´","Ã°Å¸ÂªÂ®","Ã°Å¸â€™â€ž","Ã°Å¸â€™Â","Ã°Å¸â€™Å½","Ã°Å¸â€Â®","Ã°Å¸Â§Â¿","Ã°Å¸â€¢Â¯Ã¯Â¸Â","Ã°Å¸Â§Â¯","Ã°Å¸ÂªÂ«","Ã°Å¸â€â€¹","Ã°Å¸â€œÂ¡"]
    case .symbols:
      return ["Ã¢Å“Â¨","Ã¢ÂÂ¤Ã¯Â¸Â","Ã°Å¸Â§Â¡","Ã°Å¸â€™â€º","Ã°Å¸â€™Å¡","Ã°Å¸â€™â„¢","Ã°Å¸â€™Å“","Ã°Å¸â€“Â¤","Ã°Å¸Â¤Â","Ã°Å¸Â¤Å½","Ã°Å¸â€™â€","Ã¢ÂÂ£Ã¯Â¸Â","Ã°Å¸â€™â€¢","Ã°Å¸â€™Å¾","Ã°Å¸â€™â€œ","Ã°Å¸â€™â€”","Ã°Å¸â€™â€“","Ã°Å¸â€™Ëœ","Ã°Å¸â€™Â","Ã°Å¸â€Â¥","Ã¢Â­ÂÃ¯Â¸Â","Ã°Å¸Å’Å¸","Ã°Å¸â€™Â«","Ã¢Å¡Â¡Ã¯Â¸Â","Ã¢Ëœâ‚¬Ã¯Â¸Â","Ã°Å¸Å’â„¢","Ã¢ËœÂÃ¯Â¸Â","Ã¢Ââ€žÃ¯Â¸Â","Ã¢Ëœâ€Ã¯Â¸Â","Ã¢Å“â€¦","Ã¢ÂÅ’","Ã¢Â­â€¢Ã¯Â¸Â","Ã¢Ââ€”Ã¯Â¸Â","Ã¢Ââ€œ","Ã¢â‚¬Â¼Ã¯Â¸Â","Ã°Å¸â€™Â¯","Ã°Å¸â€Â","Ã°Å¸â€â€ž","Ã°Å¸â€â€™","Ã°Å¸â€â€œ","Ã°Å¸â€œÂ","Ã°Å¸â€â€”","Ã¢Å¾â€¢","Ã¢Å¾â€“","Ã¢Å¾â€”","Ã¢Å“â€“Ã¯Â¸Â","Ã¢â€ â€”Ã¯Â¸Â","Ã¢â€ Â©Ã¯Â¸Â"]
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
