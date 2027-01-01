import ExpoModulesCore
import UIKit
import WatchConnectivity

/// The iPhone's end of the Apple Watch app (watch/App/Phone.swift is the other).
///
/// What was done on the watch comes whenever it likes, often while this app is
/// closed: iOS wakes it for a moment, and may stop it again before any JavaScript
/// has run. So this part is native, and all it does is put what came in a tray.
/// JavaScript empties the tray when it can (src/sync/watch.ts), and only then is
/// the watch told that it can let go of its own copy.
final class WatchTray: NSObject, WCSessionDelegate {
  static let shared = WatchTray()

  /// something came, or a watch did
  var onChange: (() -> Void)?

  private let line = DispatchQueue(label: "org.biblecli.watch-tray")
  private let files = FileManager.default
  private var time: UIBackgroundTaskIdentifier = .invalid

  private lazy var folder: URL = {
    let url = files.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("watch-tray", isDirectory: true)
    try? files.createDirectory(at: url, withIntermediateDirectories: true)
    return url
  }()
  private var lastStudy: URL { folder.appendingPathComponent("sent.study") }

  func start() {
    guard WCSession.isSupported() else { return }
    WCSession.default.delegate = self
    WCSession.default.activate()
  }

  /// There's a watch with the app on it.
  var here: Bool {
    guard WCSession.isSupported() else { return false }
    let session = WCSession.default
    return session.activationState == .activated && session.isPaired && session.isWatchAppInstalled
  }

  // -------------------------------------------------------- what the watch did

  /// The ids of the last things that were kept. The watch lets go of these, and one that comes again is left out.
  private var kept: [String] {
    get { UserDefaults.standard.stringArray(forKey: "watchKept") ?? [] }
    set { UserDefaults.standard.set(Array(newValue.suffix(600)), forKey: "watchKept") }
  }

  /// Puts one thing in the tray. The note about it goes in last, so half of one is never found there.
  private func put(_ said: [String: Any], sound: URL? = nil, piece: Data? = nil) {
    guard let id = said["id"] as? String, id.range(of: "^[0-9A-Za-z-]{1,64}$", options: .regularExpression) != nil, let item = said["item"] as? Data else { return }
    // it was on its way while everything was being deleted
    let at = (try? JSONSerialization.jsonObject(with: item) as? [String: Any])?["at"] as? Double ?? .infinity
    if at <= UserDefaults.standard.double(forKey: "watchErased"), !kept.contains(id) { kept.append(id) }
    // the watch hasn't heard that it can let go of this one
    if kept.contains(id) { return tell() }
    let voice = folder.appendingPathComponent("\(id).m4a")
    if let sound {
      try? files.removeItem(at: voice)
      guard (try? files.moveItem(at: sound, to: voice)) != nil else { return }
    }
    #if targetEnvironment(simulator)
    if let piece {
      let growing = folder.appendingPathComponent("\(id).part")
      let before = (try? Data(contentsOf: growing)) ?? Data()
      guard (try? (before + piece).write(to: growing)) != nil else { return }
      guard said["last"] as? Bool == true else { return }
      try? files.removeItem(at: voice)
      guard (try? files.moveItem(at: growing, to: voice)) != nil else { return }
    }
    #endif
    guard (try? item.write(to: folder.appendingPathComponent("\(id).json"), options: .atomic)) != nil else { return }
    stayAwake()
    DispatchQueue.main.async { self.onChange?() }
  }

  /// The app may have been woken only for this, so it asks for the time to put it in your study.
  private func stayAwake() {
    DispatchQueue.main.async {
      guard self.time == .invalid else { return }
      self.time = UIApplication.shared.beginBackgroundTask(withName: "watch") { self.rest() }
      DispatchQueue.main.asyncAfter(deadline: .now() + 20) { self.rest() }
    }
  }
  private func rest() {
    guard time != .invalid else { return }
    UIApplication.shared.endBackgroundTask(time)
    time = .invalid
  }

  /// What's in the tray: each thing as the watch wrote it, and where its sound is.
  func waiting() -> [[String: String]] {
    line.sync {
      let notes = ((try? files.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []).filter { $0.pathExtension == "json" }
      return notes.compactMap { note in
        guard let item = try? String(contentsOf: note, encoding: .utf8) else { return nil }
        let sound = note.deletingPathExtension().appendingPathExtension("m4a")
        return ["id": note.deletingPathExtension().lastPathComponent, "item": item].merging(files.fileExists(atPath: sound.path) ? ["sound": sound.absoluteString] : [:]) { $1 }
      }
    }
  }

  /// These are in your study now.
  func done(_ ids: [String]) {
    line.sync {
      kept += ids.filter { !kept.contains($0) }
      for id in ids {
        for kind in ["json", "m4a"] { try? files.removeItem(at: folder.appendingPathComponent("\(id).\(kind)")) }
      }
      tell()
    }
    DispatchQueue.main.async { self.rest() }
  }

  // ---------------------------------------------------------- what it's given

  func give(_ study: String) throws {
    try line.sync {
      let data = try (Data(study.utf8) as NSData).compressed(using: .zlib) as Data
      try data.write(to: lastStudy, options: .atomic)
      try send()
    }
  }

  /// Everything was deleted on this phone, so it goes from the watch too, with whatever it hadn't sent yet.
  func erase() {
    line.sync {
      try? files.removeItem(at: folder)
      try? files.createDirectory(at: folder, withIntermediateDirectories: true)
      kept = []
      UserDefaults.standard.set((Date().timeIntervalSince1970 * 1000).rounded(), forKey: "watchErased")
      tell()
    }
  }

  /// All of it each time: the watch only ever gets the last of these.
  private func send() throws {
    guard here else { return }
    var context: [String: Any] = ["kept": kept, "erased": UserDefaults.standard.double(forKey: "watchErased")]
    if let study = try? Data(contentsOf: lastStudy) { context["study"] = study }
    try WCSession.default.updateApplicationContext(context)
  }
  private func tell() { try? send() }

  // ------------------------------------------------------------------ iOS calls

  func session(_ session: WCSession, didReceive file: WCSessionFile) {
    // the file is gone as soon as this returns
    line.sync { put(file.metadata ?? [:], sound: file.fileURL) }
  }
  func session(_ session: WCSession, didReceiveUserInfo said: [String: Any] = [:]) { line.sync { put(said) } }
  func session(_ session: WCSession, didReceiveMessage said: [String: Any]) { line.sync { put(said, piece: said["piece"] as? Data) } }

  func session(_ session: WCSession, activationDidCompleteWith state: WCSessionActivationState, error: Error?) { changed() }
  func sessionWatchStateDidChange(_ session: WCSession) { changed() }
  private func changed() {
    // what the watch couldn't be told while it wasn't there
    line.async { self.tell() }
    DispatchQueue.main.async { self.onChange?() }
  }
  func sessionDidBecomeInactive(_ session: WCSession) {}
  /// another watch was put on
  func sessionDidDeactivate(_ session: WCSession) { session.activate() }
}

public class WatchLinkModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WatchLink")
    Events("onChange")

    OnStartObserving {
      WatchTray.shared.onChange = { [weak self] in self?.sendEvent("onChange") }
    }
    OnStopObserving { WatchTray.shared.onChange = nil }

    Function("here") { WatchTray.shared.here }
    AsyncFunction("waiting") { WatchTray.shared.waiting() }
    AsyncFunction("done") { (ids: [String]) in WatchTray.shared.done(ids) }
    AsyncFunction("give") { (study: String) in
      do {
        try WatchTray.shared.give(study)
      } catch let error as WCError where error.code == .payloadTooLarge {
        throw Exception(name: "TooMuch", description: "That's more than a watch can be given at once", code: "ERR_TOO_MUCH")
      }
    }
    AsyncFunction("erase") { WatchTray.shared.erase() }
  }
}

public class WatchLinkLaunch: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    WatchTray.shared.start()
    return true
  }
}
