import Foundation
import os
import WatchKit

/// The whole Bible read aloud, kept on the watch to hear with nothing around. They come over Wi-Fi, and go on coming while the app is shut.
@MainActor
final class Keep: ObservableObject {
  static let shared = Keep()
  /// how many of a book's chapters are here
  struct Kept: Equatable {
    var done: Int
    var of: Int
    var whole: Bool { done >= of }
  }
  /// By voice and book, "hays:43". Nothing for a book that isn't here or coming.
  @Published private(set) var books: [String: Kept] = [:]
  /// the ones that were asked for and aren't whole yet, in that order
  @Published private(set) var wanted: [String] = UserDefaults.standard.stringArray(forKey: "wanted") ?? [] {
    didSet { UserDefaults.standard.set(wanted, forKey: "wanted") }
  }
  @Published private(set) var trouble: String?
  /// whether to keep the whole Bible is asked once, the first time the app is open with nothing else going on
  @Published var asking = false {
    didSet { if oldValue, !asking { UserDefaults.standard.set(true, forKey: "asked") } }
  }

  static func key(_ voice: Voice, _ book: Int) -> String { "\(voice.id):\(book)" }
  static func read(_ key: String) -> (voice: Voice, book: Int)? {
    let parts = key.split(separator: ":")
    guard parts.count == 2, let book = Int(parts[1]), (1...66).contains(book) else { return nil }
    return (Voice.called(String(parts[0])), book)
  }

  private nonisolated static func place(_ name: String) -> URL { FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent(name, isDirectory: true) }
  nonisolated static var folder: URL { place("recordings") }
  /// Where they were kept until the recordings were made louder. What's in there plays until the louder one has come.
  nonisolated static var quieter: URL { place("audio") }
  nonisolated static func name(_ voice: String, _ spot: Spot) -> String { "\(voice)-\(spot.book)-\(spot.chapter)" }
  nonisolated static func file(_ voice: String, _ spot: Spot, in folder: URL = folder) -> URL { folder.appendingPathComponent("\(name(voice, spot)).mp3") }

  /// The chapter on this watch, or where to stream it from. The quieter ones weren't all saved
  /// at an even rate, and the player has to go through one of those before it can jump in it.
  func source(_ voice: Voice, _ spot: Spot) -> (url: URL, even: Bool) {
    for folder in [Keep.folder, Keep.quieter] {
      let here = Keep.file(voice.id, spot, in: folder)
      if FileManager.default.fileExists(atPath: here.path) { return (here, folder == Keep.folder) }
    }
    return (voice.url(spot), true)
  }

  /// why one didn't come: the server said no, it took too long, the connection went, or there's no room
  enum Miss { case refused, slow, lost, full }

  private let line = Line()
  /// the files that are here, by name, and how large they are
  private var files: [String: Int64] = [:]
  /// the same by book, "hays:43"
  private var weights: [String: Int64] = [:]

  /// The app is in front, or it's reading aloud. Then it runs, and fetches them itself.
  private var awake = false
  private var front = false
  /// what the app is fetching itself
  private var near: [String: URLSessionTask] = [:]
  /// what the watch had begun with when the app woke up, which it may finish
  private var begun: Set<String> = []
  /// what didn't come when the app tried, so it's left to the watch
  private var later: Set<String> = []
  /// the connection went, and it's not time to try again yet
  private var rest: Task<Void, Never>?
  private var tries = 0
  private var full = false
  private var leaving = false
  /// sees to it that something keeps coming
  private var lookout: Task<Void, Never>?
  private static let lost = "The connection was lost. Trying again."

  private init() {
    var folder = Keep.folder
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    var how = URLResourceValues()
    how.isExcludedFromBackup = true // hours of sound that can be fetched again
    try? folder.setResourceValues(how)
    // the quieter ones come again, louder, and each goes when the new one is here
    let old = Set(Keep.names(in: Keep.quieter).compactMap(Keep.book))
    if old.isEmpty { try? FileManager.default.removeItem(at: Keep.quieter) } else { wanted += old.subtracting(wanted).sorted() }
    look()
  }

  private static func names(in folder: URL) -> [String] {
    ((try? FileManager.default.contentsOfDirectory(atPath: folder.path)) ?? []).filter { $0.hasSuffix(".mp3") }.map { String($0.dropLast(4)) }
  }
  private static func bytes(_ file: URL) -> Int64 { Int64((try? file.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0) }
  /// "hays-43-1" is in "hays:43"
  private static func book(_ name: String) -> String? {
    let parts = name.split(separator: "-")
    return parts.count == 3 ? "\(parts[0]):\(parts[1])" : nil
  }

  /// What's here, going by the files.
  private func look() {
    let there = (try? FileManager.default.contentsOfDirectory(at: Keep.folder, includingPropertiesForKeys: [.fileSizeKey])) ?? []
    files = Dictionary(there.filter { $0.pathExtension == "mp3" }.map { ($0.deletingPathExtension().lastPathComponent, Keep.bytes($0)) }) { $1 }
    count()
  }
  private func count() {
    var here: [String: Int] = [:]
    weights = [:]
    for (name, bytes) in files {
      guard let book = Keep.book(name) else { continue }
      here[book, default: 0] += 1
      weights[book, default: 0] += bytes
    }
    for key in wanted where here[key] == nil { here[key] = 0 }
    books = Dictionary(uniqueKeysWithValues: here.compactMap { key, done in Keep.read(key).map { (key, Kept(done: done, of: Library.shared.books[$0.book - 1].chapters)) } })
    wanted.removeAll { books[$0]?.whole == true }
  }

  /// Goes on with whatever was asked for. When the app starts, and whenever something came or didn't.
  func goOn() {
    if awake { fetch() } else { Task { await leave() } }
  }

  /// The chapters that were asked for and aren't here, one after the other, for as long as `then` says to go on.
  private func missing(_ then: (Voice, Spot, String) -> Bool) {
    for key in wanted {
      guard let (voice, book) = Keep.read(key) else { continue }
      for chapter in 1...Library.shared.books[book - 1].chapters {
        let spot = Spot(book, chapter)
        let name = Keep.name(voice.id, spot)
        if files[name] == nil, !then(voice, spot, name) { return }
      }
    }
  }

  /// The app fetches a few itself.
  private func fetch() {
    guard awake, rest == nil, !full else { return }
    // one at a time beside a voice that's coming over the same line, or when the line is slow
    let most = Listener.shared.streaming || !later.isEmpty ? 1 : 3
    guard near.count < most else { return }
    missing { voice, spot, name in
      guard near[name] == nil, !begun.contains(name), !later.contains(name) else { return true }
      near[name] = line.fetch(voice.url(spot), name, now: true)
      return near.count < most
    }
    guard near.isEmpty else { return }
    // only what the watch had begun with is left, or what the app couldn't get
    if !begun.isEmpty {
      begun = []
      fetch()
    } else if !later.isEmpty { Task { await leave() } }
  }

  /// Lets go of what the app is fetching itself.
  private func dropNear(_ start: String = "") {
    for (name, task) in near where name.hasPrefix(start) {
      task.cancel()
      near[name] = nil
    }
  }
  /// Some requests are never answered and don't fail either, for minutes. When nothing
  /// has come for a while, they're asked again.
  private func look(out on: Bool) {
    lookout?.cancel()
    lookout = !on ? nil : Task {
      var (last, quiet) = (line.tally.now.all, 0)
      while true {
        try? await Task.sleep(for: .seconds(4))
        if Task.isCancelled { return }
        let now = line.tally.now
        if now.all != last, trouble == Keep.lost { trouble = nil }
        quiet = now.all == last && !near.isEmpty ? quiet + 1 : 0
        last = now.all
        guard quiet >= 5 else { continue }
        quiet = 0
        trouble = now.waiting ? nil : Keep.lost
        dropNear()
        fetch()
      }
    }
  }

  /// Leaves the rest to the watch. Plenty at once: it lets an app that's shut ask for more
  /// only now and then, and waits longer each time.
  private func leave() async {
    // two at once would each ask for the same ones
    guard !leaving else { return }
    leaving = true
    defer { leaving = false }
    let going = await line.coming()
    var room = 400 - going.count
    guard room > 0, !full else { return }
    missing { voice, spot, name in
      guard !going.contains(name), near[name] == nil, !awake || later.contains(name) else { return true }
      line.fetch(voice.url(spot), name, now: false)
      room -= 1
      return room > 0
    }
  }

  /// The app came to the front, or left it.
  func inFront(_ yes: Bool) {
    front = yes
    settle()
    guard yes else { return }
    // someone's looking, so it tries again now
    rest?.cancel()
    (rest, tries) = (nil, 0)
  }
  /// It runs for as long as it's in front or reading aloud. After that the watch goes on without it.
  func settle() {
    let now = front || Listener.shared.playing
    guard now != awake else { return }
    awake = now
    look(out: now)
    later = []
    full = false
    rest?.cancel()
    (rest, tries) = (nil, 0)
    if now {
      Task {
        begun = await line.takeBack()
        if awake { fetch() }
      }
    } else {
      dropNear()
      line.tally.moves()
      // the watch puts an app to sleep right after it's left, so it's asked for a moment more
      let handed = DispatchSemaphore(value: 0)
      ProcessInfo.processInfo.performExpiringActivity(withReason: "Leaving the rest to the watch") { over in if !over { _ = handed.wait(timeout: .now() + 10) } }
      Task {
        await leave()
        handed.signal()
      }
    }
  }

  private func keep(_ voice: Voice, _ some: [Int]) {
    let new = some.map { Keep.key(voice, $0) }.filter { !wanted.contains($0) && books[$0]?.whole != true }
    guard !new.isEmpty else { return }
    let need = some.reduce(0) { $0 + Library.shared.size($1, voice) }
    let free = (try? Keep.folder.resourceValues(forKeys: [.volumeAvailableCapacityKey]))?.volumeAvailableCapacity
    // and some left over, for the notes you speak
    if let free, Double(free) / 1_000_000 < need + 200 {
      trouble = "There isn’t room for that. It needs \(size(need)), and this watch has \(size(Double(free) / 1_000_000)) left."
      return
    }
    (trouble, full) = (nil, false)
    wanted += new
    look()
    goOn()
    // and the words it reads, for a Bible that didn't come with the app
    Task { await Library.shared.get(voice) }
  }

  // ------------------------------------------------------- all of the Bible

  /// How many of its chapters are here.
  func bible(_ voice: Voice) -> Kept {
    let all = Library.shared.books.enumerated()
    return Kept(done: all.reduce(0) { $0 + min($1.element.chapters, books[Keep.key(voice, $1.offset + 1)]?.done ?? 0) }, of: all.reduce(0) { $0 + $1.element.chapters })
  }
  /// All of it was asked for, and some of it isn't here yet.
  func coming(_ voice: Voice) -> Bool {
    let left = (1...66).filter { books[Keep.key(voice, $0)]?.whole != true }
    return !left.isEmpty && left.allSatisfy { wanted.contains(Keep.key(voice, $0)) }
  }
  /// How much of it is still to come, in MB.
  func left(_ voice: Voice) -> Double {
    (1...66).filter { books[Keep.key(voice, $0)]?.whole != true }.reduce(0) { $0 + Library.shared.size($1, voice) }
  }
  /// The book you're in comes first, and the rest in their order.
  func keepBible(_ voice: Voice) {
    let first = (Listener.shared.chapter?.spot ?? Listener.shared.place.map { Spot(verse: $0.verse) })?.book ?? 43
    keep(voice, [first] + (1...66).filter { $0 != first })
  }
  /// What has come stays.
  func stop(_ voice: Voice) {
    wanted.removeAll { Keep.read($0)?.voice == voice }
    letGo("\(voice.id)-")
    look()
  }
  private func letGo(_ start: String) {
    line.stop(start)
    dropNear(start)
    later = later.filter { !$0.hasPrefix(start) }
    begun = begun.filter { !$0.hasPrefix(start) }
    trouble = nil
  }
  func dropBible(_ voice: Voice) {
    stop(voice)
    let its = { (name: String) in name.hasPrefix("\(voice.id)-") }
    let gone = [Keep.folder, Keep.quieter].flatMap { folder in Keep.names(in: folder).filter(its).map { folder.appendingPathComponent("\($0).mp3") } }
    files = files.filter { !its($0.key) }
    count()
    // a thousand files take a moment, and the page shouldn't stand still for it
    Task.detached(priority: .userInitiated) { for file in gone { try? FileManager.default.removeItem(at: file) } }
  }

  /// The first time the app is open, unless it's all here or on its way.
  func ask() {
    let voice = Listener.shared.voice
    guard !UserDefaults.standard.bool(forKey: "asked"), !asking, !coming(voice), !bible(voice).whole else { return }
    asking = true
  }

  func dropAll() {
    wanted = []
    letGo("")
    for folder in [Keep.folder, Keep.quieter] {
      for file in (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? [] { try? FileManager.default.removeItem(at: file) }
    }
    look()
  }

  /// One came. Counted by itself, since looking through more than a thousand files each time is work.
  fileprivate func came(_ name: String, kept: Bool) {
    near[name] = nil
    begun.remove(name)
    (trouble, tries) = (nil, 0)
    if kept, let key = Keep.book(name) {
      let bytes = Keep.bytes(Keep.folder.appendingPathComponent("\(name).mp3"))
      if files[name] == nil { books[key]?.done += 1 }
      weights[key, default: 0] += bytes - (files[name] ?? 0)
      files[name] = bytes
      if books[key]?.whole == true { wanted.removeAll { $0 == key } }
    }
    goOn()
  }

  /// One couldn't.
  fileprivate func missed(_ name: String, _ why: Miss) {
    let mine = near.removeValue(forKey: name) != nil
    begun.remove(name)
    switch why {
    case .full:
      (trouble, full) = ("This watch is full.", true)
      line.stop("")
      dropNear()
    case .refused, .slow:
      if why == .refused { trouble = "A recording couldn’t be fetched. Try again later." }
      if mine {
        later.insert(name)
        goOn()
      }
    case .lost:
      guard awake else {
        if !mine { trouble = "The connection was lost. It goes on the next time you open Bible CLI on Wi-Fi." }
        return
      }
      // the page says so itself when there's nothing to fetch it over
      trouble = line.tally.now.waiting ? nil : Keep.lost
      guard rest == nil else { return }
      tries += 1
      // sooner while someone's looking
      let wait = min(front ? 8 : 60, 2 * pow(2, Double(tries)))
      rest = Task {
        try? await Task.sleep(for: .seconds(wait))
        guard !Task.isCancelled else { return }
        rest = nil
        fetch()
      }
    }
  }

  // ------------------------------------------------------- for the page that shows it

  var tally: Tally.State { line.tally.now }
  /// How much of these books is here, in MB, and how much there is altogether.
  func much(_ voice: Voice, _ some: ClosedRange<Int> = 1...66) -> (here: Double, all: Double) {
    (some.reduce(0) { $0 + Double(weights[Keep.key(voice, $1)] ?? 0) / 1_000_000 }, some.reduce(0) { $0 + Library.shared.size($1, voice) })
  }

  /// The watch woke the app because some of them came.
  func woken(_ task: WKURLSessionRefreshBackgroundTask) { line.woken(task) }
}

/// What's on the line, counted as it comes. It's written from the threads the watch
/// fetches on, and read by whoever shows it.
final class Tally: Sendable {
  struct One { var got: Int64; var of: Int64; var turn: Int }
  struct State {
    var ones: [String: One] = [:]
    /// everything that came since the app started
    var all: Int64 = 0
    var turn = 0
    /// there's nothing to fetch it over yet
    var waiting = false
  }
  private let state = OSAllocatedUnfairLock(initialState: State())
  var now: State { state.withLock { $0 } }

  /// It was asked for. The first one asked for stays the first, whichever answers first.
  func begins(_ name: String) {
    state.withLock {
      $0.turn += 1
      $0.ones[name] = One(got: 0, of: 0, turn: $0.turn)
    }
  }
  func came(_ name: String, _ more: Int64, _ got: Int64, _ of: Int64) {
    state.withLock {
      $0.waiting = false
      $0.all += more
      if $0.ones[name] == nil { $0.turn += 1 }
      $0.ones[name] = One(got: got, of: of, turn: $0.ones[name]?.turn ?? $0.turn)
    }
  }
  func over(_ name: String) { state.withLock { $0.ones[name] = nil } }
  func waits() { state.withLock { $0.waiting = true } }
  func moves() { state.withLock { $0.waiting = false } }
}

/// How the recordings get here. While the app runs it fetches them itself, a few at
/// a time, and they start right away. The watch fetches for an app that's shut, but
/// when it likes: often not before it's on the charger.
private final class Line: NSObject, URLSessionDownloadDelegate {
  private static let name = "org.biblecli.app.watch.audio"
  let tally = Tally()
  private var tasks: [WKURLSessionRefreshBackgroundTask] = []
  private lazy var away: URLSession = {
    let how = URLSessionConfiguration.background(withIdentifier: Line.name)
    how.sessionSendsLaunchEvents = true
    how.isDiscretionary = false
    return URLSession(configuration: Line.careful(how), delegate: self, delegateQueue: nil)
  }()
  private lazy var near: URLSession = {
    let how = URLSessionConfiguration.default
    how.urlCache = nil
    // the watch ends anything an app fetches itself after two and a half minutes
    how.timeoutIntervalForResource = 150
    return URLSession(configuration: Line.careful(how), delegate: self, delegateQueue: nil)
  }()
  /// Hours of sound, and not out of someone's data plan.
  private static func careful(_ how: URLSessionConfiguration) -> URLSessionConfiguration {
    how.allowsExpensiveNetworkAccess = false
    how.allowsConstrainedNetworkAccess = false
    how.waitsForConnectivity = true
    return how
  }

  /// What the watch was asked to fetch and hasn't yet.
  func coming() async -> Set<String> {
    Set(await away.allTasks.filter { $0.state == .running || $0.state == .suspended }.compactMap(\.taskDescription))
  }
  /// Takes back what the watch hasn't begun with, and tells what it has.
  func takeBack() async -> Set<String> {
    var begun: Set<String> = []
    for task in await away.allTasks where task.state == .running || task.state == .suspended {
      if task.countOfBytesReceived > 0, let name = task.taskDescription { begun.insert(name) } else { task.cancel() }
    }
    return begun
  }
  @discardableResult func fetch(_ url: URL, _ name: String, now: Bool) -> URLSessionTask {
    let task = (now ? near : away).downloadTask(with: url)
    task.taskDescription = name
    if now {
      // what you're listening to goes first
      task.priority = URLSessionTask.lowPriority
      tally.begins(name)
    }
    task.resume()
    return task
  }
  /// All that start with this and were left to the watch.
  func stop(_ start: String) {
    away.getAllTasks { all in all.filter { $0.taskDescription?.hasPrefix(start) == true }.forEach { $0.cancel() } }
  }
  func woken(_ task: WKURLSessionRefreshBackgroundTask) {
    DispatchQueue.main.async {
      self.tasks.append(task)
      _ = self.away
    }
  }

  func urlSession(_ session: URLSession, downloadTask task: URLSessionDownloadTask, didWriteData more: Int64, totalBytesWritten got: Int64, totalBytesExpectedToWrite of: Int64) {
    if let name = task.taskDescription { tally.came(name, more, got, of) }
  }
  func urlSession(_ session: URLSession, taskIsWaitingForConnectivity task: URLSessionTask) { tally.waits() }

  func urlSession(_ session: URLSession, downloadTask task: URLSessionDownloadTask, didFinishDownloadingTo file: URL) {
    // it's gone as soon as this returns
    guard let name = task.taskDescription, (task.response as? HTTPURLResponse)?.statusCode == 200 else {
      let name = task.taskDescription ?? ""
      Task { @MainActor in Keep.shared.missed(name, .refused) }
      return
    }
    let to = Keep.folder.appendingPathComponent("\(name).mp3")
    do {
      // the voice can be let go of while its last chapter is on the way
      let parts = name.split(separator: "-")
      let wanted = UserDefaults.standard.stringArray(forKey: "wanted") ?? []
      let yes = parts.count == 3 && wanted.contains("\(parts[0]):\(parts[1])")
      if yes {
        try? FileManager.default.removeItem(at: to)
        try FileManager.default.moveItem(at: file, to: to)
        try? FileManager.default.removeItem(at: Keep.quieter.appendingPathComponent("\(name).mp3"))
      }
      Task { @MainActor in Keep.shared.came(name, kept: yes) }
    } catch {
      Task { @MainActor in Keep.shared.missed(name, .full) }
    }
  }
  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    let name = task.taskDescription ?? ""
    tally.over(name)
    guard let error = error as? URLError, error.code != .cancelled else { return }
    // one that never had a connection wasn't slow
    let why: Keep.Miss = session === near && error.code == .timedOut && !tally.now.waiting ? .slow : .lost
    Task { @MainActor in Keep.shared.missed(name, why) }
  }
  func urlSessionDidFinishEvents(forBackgroundURLSession session: URLSession) {
    DispatchQueue.main.async {
      self.tasks.forEach { $0.setTaskCompletedWithSnapshot(false) }
      self.tasks = []
    }
  }
}

/// "58 MB", "1.2 GB"
func size(_ mb: Double) -> String {
  mb >= 950 ? String(format: "%.1f GB", mb / 1000) : "\(max(1, Int(mb.rounded()))) MB"
}
