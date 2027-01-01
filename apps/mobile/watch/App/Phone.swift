import WatchConnectivity
import WatchKit

/// The iPhone. It sends your study whole whenever it changes, with the ids of
/// what it has kept, and what's done here goes to it whenever the two can talk.
/// modules/watch-link is the other end of this.
final class Phone: NSObject, WCSessionDelegate {
  static let shared = Phone()
  private let session = WCSession.default
  /// when each thing was last sent, for one that got there and wasn't kept
  private var sent = UserDefaults.standard.dictionary(forKey: "sent") as? [String: Double] ?? [:]
  private static let again: [Item.Kind: Double] = [.voice: 6 * 3600, .text: 60, .mark: 60, .heard: 60, .prayed: 60, .read: 60]

  func start() {
    session.delegate = self
    session.activate()
  }

  /// `near` is for when the iPhone has just come within reach. What's still on its way the slow
  /// way is said again right then: it can come twice, and is kept once.
  @MainActor
  func send(near: Bool = false) {
    guard session.activationState == .activated else { return }
    let items = Here.shared.items
    let going = Set(session.outstandingUserInfoTransfers.compactMap { $0.userInfo["id"] as? String } + session.outstandingFileTransfers.compactMap { $0.file.metadata?["id"] as? String })
    let now = Date.now.timeIntervalSince1970
    sent = sent.filter { id, _ in items.contains { $0.id == id } }
    for item in items where near && item.kind != .voice || !going.contains(item.id) {
      if !near || item.kind == .voice, let last = sent[item.id], now - last < Phone.again[item.kind]! { continue }
      guard let data = try? JSONEncoder().encode(item) else { continue }
      let said: [String: Any] = ["id": item.id, "item": data]
      sent[item.id] = now
      if item.kind == .voice {
        let sound = Here.shared.shelf.sound(item.id)
        #if targetEnvironment(simulator)
        inPieces(sound, said)
        #else
        session.transferFile(sound, metadata: said)
        #endif
      } else if session.isReachable {
        // quicker, and the other way still gets there if this one doesn't
        session.sendMessage(said, replyHandler: nil) { [session] _ in session.transferUserInfo(said) }
      } else {
        session.transferUserInfo(said)
      }
    }
    UserDefaults.standard.set(sent, forKey: "sent")
  }

  #if targetEnvironment(simulator)
  /// Files don't travel between simulators, so there the sound goes as messages.
  private func inPieces(_ sound: URL, _ said: [String: Any]) {
    guard let all = try? Data(contentsOf: sound) else { return }
    let size = 48_000
    for from in stride(from: 0, to: all.count, by: size) {
      let to = min(all.count, from + size)
      var piece = said
      piece["piece"] = all.subdata(in: from..<to)
      piece["last"] = to == all.count
      session.sendMessage(piece, replyHandler: nil) { [weak self] error in
        print("a piece didn't get there: \(error.localizedDescription)")
        DispatchQueue.main.async { self?.missed(said["id"] as! String) }
      }
    }
  }
  #endif

  private func take(_ context: [String: Any]) {
    guard !context.isEmpty else { return }
    let study = (context["study"] as? Data).flatMap { try? ($0 as NSData).decompressed(using: .zlib) as Data }
    let kept = Set(context["kept"] as? [String] ?? [])
    let erased = context["erased"] as? Double ?? 0
    Task { @MainActor in Here.shared.heard(study: study, kept: kept, erased: erased) }
  }

  func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) {
    guard state == .activated else { return }
    take(session.receivedApplicationContext)
    Task { @MainActor in self.send() }
  }
  func session(_ session: WCSession, didReceiveApplicationContext context: [String: Any]) { take(context) }
  func sessionReachabilityDidChange(_ session: WCSession) {
    if session.isReachable { Task { @MainActor in self.send(near: true) } }
  }
  func session(_ session: WCSession, didFinish transfer: WCSessionFileTransfer, error: Error?) {
    guard error != nil, let id = transfer.file.metadata?["id"] as? String else { return }
    DispatchQueue.main.async { self.missed(id) }
  }
  /// It goes again the next time the app opens, or the iPhone comes near. That's written down too, for when the app is shut before then.
  private func missed(_ id: String) {
    sent[id] = nil
    UserDefaults.standard.set(sent, forKey: "sent")
  }

  var busy: Bool { session.activationState != .activated || session.hasContentPending }
}

/// The watch opens the app for a moment, without a screen, when the iPhone has
/// sent something. That's how the complications stay right.
final class Launch: NSObject, WKApplicationDelegate {
  func applicationDidFinishLaunching() {
    Phone.shared.start()
    Task { @MainActor in
      // most of the time someone's opening it, and then it fetches them itself. The watch is only asked when nobody is
      try? await Task.sleep(for: .seconds(2))
      Keep.shared.goOn()
    }
  }
  func applicationDidEnterBackground() { Task { @MainActor in Keep.shared.inFront(false) } }
  func applicationDidBecomeActive() {
    Task { @MainActor in
      Here.shared.reload() // it may be another day
      Phone.shared.send()
      Keep.shared.inFront(true)
      Keep.shared.goOn()
    }
  }
  func handle(_ tasks: Set<WKRefreshBackgroundTask>) {
    for task in tasks {
      if let task = task as? WKURLSessionRefreshBackgroundTask {
        Task { @MainActor in Keep.shared.woken(task) }
        continue
      }
      guard let task = task as? WKWatchConnectivityRefreshBackgroundTask else {
        task.setTaskCompletedWithSnapshot(false)
        continue
      }
      Task { @MainActor in
        for _ in 0..<40 where Phone.shared.busy { try? await Task.sleep(for: .milliseconds(250)) }
        task.setTaskCompletedWithSnapshot(false)
      }
    }
  }
}
