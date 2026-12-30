// "Add card purchase": the Shortcuts action the shared Apple Pay
// shortcut runs when a card is tapped (iOS 27 Wallet automation). It works
// with no internet: the purchase is kept on the phone, in the app group the
// widget already uses, and the app adds it to the budget the next time it
// opens (src/hooks/useApplePayInbox.ts). Nothing is sent anywhere here.
//
// What it does with one tap, as the server did for the old shortcut
// (functions/applePay.js):
// - Off, or signed out: nothing.
// - Ask before adding, or anything uncertain (no amount, a card not yet set
//   as debit or credit, no Premium, the same purchase again): a
//   notification that opens Quick add with the purchase typed in.
// - Automatically add: kept for the app to add, and a notification says so.
// Every tap is kept, so the app learns new cards (debit or credit is then
// asked, never guessed).
//
// Added to the app target by plugins/withApplePayIntent.js. Pure logic is
// in ApplePayPurchase.swift.
import AppIntents
import Foundation
import UserNotifications

@available(iOS 16.0, *)
struct AddApplePayPurchaseIntent: AppIntent {
  // App Store Connect refuses an App Intent whose title or description
  // contains "apple" (error 90626), so neither names Apple Pay.
  static let title: LocalizedStringResource = "Add card purchase"
  static let description = IntentDescription(
    "Gives Budget Geek a purchase you just paid for with a card in Wallet. Works without internet."
  )
  /// Runs in the background: the app is not opened at the checkout.
  static let openAppWhenRun: Bool = false

  @Parameter(title: "Amount") var amount: String?
  @Parameter(title: "Merchant") var merchant: String?
  @Parameter(title: "Card") var card: String?
  /// Wallet's other name for the purchase, used when there is no merchant.
  @Parameter(title: "Name") var name: String?

  static var parameterSummary: some ParameterSummary {
    Summary("Add \(\.$amount) at \(\.$merchant) to Budget Geek") {
      \.$card
      \.$name
    }
  }

  func perform() async throws -> some IntentResult {
    let now = Date()
    let store = ApplePayStore()
    let settings = store.settings()
    guard let uid = settings.uid, settings.mode == "ask" || settings.mode == "auto" else {
      return .result()
    }

    let merchantText = ApplePayPurchase.textOf(merchant).isEmpty
      ? ApplePayPurchase.textOf(name) : ApplePayPurchase.textOf(merchant)
    let cardText = ApplePayPurchase.textOf(card)
    let (parsed, dollar) = ApplePayPurchase.parseAmount(amount)
    let cardId = ApplePayPurchase.cardIdOf(cardText)
    let method = cardId.flatMap { settings.cards[$0] }
    let merchantKey = merchantText.isEmpty ? nil : ApplePayPurchase.merchantKeyOf(merchantText)
    let (day, offset) = ApplePayPurchase.localDay(now)

    let repeatKey = ApplePayPurchase.repeatKey(amount: parsed, merchant: merchantText, cardId: cardId)
    let duplicate = store.seenRecently(repeatKey, at: now)
    let decision = ApplePayPurchase.decide(
      mode: settings.mode, premium: settings.premium, amount: parsed, cardMethod: method, duplicate: duplicate
    )

    // Kept for the app: to add it (automatic), or only to learn the card.
    let id = UUID().uuidString.lowercased()
    var item: [String: Any] = [
      "v": 1,
      "id": id,
      "uid": uid,
      "action": decision.action.rawValue,
      "reason": decision.reason,
      "merchant": merchantText,
      "card": cardText,
      "at": Int((now.timeIntervalSince1970 * 1000).rounded()),
      "day": day,
      "offset": offset,
    ]
    if let parsed { item["amount"] = parsed }
    if let cardId { item["cardId"] = cardId }
    if let method { item["method"] = method }
    if let merchantKey { item["merchantKey"] = merchantKey }
    store.keep(item, id: id)
    if decision.action == .add { store.remember(repeatKey, at: now) }

    let kind = decision.action == .add ? "saved" : decision.reason == "duplicate" ? "same" : "ask"
    let body = ApplePayPurchase.message(
      kind: kind, merchant: merchantText, amount: parsed, dollar: dollar,
      hideAmounts: settings.hideAmounts, texts: settings.texts
    )
    var info: [String: Any] = ["applePay": kind, "inboxId": id]
    if decision.action == .ask {
      info["url"] = ApplePayPurchase.askUrl(
        merchant: merchantText, amount: parsed, cardId: cardId, method: method,
        merchantKey: merchantKey, day: day
      )
    }
    await notify(body: body, info: info, id: id)
    return .result()
  }

  private func notify(body: String, info: [String: Any], id: String) async {
    let center = UNUserNotificationCenter.current()
    let allowed = await center.notificationSettings().authorizationStatus
    guard allowed == .authorized || allowed == .provisional || allowed == .ephemeral else { return }
    let content = UNMutableNotificationContent()
    content.body = body
    content.userInfo = info
    // Apple Pay has already made its sound.
    content.sound = nil
    try? await center.add(UNNotificationRequest(identifier: "applepay-\(id)", content: content, trigger: nil))
  }
}

/// The app group's storage, shared with the app (modules/apple-pay-inbox).
/// The intent runs in the app's own process, one tap at a time.
struct ApplePayStore {
  static let settingsKey = "applePay.settings"
  static let inboxPrefix = "applePay.inbox."
  static let recentKey = "applePay.recent"

  struct Settings {
    var uid: String?
    var mode = "off"
    var premium = false
    var hideAmounts = false
    /// Card id → "debit" or "credit", as set in the app.
    var cards: [String: String] = [:]
    var texts: [String: String] = [:]
  }

  let defaults: UserDefaults?

  init() {
    let group = Bundle.main.object(forInfoDictionaryKey: "ExpoWidgetsAppGroupIdentifier") as? String
    defaults = UserDefaults(suiteName: group ?? "group.com.ndsurf888.vectorfii")
  }

  func settings() -> Settings {
    var settings = Settings()
    guard
      let text = defaults?.string(forKey: Self.settingsKey),
      let json = try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? [String: Any]
    else { return settings }
    settings.uid = (json["uid"] as? String).flatMap { $0.isEmpty ? nil : $0 }
    settings.mode = json["mode"] as? String ?? "off"
    settings.premium = json["premium"] as? Bool ?? false
    settings.hideAmounts = json["hideAmounts"] as? Bool ?? false
    settings.cards = (json["cards"] as? [String: String] ?? [:]).filter { $0.value == "debit" || $0.value == "credit" }
    settings.texts = json["texts"] as? [String: String] ?? [:]
    return settings
  }

  func keep(_ item: [String: Any], id: String) {
    guard let data = try? JSONSerialization.data(withJSONObject: item), let text = String(data: data, encoding: .utf8)
    else { return }
    defaults?.set(text, forKey: Self.inboxPrefix + id)
  }

  /// Added within the last two minutes.
  func seenRecently(_ key: String, at now: Date) -> Bool {
    let recent = defaults?.dictionary(forKey: Self.recentKey) as? [String: Double] ?? [:]
    guard let at = recent[key] else { return false }
    return now.timeIntervalSince1970 - at < ApplePayPurchase.samePurchaseSeconds
  }

  func remember(_ key: String, at now: Date) {
    var recent = defaults?.dictionary(forKey: Self.recentKey) as? [String: Double] ?? [:]
    let cutoff = now.timeIntervalSince1970 - ApplePayPurchase.samePurchaseSeconds
    recent = recent.filter { $0.value > cutoff }
    recent[key] = now.timeIntervalSince1970
    defaults?.set(recent, forKey: Self.recentKey)
  }
}
