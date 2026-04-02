import UIKit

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

private enum ChatmenAssistantState {
  case hidden
  case loading(String)
  case notice(String)
  case suggestions([String])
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
final class KeyboardViewController: UIInputViewController {
  private let appGroupIdentifier = "group.com.anonymous.chatmen.shared"
  private let activePersonaKey = "keyboard.activePersona"
  private let geminiApiKeyKey = "keyboard.geminiApiKey"
  private let geminiModelKey = "keyboard.geminiModel"
  private let lastUsedAtKey = "keyboard.lastUsedAt"

  private let rootStack = UIStackView()
  private let topBar = UIStackView()
  private let brandButton = UIButton(type: .system)
  private let titleLabel = UILabel()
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
  private var shifted = false
  private var emojiCategory: ChatmenEmojiCategory = .smileys
  private var recentEmojis: [String] = []
  private var assistantState: ChatmenAssistantState = .hidden
  private var suggestionTask: Task<Void, Never>?
  private var cachedContextSignature: String?
  private var cachedSuggestions: [String] = []
  private var cachedNotice: String?
  private var activePersonaLabel: String?

  override func viewDidLoad() {
    super.viewDidLoad()

    view.backgroundColor = .black
    setupRootLayout()
    setupTopBar()
    setupAssistantViews()
    setupKeyboardRows()
    setupEmojiViews()
    installEmojiSwipeRecognizers()
    refreshSharedState()
    renderKeyboard()
    renderAssistant()
    markKeyboardAsUsed()
  }

  override func textDidChange(_ textInput: UITextInput?) {
    super.textDidChange(textInput)
    refreshSharedState()
    markKeyboardAsUsed()
  }

  override func viewWillDisappear(_ animated: Bool) {
    super.viewWillDisappear(animated)
    suggestionTask?.cancel()
  }

  private func setupRootLayout() {
    rootStack.axis = .vertical
    rootStack.spacing = 8
    rootStack.translatesAutoresizingMaskIntoConstraints = false
    view.addSubview(rootStack)

    NSLayoutConstraint.activate([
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

    configureUtilityButton(brandButton, symbolName: "sparkles")
    brandButton.addTarget(self, action: #selector(handleBrandTap), for: .touchUpInside)

    titleLabel.textColor = .white
    titleLabel.font = .systemFont(ofSize: 15, weight: .semibold)
    titleLabel.adjustsFontSizeToFitWidth = true
    titleLabel.minimumScaleFactor = 0.8

    configureUtilityButton(composeButton, symbolName: "square.and.pencil")
    composeButton.addTarget(self, action: #selector(handleComposeTap), for: .touchUpInside)

    topBar.addArrangedSubview(brandButton)
    topBar.addArrangedSubview(titleLabel)
    topBar.addArrangedSubview(composeButton)

    titleLabel.setContentHuggingPriority(.defaultLow, for: .horizontal)
    titleLabel.setContentCompressionResistancePriority(.defaultLow, for: .horizontal)

    rootStack.addArrangedSubview(topBar)
  }

  private func setupAssistantViews() {
    assistantContainer.isHidden = true

    assistantScrollView.showsVerticalScrollIndicator = false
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

    [rowOne, rowTwo, rowThree, rowFour].forEach { row in
      row.translatesAutoresizingMaskIntoConstraints = false
      row.heightAnchor.constraint(equalToConstant: 46).isActive = true
      keyboardContainer.addArrangedSubview(row)
    }

    rootStack.addArrangedSubview(keyboardContainer)
  }

  private func setupEmojiViews() {
    emojiContainer.axis = .vertical
    emojiContainer.spacing = 8
    emojiContainer.isHidden = true

    emojiScrollView.showsVerticalScrollIndicator = false
    emojiScrollView.translatesAutoresizingMaskIntoConstraints = false
    emojiScrollView.heightAnchor.constraint(equalToConstant: 224).isActive = true

    emojiContent.axis = .vertical
    emojiContent.spacing = 6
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

  @objc
  private func handleBrandTap() {
    if case .suggestions(let suggestions) = assistantState, !suggestions.isEmpty {
      showAssistantSuggestions(suggestions)
      return
    }

    if case .notice(let notice) = assistantState, !notice.isEmpty {
      showAssistantNotice(notice)
      return
    }

    if cachedSuggestions.isEmpty, let cachedNotice, !cachedNotice.isEmpty {
      showAssistantNotice(cachedNotice)
      return
    }

    if !cachedSuggestions.isEmpty {
      showAssistantSuggestions(cachedSuggestions)
      return
    }

    requestSuggestions()
  }

  @objc
  private func handleComposeTap() {
    assistantState = .hidden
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
    updateTopLabel()
  }

  private func updateTopLabel() {
    let personaText = activePersonaLabel?.trimmingCharacters(in: .whitespacesAndNewlines)
    if let personaText, !personaText.isEmpty {
      titleLabel.text = "Chatmen • \(personaText)"
    } else {
      titleLabel.text = "Tap Chatmen for replies"
    }
  }

  private func markKeyboardAsUsed() {
    let defaults = UserDefaults(suiteName: appGroupIdentifier)
    defaults?.set(Date().timeIntervalSince1970, forKey: lastUsedAtKey)
  }

  private func renderAssistant() {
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

      let brand = UILabel()
      brand.text = "chatmen"
      brand.textColor = UIColor(red: 0.95, green: 0.36, blue: 0.34, alpha: 1)
      brand.font = .systemFont(ofSize: 24, weight: .bold)
      brand.textAlignment = .center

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
    let button = UIButton(type: .system)
    button.backgroundColor = UIColor(red: 0.17, green: 0.16, blue: 0.18, alpha: 1)
    button.layer.cornerRadius = 12
    button.contentHorizontalAlignment = .leading
    button.contentVerticalAlignment = .center
    button.titleLabel?.numberOfLines = 0
    button.titleLabel?.font = .systemFont(ofSize: 16, weight: .medium)
    button.setTitle(text, for: .normal)
    button.setTitleColor(.white, for: .normal)
    button.contentEdgeInsets = UIEdgeInsets(top: 16, left: 16, bottom: 16, right: 16)
    button.addAction(UIAction { [weak self] _ in
      self?.textDocumentProxy.insertText(text)
      self?.assistantState = .hidden
      self?.renderAssistant()
    }, for: .touchUpInside)
    return button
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
      .init(view: makeKeyButton(symbol: "delete.left", action: #selector(handleBackspaceTap)), weight: 1.15),
    ])
    rowFour.contentInsets = .zero
    rowFour.setItems(bottomRowItems(modeLabel: "123", modeSelector: #selector(handleSymbolsTap)))
  }

  private func renderSymbolKeyboard() {
    rowOne.contentInsets = .zero
    rowOne.setItems(makeLiteralRow(["1","2","3","4","5","6","7","8","9","0"]))
    rowTwo.contentInsets = .zero
    rowTwo.setItems(makeLiteralRow(["@","#","$","-","&","-","+","(",")"], trailingWeight: 1))
    rowThree.contentInsets = .zero
    rowThree.setItems([
      .init(view: makeModeButton("#+="), weight: 1.3),
      .init(view: makeLiteralKey("*"), weight: 1),
      .init(view: makeLiteralKey("\""), weight: 1),
      .init(view: makeLiteralKey("'"), weight: 1),
      .init(view: makeLiteralKey(":"), weight: 1),
      .init(view: makeLiteralKey(";"), weight: 1),
      .init(view: makeLiteralKey("!"), weight: 1),
      .init(view: makeLiteralKey("?"), weight: 1),
      .init(view: makeKeyButton(symbol: "delete.left", action: #selector(handleBackspaceTap)), weight: 1.15),
    ])
    rowFour.contentInsets = .zero
    rowFour.setItems(bottomRowItems(modeLabel: "ABC", modeSelector: #selector(handleAlphaTap)))
  }

  private func renderAltSymbolKeyboard() {
    rowOne.contentInsets = .zero
    rowOne.setItems(makeLiteralRow(["£","€","¥","¢","©","®","™","~","¿","¡"]))
    rowTwo.contentInsets = .zero
    rowTwo.setItems(makeLiteralRow(["[","]","{","}","<",">","^","`","§","¶"]))
    rowThree.contentInsets = .zero
    rowThree.setItems([
      .init(view: makeModeButton("123"), weight: 1.25),
      .init(view: makeLiteralKey(";"), weight: 1),
      .init(view: makeLiteralKey(":"), weight: 1),
      .init(view: makeLiteralKey("/"), weight: 1),
      .init(view: makeLiteralKey("\\"), weight: 1),
      .init(view: makeLiteralKey("|"), weight: 1),
      .init(view: makeLiteralKey("÷"), weight: 1),
      .init(view: makeLiteralKey("×"), weight: 1),
      .init(view: makeKeyButton(symbol: "delete.left", action: #selector(handleBackspaceTap)), weight: 1.15),
    ])
    rowFour.contentInsets = .zero
    rowFour.setItems(bottomRowItems(modeLabel: "abc", modeSelector: #selector(handleAlphaTap)))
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
      .init(view: makeModeButton("ABC", action: #selector(handleAlphaTap)), weight: 1.2),
    ]

    items.append(
      contentsOf: ChatmenEmojiCategory.allCases.map { category in
        .init(view: makeEmojiCategoryButton(category), weight: 1)
      }
    )

    items.append(.init(view: makeKeyButton(symbol: "delete.left", action: #selector(handleBackspaceTap)), weight: 1.15))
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
    return [
      .init(view: makeNextKeyboardButton(), weight: 1),
      .init(view: makeModeButton(modeLabel, action: modeSelector), weight: 1.1),
      .init(view: makeKeyButton(symbol: "face.smiling", action: #selector(handleEmojiTap)), weight: 1),
      .init(view: makeSpaceKey(), weight: 3.2),
      .init(view: makeLiteralKey("."), weight: 1),
      .init(view: makeReturnKey(), weight: 1.35),
    ]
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
    button.addAction(UIAction { [weak self] _ in
      self?.insertText(value)
    }, for: .touchUpInside)
    return button
  }

  private func makeModeButton(_ title: String, action: Selector? = nil) -> UIButton {
    let button = baseKeyButton()
    button.setTitle(title, for: .normal)
    if let action {
      button.addTarget(self, action: action, for: .touchUpInside)
    }
    return button
  }

  private func makeSpaceKey() -> UIButton {
    let button = baseKeyButton()
    button.setTitle("space", for: .normal)
    button.setTitleColor(UIColor(white: 0.86, alpha: 1), for: .normal)
    button.addAction(UIAction { [weak self] _ in
      self?.insertText(" ")
    }, for: .touchUpInside)
    return button
  }

  private func makeReturnKey() -> UIButton {
    let button = baseKeyButton()
    button.setTitle("return", for: .normal)
    button.addAction(UIAction { [weak self] _ in
      self?.textDocumentProxy.insertText("\n")
    }, for: .touchUpInside)
    return button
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
    button.titleLabel?.font = .systemFont(ofSize: 17, weight: .semibold)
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

    let signature = "\(activePersonaLabel ?? "auto")::\(context)"
    if signature == cachedContextSignature, !cachedSuggestions.isEmpty {
      showAssistantSuggestions(cachedSuggestions)
      return
    }

    showAssistantLoading("Thinking up replies...")
    suggestionTask?.cancel()
    suggestionTask = Task { [weak self] in
      guard let self else { return }
      do {
        let result = try await self.fetchSuggestions(for: context, personaLabel: self.activePersonaLabel)
        self.cachedContextSignature = signature
        self.cachedSuggestions = result.options
        self.cachedNotice = result.message

        if result.isRelevant, !result.options.isEmpty {
          self.showAssistantSuggestions(result.options)
        } else {
          self.showAssistantNotice(result.message)
        }
      } catch {
        self.cachedNotice = error.localizedDescription
        self.showAssistantNotice(error.localizedDescription)
      }
    }
  }

  private func showAssistantLoading(_ message: String) {
    assistantState = .loading(message)
    renderAssistant()
  }

  private func showAssistantSuggestions(_ suggestions: [String]) {
    assistantState = .suggestions(suggestions)
    renderAssistant()
  }

  private func showAssistantNotice(_ message: String) {
    assistantState = .notice(message)
    renderAssistant()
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
    request.timeoutInterval = 35

    let body = makeGeminiRequestBody(context: context, personaLabel: personaLabel)
    request.httpBody = try JSONSerialization.data(withJSONObject: body, options: [])

    let (data, response) = try await URLSession.shared.data(for: request)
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

  private func makeGeminiRequestBody(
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
        "candidateCount": 1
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
    let message = (object?["message"] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
    let options = ((object?["options"] as? [String]) ?? [])
      .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
      .filter { !$0.isEmpty }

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
