import ActivityKit
import ExpoModulesCore
import Security
import UIKit

/// iOS matches a card to its app and its widget by this name and shape, which
/// are expo-widgets' own (WidgetLiveActivity.swift).
struct LiveActivityAttributes: ActivityAttributes {
  struct ContentState: Codable, Hashable {
    var name: String
    var props: String?
  }
  var url: String?
}

/// A live card is opened, updated and closed by the gateway, through Apple. For
/// that it needs two addresses from this phone: one to open a card, and another
/// for each card once it's open. iOS hands out the second by waking the app for
/// a moment, often from nothing and without a screen, when no JavaScript runs.
/// So this part is native, and starts with the app.
final class LiveCard {
  static let shared = LiveCard()
  private typealias Card = Activity<LiveActivityAttributes>
  private var tasks: [Task<Void, Never>] = []
  private var following: Set<String> = []

  @MainActor
  func start() {
    guard #available(iOS 17.2, *), tasks.isEmpty, let gateway = Gateway.saved else { return }
    tasks.append(Task {
      var last: Data?
      if let now = Card.pushToStartToken {
        last = now
        await gateway.tell("start_token", now)
      }
      for await token in Card.pushToStartTokenUpdates where token != last {
        last = token
        await gateway.tell("start_token", token)
      }
    })
    tasks.append(Task { @MainActor in
      keepNewest(gateway)
      for await card in Card.activityUpdates { keepNewest(gateway, card) }
    })
    tasks.append(Task { @MainActor in
      for await _ in NotificationCenter.default.notifications(named: UIApplication.didBecomeActiveNotification) {
        // nobody closed it, so the last word never came
        for card in Card.activities where card.activityState == .stale { await card.end(nil, dismissalPolicy: .immediate) }
      }
    })
  }

  @MainActor
  @available(iOS 17.2, *)
  private func keepNewest(_ gateway: Gateway, _ arrived: Activity<LiveActivityAttributes>? = nil) {
    var cards = Card.activities
    if let arrived, !cards.contains(where: { $0.id == arrived.id }) { cards.append(arrived) }
    // iOS doesn't say when a card was opened, but the later one is also good for longer
    let until = { (card: Card) in card.content.staleDate ?? .distantPast }
    guard let newest = cards.filter({ $0.activityState == .active }).max(by: { until($0) < until($1) }) else { return }
    for other in cards where other.id != newest.id && other.activityState != .ended {
      tasks.append(Task { await other.end(nil, dismissalPolicy: .immediate) })
    }
    guard following.insert(newest.id).inserted else { return }
    tasks.append(Task {
      for await token in newest.pushTokenUpdates { await gateway.tell("update_token", token) }
    })
  }

  @MainActor
  func stop() async {
    tasks.forEach { $0.cancel() }
    tasks = []
    following = []
    Gateway.saved = nil
    guard #available(iOS 16.2, *) else { return }
    for card in Card.activities { await card.end(nil, dismissalPolicy: .immediate) }
  }
}

/// Where the addresses go, and this phone's key to it. It stays in the keychain,
/// readable once the phone has been unlocked since it started.
struct Gateway: Codable, Equatable {
  let url: URL
  let token: String

  private static let place: [CFString: Any] = [
    kSecClass: kSecClassGenericPassword,
    kSecAttrService: "org.biblecli.live-card",
    kSecAttrAccount: "gateway",
  ]

  static var saved: Gateway? {
    get {
      var found: CFTypeRef?
      let query = place.merging([kSecReturnData: true, kSecMatchLimit: kSecMatchLimitOne]) { $1 }
      guard SecItemCopyMatching(query as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return nil }
      return try? JSONDecoder().decode(Gateway.self, from: data)
    }
    set {
      SecItemDelete(place as CFDictionary)
      guard let newValue, let data = try? JSONEncoder().encode(newValue) else { return }
      SecItemAdd(place.merging([kSecValueData: data, kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]) { $1 } as CFDictionary, nil)
    }
  }

  func tell(_ name: String, _ address: Data) async {
    var request = URLRequest(url: url, timeoutInterval: 10)
    request.httpMethod = "PUT"
    request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.httpBody = try? JSONEncoder().encode([name: address.map { String(format: "%02x", $0) }.joined()])
    // the app may have been woken only for this
    let time = await UIApplication.shared.beginBackgroundTask(withName: "live card")
    for pause in [0, 2, 6] as [UInt64] {
      guard (try? await Task.sleep(nanoseconds: pause * 1_000_000_000)) != nil else { break }
      if let (_, response) = try? await URLSession.shared.data(for: request), let http = response as? HTTPURLResponse, http.statusCode < 500 { break }
    }
    await UIApplication.shared.endBackgroundTask(time)
  }
}

public class LiveCardModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LiveCard")

    Constant("available") { () -> Bool in
      if #available(iOS 17.2, *) { return true }
      return false
    }

    AsyncFunction("start") { (url: URL, token: String) in
      let gateway = Gateway(url: url, token: token)
      if Gateway.saved != gateway {
        await LiveCard.shared.stop()
        Gateway.saved = gateway
      }
      await LiveCard.shared.start()
    }

    AsyncFunction("stop") { await LiveCard.shared.stop() }
  }
}

public class LiveCardLaunch: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    Task { @MainActor in LiveCard.shared.start() }
    return true
  }
}
