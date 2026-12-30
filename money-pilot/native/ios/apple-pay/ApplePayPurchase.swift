// Apple Pay tracking, the phone's own part (no internet needed).
//
// What "Add Apple Pay purchase" (AddApplePayPurchaseIntent.swift) does with
// what Wallet gives a shortcut: the amount, the merchant and the card's
// Wallet name, all as text. Everything here copies functions/applePay.js
// exactly (textOf, parseAmount, cardIdOf, normalizeMerchant,
// merchantKeyOf, buildAskUrl), so a purchase reads the same whichever way
// it came in, and a category learned for a merchant or the debit/credit
// set for a card keeps working. tests/applePayIntentSwift.test.mts runs
// this file against the server's functions.
//
// Plain Foundation and CryptoKit only: no UIKit, no app state.
import CryptoKit
import Foundation

enum ApplePayPurchase {
  static let maxText = 80
  static let maxCardName = 60
  static let maxAmount = 100000.0
  /// The same purchase twice within this time is asked about, never added
  /// twice (a declined tap can run the automation too).
  static let samePurchaseSeconds = 120.0

  /// JavaScript's `\s`, spelled out: ICU's differs by a few characters.
  private static let jsSpace = "[\\t\\n\\u000B\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF]"

  /// JavaScript's String.prototype.trim.
  static func jsTrim(_ text: String) -> String {
    var scalars = Substring(text).unicodeScalars
    let isSpace: (Unicode.Scalar) -> Bool = { scalar in
      switch scalar.value {
      case 0x09...0x0D, 0x20, 0xA0, 0x1680, 0x2000...0x200A, 0x2028, 0x2029, 0x202F, 0x205F, 0x3000, 0xFEFF:
        return true
      default:
        return false
      }
    }
    while let first = scalars.first, isSpace(first) { scalars.removeFirst() }
    while let last = scalars.last, isSpace(last) { scalars.removeLast() }
    return String(scalars)
  }

  /// JavaScript's `text.slice(0, max)`: counted in UTF-16 units.
  static func jsSlice(_ text: String, _ max: Int) -> String {
    let units = Array(text.utf16.prefix(max))
    return String(decoding: units, as: UTF16.self)
  }

  private static func replacing(_ text: String, _ pattern: String, with replacement: String) -> String {
    text.replacingOccurrences(of: pattern, with: replacement, options: .regularExpression)
  }

  /// textOf: spaces made single, trimmed, cut short.
  static func textOf(_ value: String?, max: Int = maxText) -> String {
    guard let value else { return "" }
    return jsSlice(jsTrim(replacing(value, "\(jsSpace)+", with: " ")), max)
  }

  // MARK: Amounts

  private static func validAmount(_ value: Double) -> Double? {
    guard value.isFinite else { return nil }
    // Math.round: halves go up (a negative amount is refused either way).
    let cents = (value * 100).rounded(.toNearestOrAwayFromZero)
    if cents <= 0 || cents > maxAmount * 100 { return nil }
    return cents / 100
  }

  /// parseAmount: the number in Wallet's amount text, with cents, or nil.
  /// `dollar` says whether the text had a "$".
  static func parseAmount(_ value: String?) -> (amount: Double?, dollar: Bool) {
    guard let value else { return (nil, false) }
    let text = jsSlice(jsTrim(value), 40)
    let dollar = text.contains("$")
    guard
      let regex = try? NSRegularExpression(
        pattern: "[0-9]+(?:[.,][0-9]+|['\\u00A0\\u202F ][0-9]{3}(?![0-9]))*"
      ),
      let match = regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)),
      let range = Range(match.range, in: text)
    else { return (nil, dollar) }
    // A minus before the number: money coming back, not a purchase.
    let before = text[text.startIndex..<range.lowerBound]
    if before.contains("-") || before.contains("\u{2212}") { return (nil, dollar) }
    let digits = replacing(String(text[range]), "['\\u00A0\\u202F ]", with: "")

    let plain: String
    let lastDot = digits.lastIndex(of: ".")
    let lastComma = digits.lastIndex(of: ",")
    if let dot = lastDot, let comma = lastComma {
      // Both: whichever comes last is the decimal point.
      let point: Character = dot > comma ? "." : ","
      let thousands: Character = point == "." ? "," : "."
      let parts = digits.split(separator: point, omittingEmptySubsequences: false)
      if parts.count > 2 { return (nil, dollar) }
      let whole = parts[0].split(separator: thousands, omittingEmptySubsequences: false).joined()
      // The point is the later mark, so there is always a part after it.
      plain = "\(whole).\(parts[1])"
    } else if lastDot != nil || lastComma != nil {
      let mark: Character = lastDot != nil ? "." : ","
      let parts = digits.split(separator: mark, omittingEmptySubsequences: false).map(String.init)
      let after = parts[parts.count - 1]
      let asThousands = parts.count > 2 || (after.count == 3 && parts[0] != "0")
      if asThousands {
        if parts.dropFirst().contains(where: { $0.count != 3 }) { return (nil, dollar) }
        plain = parts.joined()
      } else {
        plain = "\(parts[0]).\(after)"
      }
    } else {
      plain = digits
    }
    guard let number = Double(plain) else { return (nil, dollar) }
    return (validAmount(number), dollar)
  }

  /// amountText: two decimals, "$" only when Wallet's text had one.
  static func amountText(_ amount: Double, dollar: Bool) -> String {
    "\(dollar ? "$" : "")\(String(format: "%.2f", locale: Locale(identifier: "en_US_POSIX"), amount))"
  }

  // MARK: Names to keys

  private static func sha256Prefix(_ text: String, _ length: Int) -> String {
    let digest = SHA256.hash(data: Data(text.utf8))
    return String(digest.map { String(format: "%02x", $0) }.joined().prefix(length))
  }

  /// cardIdOf: the same card always gives the same id (from its Wallet
  /// name only, never a number).
  static func cardIdOf(_ name: String) -> String? {
    let plain = jsTrim(name).lowercased()
    return plain.isEmpty ? nil : sha256Prefix(plain, 16)
  }

  /// normalizeMerchant: lower case, single spaces, store numbers out.
  static func normalizeMerchant(_ merchant: String) -> String {
    let lower = jsTrim(replacing(merchant.lowercased(), "\(jsSpace)+", with: " "))
    let withoutNumbers = jsTrim(replacing(replacing(lower, "#?[0-9]+", with: " "), "\(jsSpace)+", with: " "))
    return withoutNumbers.isEmpty ? lower : withoutNumbers
  }

  static func merchantKeyOf(_ merchant: String) -> String? {
    let plain = normalizeMerchant(merchant)
    return plain.isEmpty ? nil : sha256Prefix(plain, 16)
  }

  /// encodeURIComponent.
  static func encodeComponent(_ text: String) -> String {
    var allowed = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789")
    allowed.insert(charactersIn: "-_.!~*'()")
    return text.addingPercentEncoding(withAllowedCharacters: allowed) ?? ""
  }

  /// buildAskUrl: Quick add with the purchase typed in, as the server's
  /// "Ask before adding" link.
  static func askUrl(
    merchant: String, amount: Double?, cardId: String?, method: String?, merchantKey: String?, day: String?
  ) -> String {
    let text = [merchant.isEmpty ? "Apple Pay" : merchant, amount.map { String(format: "%.2f", locale: Locale(identifier: "en_US_POSIX"), $0) } ?? ""]
      .filter { !$0.isEmpty }
      .joined(separator: " ")
    var query: [(String, String)] = [("text", text)]
    if let cardId, !cardId.isEmpty { query.append(("card", cardId)) }
    if method == "debit" || method == "credit" { query.append(("pay", method!)) }
    if let merchantKey, !merchantKey.isEmpty { query.append(("mk", merchantKey)) }
    if let day, day.range(of: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$", options: .regularExpression) != nil {
      query.append(("day", day))
    }
    query.append(("src", "applepay"))
    return "budgetgeek://quick-add?" + query.map { "\($0.0)=\(encodeComponent($0.1))" }.joined(separator: "&")
  }

  // MARK: What happens to one tap

  enum Action: String { case none, ask, add }

  /// decide, on the phone: added only in automatic mode, with Premium, an
  /// amount, a card already set as debit or credit (never guessed), and not
  /// the same purchase again.
  static func decide(mode: String, premium: Bool, amount: Double?, cardMethod: String?, duplicate: Bool)
    -> (action: Action, reason: String)
  {
    if mode != "ask" && mode != "auto" { return (.none, "off") }
    if amount == nil { return (.ask, "no-amount") }
    if cardMethod != "debit" && cardMethod != "credit" { return (.ask, "card-unknown") }
    if mode == "ask" { return (.ask, "ask-mode") }
    if !premium { return (.ask, "not-premium") }
    if duplicate { return (.ask, "duplicate") }
    return (.add, "auto")
  }

  /// What a repeat is recognised by: the amount, the merchant and the card.
  static func repeatKey(amount: Double?, merchant: String, cardId: String?) -> String {
    let cents = amount.map { String(Int(($0 * 100).rounded())) } ?? ""
    return "\(cents)|\(normalizeMerchant(merchant))|\(cardId ?? "")"
  }

  /// The notification's words, from the templates the app wrote in the
  /// person's language ({amount}, {merchant}). The amount is left out when
  /// it is unknown or the person hides amounts on the lock screen.
  static func message(
    kind: String, merchant: String, amount: Double?, dollar: Bool, hideAmounts: Bool, texts: [String: String]
  ) -> String {
    let money = (amount != nil && !hideAmounts) ? amountText(amount!, dollar: dollar) : nil
    let variant = money != nil && !merchant.isEmpty ? "both" : money != nil ? "amount" : !merchant.isEmpty ? "merchant" : "plain"
    let key = kind == "same" ? "same" : "\(kind)_\(variant)"
    let template = texts[key] ?? englishTexts[key] ?? englishTexts["ask_plain"]!
    return template
      .replacingOccurrences(of: "{amount}", with: money ?? "")
      .replacingOccurrences(of: "{merchant}", with: merchant)
  }

  /// Until the app has written the person's language.
  static let englishTexts: [String: String] = [
    "ask_both": "{amount} at {merchant}. Add to Budget Geek?",
    "ask_amount": "{amount} with Apple Pay. Add to Budget Geek?",
    "ask_merchant": "Purchase at {merchant}. Add to Budget Geek?",
    "ask_plain": "Apple Pay purchase. Add to Budget Geek?",
    "saved_both": "{amount} at {merchant} saved. It's counted when you next open Budget Geek.",
    "saved_amount": "{amount} saved. It's counted when you next open Budget Geek.",
    "saved_merchant": "Purchase at {merchant} saved. It's counted when you next open Budget Geek.",
    "saved_plain": "Apple Pay purchase saved. It's counted when you next open Budget Geek.",
    "same": "Looks like the same purchase again. Add it anyway?",
  ]

  /// The person's calendar day ("YYYY-MM-DD") and offset from UTC in
  /// minutes, at a moment, as the phone sees it.
  static func localDay(_ date: Date, timeZone: TimeZone = .current) -> (day: String, offsetMinutes: Int) {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = timeZone
    let parts = calendar.dateComponents([.year, .month, .day], from: date)
    let day = String(format: "%04d-%02d-%02d", parts.year ?? 0, parts.month ?? 0, parts.day ?? 0)
    return (day, timeZone.secondsFromGMT(for: date) / 60)
  }
}
