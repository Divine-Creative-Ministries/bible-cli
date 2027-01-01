import ExpoFileSystem
import ExpoModulesCore
import Network
import os
import UIKit

/// The Bible read aloud is more than a thousand files and about 4 GB. iOS does
/// the fetching, in a session that goes on while the app is shut, and starts the
/// app again for a moment when it needs to hear what's next. No JavaScript runs
/// then, so what's wanted is written down here.
final class Recordings: NSObject, URLSessionDownloadDelegate {
  static let shared = Recordings()

  struct Piece: Codable {
    var name: String
    var url: URL
  }
  private struct Want: Codable {
    /// inside the documents, since where those are changes with every update
    var folder: String
    var since: Date
    var pieces: [Piece]
  }
  /// What the page asks for a few times a second. It has a lock of its own, since the queue can be busy for a while.
  private struct Shown {
    var ones: [String: (got: Int64, of: Int64, turn: Int)] = [:]
    var turns = 0
    var all: Int64 = 0
    var waiting = false
    var wanted: [String] = []
  }
  private let shown = OSAllocatedUnfairLock(uncheckedState: Shown())

  var tell: ((String, [String: Any]) -> Void)?

  /// Everything below is only touched from here, and the session calls back on it too.
  private let queue = DispatchQueue(label: "org.biblecli.recordings")
  private var wants: [String: Want] = [:] {
    didSet { shown.withLock { [wants] in $0.wanted = Array(wants.keys) } }
  }
  /// asked for and not here yet, "hays/43-3"
  private var going: Set<String> = []
  /// didn't come, and waits a little before it's asked for again
  private var later: Set<String> = []
  /// how many are wanted that iOS hasn't been asked for
  private var unasked = 0
  private var full = false
  private var filling = false
  /// asked to fill while it was at it, perhaps with the app left in between, so it goes round once more
  private var again: [() -> Void] = []
  private var started = false
  /// Someone has the app open. Then a few come at a time, so the first of them is here soon. The
  /// moment it's left, iOS is handed all the rest: what's asked for while the app is still in
  /// front goes on right away, and what's asked for from behind waits for the charger.
  private var front = false
  private var most: Int { front ? 6 : 1200 }
  private let paths = NWPathMonitor()

  private static let session = "org.biblecli.app.recordings"
  private static let list = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("recordings.json")
  private static func place(_ folder: String) -> URL { FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent(folder, isDirectory: true) }

  private lazy var line: URLSession = {
    let how = URLSessionConfiguration.background(withIdentifier: Recordings.session)
    how.sessionSendsLaunchEvents = true
    how.isDiscretionary = false
    how.urlCache = nil
    // hours of sound, and not out of someone's data plan
    how.allowsExpensiveNetworkAccess = false
    how.allowsConstrainedNetworkAccess = false
    how.httpMaximumConnectionsPerHost = 3
    let calls = OperationQueue()
    calls.maxConcurrentOperationCount = 1
    calls.underlyingQueue = queue
    return URLSession(configuration: how, delegate: self, delegateQueue: calls)
  }()

  private override init() {
    super.init()
    guard let data = try? Data(contentsOf: Recordings.list), let saved = try? JSONDecoder().decode([String: Want].self, from: data) else { return }
    wants = saved
    shown.withLock { $0.wanted = Array(saved.keys) }
  }

  // ------------------------------------------------------------- what's asked

  /// Goes on with what was wanted when the app was last open. It's fine to call again.
  func start() {
    queue.async { [self] in
      guard !started else { return }
      started = true
      paths.pathUpdateHandler = { [weak self] path in self?.shown.withLock { $0.waiting = path.status != .satisfied || path.isExpensive || path.isConstrained } }
      paths.start(queue: queue)
      if !wants.isEmpty { fill() }
    }
    DispatchQueue.main.async { [self] in
      guard seen.isEmpty else { return }
      let center = NotificationCenter.default
      seen = [
        center.addObserver(forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.opened() },
        center.addObserver(forName: UIApplication.willResignActiveNotification, object: nil, queue: .main) { [weak self] _ in self?.left() },
      ]
      if UIApplication.shared.applicationState == .active { opened() }
    }
  }
  private var seen: [NSObjectProtocol] = []

  /// It takes back what iOS hasn't begun with, and tries again what didn't come.
  private func opened() {
    queue.async { [self] in
      guard !front else { return }
      front = true
      guard !wants.isEmpty else { return }
      (later, full) = ([], false)
      line.getAllTasks { [self] tasks in
        for task in tasks where task.countOfBytesReceived == 0 { task.cancel() }
        fill()
      }
    }
  }
  private func left() {
    // a second or so of work, and iOS puts the app to sleep soon after this
    let time = UIApplication.shared.beginBackgroundTask(withName: "recordings")
    queue.async { [self] in
      front = false
      fill { DispatchQueue.main.async { UIApplication.shared.endBackgroundTask(time) } }
    }
  }

  func want(_ voice: String, _ folder: String, _ since: Date, _ pieces: [Piece]) {
    start()
    queue.async { [self] in
      wants[voice] = Want(folder: folder, since: since, pieces: pieces)
      (later, full) = ([], false)
      save()
      var place = Recordings.place(folder)
      try? FileManager.default.createDirectory(at: place, withIntermediateDirectories: true)
      var how = URLResourceValues()
      how.isExcludedFromBackup = true // it can all be fetched again, and it would fill anyone's iCloud
      try? place.setResourceValues(how)
      fill()
    }
  }

  func stop(_ voice: String) {
    start()
    queue.async { [self] in
      wants[voice] = nil
      save()
      let mine = { (id: String) in id.hasPrefix("\(voice)/") }
      going = going.filter { !mine($0) }
      later = later.filter { !mine($0) }
      shown.withLock { $0.ones = $0.ones.filter { !$0.key.hasPrefix("\(voice)/") } }
      line.getAllTasks { [self] tasks in
        tasks.filter { $0.taskDescription.map(mine) ?? false }.forEach { $0.cancel() }
        fill()
      }
    }
  }

  var wanted: [String] { shown.withLock { $0.wanted } }

  func now() -> [String: Any] {
    let now = shown.withLockUnchecked { $0 }
    return [
      "all": Double(now.all),
      "waiting": now.waiting,
      "ones": now.ones.sorted { $0.value.turn < $1.value.turn }.map { id, one -> [String: Any] in
        let (voice, name) = Recordings.parts(id)
        return ["voice": voice, "name": name, "got": Double(one.got), "of": Double(one.of)]
      },
    ]
  }

  // ---------------------------------------------------------------- the work

  private static func parts(_ id: String) -> (voice: String, name: String) {
    let at = id.split(separator: "/", maxSplits: 1).map(String.init)
    return at.count == 2 ? (at[0], at[1]) : ("", id)
  }
  private func save() {
    guard !wants.isEmpty else {
      try? FileManager.default.removeItem(at: Recordings.list)
      return
    }
    try? FileManager.default.createDirectory(at: Recordings.list.deletingLastPathComponent(), withIntermediateDirectories: true)
    // it has to be read with the phone locked, when iOS starts the app for a moment
    try? JSONEncoder().encode(wants).write(to: Recordings.list, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
  }

  /// The files that are here already, and how large each is.
  static func kept(_ folder: String, _ since: Date) -> [String: Int] {
    let keys: Set<URLResourceKey> = [.contentModificationDateKey, .fileSizeKey]
    let files = (try? FileManager.default.contentsOfDirectory(at: place(folder), includingPropertiesForKeys: Array(keys))) ?? []
    var kept: [String: Int] = [:]
    for file in files where file.pathExtension == "mp3" {
      guard let about = try? file.resourceValues(forKeys: keys), let size = about.fileSize, size > 0, (about.contentModificationDate ?? .distantPast) >= since else { continue }
      kept[file.deletingPathExtension().lastPathComponent] = size
    }
    return kept
  }

  /// Asks iOS for what's missing, as many as it should have at once.
  private func fill(then: @escaping () -> Void = {}) {
    guard !full, !wants.isEmpty else { return then() }
    guard !filling else { return again.append(then) }
    filling = true
    line.getAllTasks { [self] tasks in
      filling = false
      going = Set(tasks.filter { $0.state == .running || $0.state == .suspended }.compactMap(\.taskDescription))
      var room = most - going.count
      unasked = 0
      for (voice, want) in wants {
        let here = Recordings.kept(want.folder, want.since)
        let left = want.pieces.filter { here[$0.name] == nil }
        if left.isEmpty {
          wants[voice] = nil
          save()
        }
        for piece in left {
          let id = "\(voice)/\(piece.name)"
          guard !going.contains(id), !later.contains(id) else { continue }
          guard room > 0 else {
            unasked += 1
            continue
          }
          let task = line.downloadTask(with: piece.url)
          task.taskDescription = id
          going.insert(id)
          room -= 1
          task.resume()
        }
      }
      then()
      let others = again
      again = []
      if !others.isEmpty { fill { others.forEach { $0() } } }
    }
  }

  func urlSession(_ session: URLSession, downloadTask task: URLSessionDownloadTask, didWriteData more: Int64, totalBytesWritten got: Int64, totalBytesExpectedToWrite of: Int64) {
    guard let id = task.taskDescription, wants[Recordings.parts(id).voice] != nil else { return }
    shown.withLock {
      if $0.ones[id] == nil { $0.turns += 1 }
      $0.ones[id] = (got, of, $0.ones[id]?.turn ?? $0.turns)
      $0.all += more
    }
  }

  func urlSession(_ session: URLSession, downloadTask task: URLSessionDownloadTask, didFinishDownloadingTo file: URL) {
    // it's gone as soon as this returns
    guard let id = task.taskDescription else { return }
    let (voice, name) = Recordings.parts(id)
    // the voice can be let go of while its last chapter is on the way
    guard let want = wants[voice] else { return }
    guard (task.response as? HTTPURLResponse)?.statusCode == 200 else {
      return missed(id)
    }
    let place = Recordings.place(want.folder)
    let to = place.appendingPathComponent("\(name).mp3")
    do {
      try FileManager.default.createDirectory(at: place, withIntermediateDirectories: true)
      try? FileManager.default.removeItem(at: to)
      try FileManager.default.moveItem(at: file, to: to)
      let bytes = (try? to.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
      tell?("came", ["voice": voice, "name": name, "bytes": bytes])
    } catch { noRoom(voice) }
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    // one that was taken back can be on its way again already
    guard let id = task.taskDescription, (error as? URLError)?.code != .cancelled else { return }
    let voice = Recordings.parts(id).voice
    shown.withLock { $0.ones[id] = nil }
    going.remove(id)
    if let error = error as? URLError, wants[voice] != nil {
      if [.cannotWriteToFile, .cannotCreateFile, .cannotMoveFile, .cannotCloseFile].contains(error.code) { return noRoom(voice) }
      missed(id)
    }
    if going.isEmpty || unasked > 0 && going.count <= most / 2 + 2 { fill() }
  }

  private func missed(_ id: String) {
    // one wait for all of them
    if later.isEmpty {
      queue.asyncAfter(deadline: .now() + 60) { [weak self] in
        self?.later = []
        self?.fill()
      }
    }
    later.insert(id)
    tell?("missed", ["voice": Recordings.parts(id).voice, "why": "lost"])
  }

  private func noRoom(_ voice: String) {
    guard !full else { return }
    full = true
    shown.withLock { $0.ones = [:] }
    line.getAllTasks { $0.forEach { $0.cancel() } }
    tell?("missed", ["voice": voice, "why": "full"])
  }

  /// All that iOS had was fetched while the app was shut. It gets more before it's told we're done.
  func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
    fill {
      // Expo's file system takes in every session's handler, and lets go of ours when it's told.
      // Asking for it anywhere but on the main thread ends the app
      DispatchQueue.main.async {
        ExpoAppDelegateSubscriberRepository.getSubscriberOfType(FileSystemBackgroundSessionHandler.self)?.invokeCompletionHandler(forSessionIdentifier: Recordings.session)
      }
    }
  }
}

struct Asked: Record {
  @Field var name = ""
  @Field var url: URL?
}

public class RecordingsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("Recordings")
    Events("came", "missed")

    OnCreate { Recordings.shared.tell = { [weak self] name, what in self?.sendEvent(name, what) } }

    Function("want") { (voice: String, folder: String, since: Double, pieces: [Asked]) in
      let pieces = pieces.compactMap { one in one.url.map { Recordings.Piece(name: one.name, url: $0) } }
      Recordings.shared.want(voice, folder, Date(timeIntervalSince1970: since / 1000), pieces)
    }
    Function("stop") { (voice: String) in Recordings.shared.stop(voice) }
    Function("wanted") { Recordings.shared.wanted }
    Function("now") { Recordings.shared.now() }
    Function("kept") { (folder: String, since: Double) in Recordings.kept(folder, Date(timeIntervalSince1970: since / 1000)) }
  }
}

public class RecordingsLaunch: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    Recordings.shared.start()
    return true
  }
}
