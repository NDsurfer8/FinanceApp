// The app's side of the app group storage the "Add Apple Pay purchase"
// action writes (native/ios/apple-pay/AddApplePayPurchaseIntent.swift,
// ApplePayStore): the settings the action reads, and the purchases it kept.
// The keys here must stay the same as there.
import ExpoModulesCore
import Foundation

public class ApplePayInboxModule: Module {
  private static let settingsKey = "applePay.settings"
  private static let inboxPrefix = "applePay.inbox."

  private var defaults: UserDefaults? {
    let group = Bundle.main.object(forInfoDictionaryKey: "ExpoWidgetsAppGroupIdentifier") as? String
    return UserDefaults(suiteName: group ?? "group.com.ndsurf888.vectorfii")
  }

  public func definition() -> ModuleDefinition {
    Name("ApplePayInbox")

    // What the action needs to decide on its own: who is signed in, the
    // mode, Premium, hidden amounts, each card's debit or credit, and the
    // notification words in the person's language. JSON text.
    Function("writeSettings") { (json: String) in
      self.defaults?.set(json, forKey: Self.settingsKey)
    }

    // Every purchase kept and not yet removed, each as the JSON text the
    // action wrote. Reading takes nothing away: the app removes each one
    // once it is safely in its own outbox.
    Function("readInbox") { () -> [String] in
      guard let all = self.defaults?.dictionaryRepresentation() else { return [] }
      return all.keys
        .filter { $0.hasPrefix(Self.inboxPrefix) }
        .sorted()
        .compactMap { all[$0] as? String }
    }

    Function("removeFromInbox") { (ids: [String]) in
      for id in ids where !id.isEmpty {
        self.defaults?.removeObject(forKey: Self.inboxPrefix + id)
      }
    }
  }
}
