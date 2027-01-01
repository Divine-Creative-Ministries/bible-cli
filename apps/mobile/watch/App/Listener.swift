import AVFoundation
import MediaPlayer
import SwiftUI

/// The Bible read aloud, a chapter after the other. It plays what's kept on this
/// watch, or streams, and goes on when your wrist drops.
@MainActor
final class Listener: ObservableObject {
  static let shared = Listener()
  enum State: Equatable { case off, waiting, on, paused, failed(String) }
  enum Sleep: Equatable { case chapter, at(Date) }
  /// which verse something is about, for someone who's listening
  enum Which { case this, last, chapter }
  /// who's looking at the words: nobody, someone at a screen that has dimmed itself, or someone at one that's lit
  enum Eyes { case away, resting, here }
  static let speeds: [Float] = [0.75, 1, 1.25, 1.5, 1.75, 2]

  @Published private(set) var state: State = .off {
    didSet {
      guard state != oldValue else { return }
      turned(from: oldValue)
      // an app that's reading aloud goes on running, and can go on fetching
      Keep.shared.settle()
    }
  }
  @Published private(set) var chapter: Chapter?
  @Published private(set) var voice: Voice
  @Published private(set) var speed: Float
  @Published private(set) var sleep: Sleep?
  /// where you were, for the next time
  @Published private(set) var place: Place?
  /// the page with the words is up, and the one to pick a place on
  @Published var open = false
  @Published var choosing = false

  private let player = AVQueuePlayer()
  /// only these, for a day of a plan. Otherwise it goes on through the Bible
  private var list: [Spot]?
  private var spots: [ObjectIdentifier: Spot] = [:]
  /// the recording that was on when it was last looked at
  private var current: AVPlayerItem?
  /// where to start, until the recording is ready to
  private var pending: Double?
  /// counts what was asked for, so something slow knows it isn't wanted anymore
  private var turn = 0
  private var changes: [NSKeyValueObservation] = []
  private var beats: [Any] = []
  private var follow: Any?
  private var nap: Task<Void, Never>?
  /// paused only for as long as you're speaking a note
  private var held = false
  /// it was taken away by a call, or by Siri
  private var cut = false
  /// when it last went quiet
  private var quiet = Date.distantPast
  /// the last verse of a chapter that was heard to its end: the one this chapter came after, and the one it all stopped at
  private var before: Int?
  private var ended: Int?
  /// it's been heard since then, and nobody has counted it yet
  private var since: Date?
  private let valley = Listener.picture("night")

  private init() {
    let kept = UserDefaults.standard
    voice = Voice.called(kept.string(forKey: "voice") ?? Here.shared.study.voice)
    speed = Listener.speeds.first { $0 == kept.float(forKey: "speed") } ?? 1
    place = Here.shared.shelf.place
    player.defaultRate = speed
    changes = [
      player.observe(\.timeControlStatus) { [weak self] _, _ in Task { @MainActor in self?.look() } },
      player.observe(\.currentItem) { [weak self] _, _ in Task { @MainActor in self?.moved() } },
    ]
    // where you are is written down now and then, for a watch that's switched off
    beats = [player.addPeriodicTimeObserver(forInterval: CMTime(seconds: 20, preferredTimescale: 600), queue: .main) { [weak self] _ in Task { @MainActor in if self?.state == .on { self?.keepPlace() } } }]
    NotificationCenter.default.addObserver(forName: AVPlayerItem.failedToPlayToEndTimeNotification, object: nil, queue: .main) { [weak self] _ in Task { @MainActor in self?.lost() } }
    NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
      let kind = (note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt).flatMap(AVAudioSession.InterruptionType.init)
      let again = (note.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt).map(AVAudioSession.InterruptionOptions.init)?.contains(.shouldResume) == true
      Task { @MainActor in self?.interrupted(kind, again) }
    }
    let remote = MPRemoteCommandCenter.shared()
    remote.playCommand.addTarget { [weak self] _ in Task { @MainActor in self?.resume() }; return .success }
    remote.pauseCommand.addTarget { [weak self] _ in Task { @MainActor in self?.pause() }; return .success }
    remote.togglePlayPauseCommand.addTarget { [weak self] _ in Task { @MainActor in self?.toggle() }; return .success }
    for (command, by) in [(remote.skipForwardCommand, 15.0), (remote.skipBackwardCommand, -15.0)] {
      command.preferredIntervals = [15]
      command.addTarget { [weak self] _ in Task { @MainActor in if let self { self.seek(self.time + by) } }; return .success }
    }
  }

  // ---------------------------------------------------------- what you can do

  /// From a verse, or from the very start with the chapter's name.
  func play(_ spot: Spot, verse: Int = 1, only list: [Spot]? = nil) {
    let to = Library.shared.chapter(spot, voice)
    start(to, at: to.start(of: verse), list)
    open = true
  }

  /// Where you left it.
  func goOn() {
    // one that was heard to its end is over, and the next one is where to go on
    if chapter != nil, ended == nil { resume() } else {
      let spot = place.map { Spot(verse: $0.verse) } ?? Spot(43, 1)
      let to = Library.shared.chapter(spot, voice)
      // another voice gets to the same verse at another time
      let time = place.map { $0.voice == voice.id ? $0.time : to.start(of: $0.verse % 1000) } ?? 0
      start(to, at: time < to.length - 4 ? time : 0, nil)
    }
    open = true
  }

  func toggle() { state == .on || state == .waiting ? pause() : resume() }

  func pause() {
    (held, cut) = (false, false)
    guard chapter != nil else { return }
    turn += 1
    player.pause()
    state = .paused
  }

  func resume() {
    guard let chapter else { return }
    if case .at(let when) = sleep, when <= .now { setSleep(nil) }
    // it's over, or it didn't load: it has to be asked for again
    if player.currentItem == nil || player.currentItem?.status == .failed { return start(chapter, at: pending ?? 0, list) }
    turn += 1
    let mine = turn
    state = .waiting
    Task {
      guard await ready(mine) else { return }
      player.play()
    }
  }

  func seek(_ to: Double) {
    guard let chapter else { return }
    let time = max(0, min(to, max(0, chapter.length - 0.5)))
    if player.currentItem == nil { pending = time } else {
      pending = time
      player.seek(to: CMTime(seconds: time, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] _ in
        Task { @MainActor in
          guard let self, self.player.currentItem?.status == .readyToPlay else { return }
          self.pending = nil
          self.say()
          self.keepPlace()
        }
      }
    }
    (before, ended) = (nil, nil)
    Follow.shared.go(to: time, in: chapter)
  }

  /// Plays from a verse of the chapter that's open.
  func play(verse: Int) {
    guard let chapter else { return }
    if player.currentItem == nil { return start(chapter, at: chapter.start(of: verse), list) }
    if player.currentItem?.status == .readyToPlay { seek(chapter.start(of: verse)) } else { return start(chapter, at: chapter.start(of: verse), list) }
    if state != .on { resume() }
  }

  func set(speed: Float) {
    self.speed = speed
    UserDefaults.standard.set(speed, forKey: "speed")
    settle()
    player.defaultRate = speed
    if player.rate > 0 { player.rate = speed }
    if state == .on { since = .now }
  }

  /// Another voice picks up at the same verse.
  func set(voice: Voice) {
    UserDefaults.standard.set(voice.id, forKey: "voice")
    use(voice)
  }
  private func use(_ voice: Voice) {
    guard voice != self.voice else { return }
    let verse = verse
    self.voice = voice
    fetchWords()
    guard let old = chapter else { return }
    let to = Library.shared.chapter(old.spot, voice)
    let time = verse > 1 ? to.start(of: verse) : 0
    if state == .on || state == .waiting { start(to, at: time, list) } else {
      player.removeAllItems()
      (chapter, pending) = (to, time)
      Follow.shared.go(to: time, in: to)
    }
  }
  /// The iPhone's voice, for as long as you haven't picked one here.
  func suggest(voice id: String?) {
    guard let id, UserDefaults.standard.string(forKey: "voice") == nil, state != .on, state != .waiting else { return }
    use(Voice.called(id))
  }
  /// The words this voice reads, when they aren't on the watch yet.
  func fetchWords() {
    let voice = voice
    guard Library.shared.words(of: voice) == nil else { return }
    Task {
      await Library.shared.get(voice)
      if let c = chapter, voice == self.voice { chapter = Library.shared.chapter(c.spot, voice) }
    }
  }

  func setSleep(_ to: Sleep?) {
    nap?.cancel()
    player.volume = 1
    sleep = to
    line()
    guard case .at(let when) = to else { return }
    nap = Task {
      while !Task.isCancelled {
        let left = when.timeIntervalSinceNow
        if left <= 0 { break }
        // the last ten seconds get quieter
        player.volume = Float(min(1, left / 10))
        try? await Task.sleep(for: .seconds(min(left > 11 ? left - 10 : 0.5, 30)))
      }
      guard !Task.isCancelled else { return }
      if state == .on || state == .waiting { pause() }
      player.volume = 1
      sleep = nil
    }
  }

  /// While you speak a note about it.
  func hold() {
    let was = state == .on || state == .waiting || (cut && Date.now.timeIntervalSince(quiet) < 60)
    if was { pause() }
    held = was
  }
  /// And after, from the start of the line you were on.
  func letGo() {
    guard held, let chapter else { return }
    held = false
    if let line = chapter.phrases.last(where: { chapter.starts.indices.contains($0.from) && chapter.starts[$0.from] <= time + 0.1 }) { seek(max(0, chapter.starts[line.from] - 0.12)) }
    resume()
  }

  /// Puts it away. Where you were stays.
  func stop() {
    turn += 1
    held = false
    setSleep(nil)
    player.pause()
    // before the recording goes, which knows where it was
    if ended == nil, chapter != nil, state != .off, state != .on { keepPlace() }
    state = .off
    player.removeAllItems()
    (chapter, list, pending, spots) = (nil, nil, nil, [:])
    MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
  }
  /// Everything was deleted on the iPhone.
  func forget() {
    stop()
    (open, choosing) = (false, false)
    (place, quiet) = (nil, .distantPast)
    for key in ["voice", "speed"] { UserDefaults.standard.removeObject(forKey: key) }
  }

  // ---------------------------------------------------------- where it is

  var time: Double {
    if let pending { return pending }
    let t = player.currentTime().seconds
    return t.isFinite ? t : 0
  }
  /// The number of the verse that's being read.
  var verse: Int { chapter?.verse(at: time) ?? place.map { $0.verse % 1000 } ?? 1 }
  var playing: Bool { state == .on || state == .waiting }
  /// what's being read comes over the line, and isn't on this watch
  var streaming: Bool { playing && (current?.asset as? AVURLAsset)?.url.isFileURL != true }

  /// It's being listened to, or was until just now, here or on the iPhone.
  var fresh: Bool { playing || Date.now.timeIntervalSince(max(quiet, place.map { Date(timeIntervalSince1970: $0.at / 1000) } ?? .distantPast)) < 600 }

  /// What a note or a highlight made now is about. "The last verse" is the last
  /// one you heard: this one when it's nearly over, and otherwise the one before.
  func subject(_ which: Which = .this) -> Subject? {
    guard let spot = chapter?.spot ?? place.map({ Spot(verse: $0.verse) }) else { return nil }
    if which == .chapter { return Subject.chapter(ended.map { Spot(verse: $0) } ?? spot) }
    if let ended { return Subject.verse(ended) }
    let chapter = chapter ?? Library.shared.chapter(spot, Voice.called(place?.voice))
    guard let first = chapter.begins.first?.verse else { return place.map { Subject.verse($0.verse) } }
    let time = self.chapter == nil ? place?.time ?? 0 : time
    // you say it a moment after you heard it, when the next one may have begun
    let then = playing ? time - 1.5 * Double(speed) : time
    if then < 0, let before { return Subject.verse(before) }
    let this = chapter.verse(at: max(0, then))
    let one = spot.at * 1000 + this
    guard which == .last, chapter.share(of: this, by: time) < 0.75 else { return Subject.verse(one) }
    return Subject.verse(this > first ? spot.at * 1000 + chapter.verse(before: this) : before ?? one)
  }

  /// Where the iPhone stopped, when that was later than here.
  func hear(of other: Place?) {
    guard let other, !playing, other.at > place?.at ?? 0 else { return }
    if chapter != nil {
      // one that only stands there paused makes room for it, but not while you're looking at it
      if open { return }
      stop()
    }
    place = other
    Here.shared.shelf.keep(place: other)
  }

  /// The words follow along only while someone can see them. A dimmed screen is drawn
  /// about once a second, so there it's a line at a time, and a little ahead of the voice.
  func follow(_ eyes: Eyes) {
    if let follow { player.removeTimeObserver(follow) }
    follow = nil
    guard eyes != .away else { return }
    let lines = eyes == .resting
    let ahead = lines ? 0.4 * Double(speed) : 0
    if let chapter { Follow.shared.go(to: time + ahead, in: chapter, lines: lines) }
    follow = player.addPeriodicTimeObserver(forInterval: CMTime(value: lines ? 5 : 1, timescale: 10), queue: .main) { [weak self] _ in
      MainActor.assumeIsolated {
        guard let self, let chapter = self.chapter, self.pending == nil else { return }
        Follow.shared.go(to: self.time + ahead, in: chapter, lines: lines)
      }
    }
  }

  // ---------------------------------------------------------- how it's done

  private func start(_ to: Chapter, at time: Double, _ list: [Spot]?) {
    settle()
    turn += 1
    let mine = turn
    (held, cut, before, ended) = (false, false, nil, nil)
    self.list = list
    chapter = to
    pending = time
    state = .waiting
    Follow.shared.go(to: time, in: to)
    player.pause()
    player.removeAllItems()
    spots = [:]
    fetchWords()
    Task {
      guard await ready(mine) else { return }
      player.insert(item(to.spot), after: nil)
      if time > 0 { jump(time) }
      player.play()
      line()
      say()
      keepPlace()
    }
  }

  /// Before a recording is ready it can only be asked for a place without waiting for an answer.
  private func jump(_ time: Double) { player.seek(to: CMTime(seconds: time, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero) }

  private func item(_ spot: Spot) -> AVPlayerItem {
    let from = Keep.shared.source(voice, spot)
    // One that wasn't saved at an even rate has to be read from its start, or a jump lands a second or more
    // off. For the others that's only waiting: half a chapter came over the line before it went on in the middle of one.
    let item = AVPlayerItem(asset: AVURLAsset(url: from.url, options: [AVURLAssetPreferPreciseDurationAndTimingKey: !from.even]))
    item.audioTimePitchAlgorithm = .timeDomain // the one for speech
    spots[ObjectIdentifier(item)] = spot
    return item
  }

  private func after(_ spot: Spot) -> Spot? {
    guard let list else { return Library.shared.after(spot) }
    return list.firstIndex(of: spot).flatMap { $0 + 1 < list.count ? list[$0 + 1] : nil }
  }

  /// The next chapter stands ready behind this one, unless it's to stop here.
  private func line() {
    guard let now = player.currentItem, let spot = spots[ObjectIdentifier(now)] else { return }
    let next = sleep == .chapter ? nil : after(spot)
    let there = player.items().dropFirst()
    if there.count == (next == nil ? 0 : 1), there.first.flatMap({ spots[ObjectIdentifier($0)] }) == next { return }
    there.forEach(player.remove)
    if let next { player.insert(item(next), after: now) }
  }

  /// Something to hear it on, and the right to play. The watch asks for headphones here, when there are none and it needs them.
  private func ready(_ mine: Int) async -> Bool {
    let session = AVAudioSession.sharedInstance()
    do {
      try session.setCategory(.playback, mode: .spokenAudio, policy: .longFormAudio)
      let yes = try await session.activate(options: [])
      guard mine == turn else { return false }
      if !yes { state = .paused }
      return yes
    } catch {
      if mine == turn { state = .failed("Nothing to hear it on. Try your headphones") }
      return false
    }
  }

  /// The player started, stopped, or is waiting for more.
  private func look() {
    guard chapter != nil, state != .off else { return }
    if player.currentItem?.status == .failed { return lost() }
    switch player.timeControlStatus {
    case .playing:
      pending = nil
      state = .on
    case .waitingToPlayAtSpecifiedRate: if playing, player.currentItem != nil { state = .waiting }
    default: if state == .on, player.currentItem != nil { state = .paused }
    }
    say()
  }

  /// It went on to the next chapter by itself, or it's over.
  private func moved() {
    let old = current
    current = player.currentItem
    guard let was = chapter else { return }
    // the player steps over one it can't load, and would go through the whole Bible that way with no connection
    if let old, old !== current, old.status == .failed, spots[ObjectIdentifier(old)] == was.spot, playing {
      let at = old.currentTime().seconds
      pending = pending ?? (at.isFinite ? at : 0)
      return lost()
    }
    if let now = player.currentItem {
      guard let spot = spots[ObjectIdentifier(now)], spot != was.spot else { return }
      settle(through: true)
      let to = Library.shared.chapter(spot, voice)
      (chapter, before) = (to, was.last)
      Follow.shared.go(to: 0, in: to)
      if state == .on { since = .now }
      line()
      say()
      keepPlace()
    } else if state == .on || state == .waiting, player.items().isEmpty, pending == nil {
      // wound back, so pressing play hears it again
      settle(through: true)
      let again = list?.first.map { Library.shared.chapter($0, voice) } ?? was
      (chapter, pending, ended) = (again, 0, was.last)
      state = .paused
      if sleep == .chapter { setSleep(nil) }
      Follow.shared.go(to: 0, in: again)
      // the next time it's the chapter after this one
      if let next = Library.shared.after(was.spot) { note(Library.shared.chapter(next, voice), 0) }
    }
  }

  private func lost() {
    guard chapter != nil else { return }
    pending = time
    turn += 1
    settle()
    player.removeAllItems()
    state = .failed("Can’t reach the recording")
  }

  private func interrupted(_ kind: AVAudioSession.InterruptionType?, _ again: Bool) {
    if kind == .began, playing {
      cut = true
      player.pause()
      state = .paused
    } else if kind == .ended, cut, !Recorder.shared.open {
      cut = false
      if again { resume() }
    }
  }

  /// Counts what you really heard, for your year on the iPhone.
  private func turned(from was: State) {
    if state == .on { since = .now }
    if was == .on {
      quiet = .now
      settle()
      keepPlace()
    }
  }
  private func settle(through: Bool = false) {
    guard let since, let chapter else { return }
    let heard = Date.now.timeIntervalSince(since)
    self.since = nil
    guard heard >= 1 else { return }
    let id = through ? chapter.last : chapter.spot.at * 1000 + verse
    // a chapter heard to its end isn't a place to go on from
    try? Here.shared.add(Item(id: UUID().uuidString, kind: .heard, at: Date.now.milliseconds, start: id, end: id, seconds: heard.rounded(), time: through ? nil : time.rounded(), voice: voice.id))
  }

  private func keepPlace() { if let chapter { note(chapter, time) } }
  private func note(_ chapter: Chapter, _ time: Double) {
    place = Place(verse: chapter.spot.at * 1000 + chapter.verse(at: time), name: chapter.name, time: time.rounded(), voice: voice.id, at: Date.now.milliseconds)
    Here.shared.shelf.keep(place: place)
  }

  /// The watch asks for it from a thread of its own, so it can't belong to the main one.
  private nonisolated static func picture(_ name: String) -> MPMediaItemArtwork? {
    UIImage(named: name).map { image in MPMediaItemArtwork(boundsSize: image.size) { @Sendable _ in image } }
  }
  /// Tells the watch what's playing, for its own Now Playing page.
  private func say() {
    guard let chapter else { return }
    var now: [String: Any] = [
      MPMediaItemPropertyTitle: chapter.name, MPMediaItemPropertyArtist: voice.name, MPMediaItemPropertyAlbumTitle: "Bible CLI · \(voice.bible)",
      MPMediaItemPropertyPlaybackDuration: chapter.length, MPNowPlayingInfoPropertyElapsedPlaybackTime: time,
      MPNowPlayingInfoPropertyPlaybackRate: player.rate, MPNowPlayingInfoPropertyDefaultPlaybackRate: speed,
    ]
    if let valley { now[MPMediaItemPropertyArtwork] = valley }
    MPNowPlayingInfoCenter.default().nowPlayingInfo = now
    MPNowPlayingInfoCenter.default().playbackState = player.rate > 0 ? .playing : .paused
  }
}

/// The line that's being read, and how many of its words have been said. By
/// itself, so that only the words on the page are drawn again and nothing else.
@MainActor
final class Follow: ObservableObject {
  static let shared = Follow()
  /// its place in the chapter, or -1 before the first word
  @Published private(set) var phrase = -1
  @Published private(set) var said = 0

  /// `lines` lights a whole line up at once.
  func go(to time: Double, in chapter: Chapter, lines: Bool = false) {
    guard !chapter.starts.isEmpty else {
      if phrase != -1 { (phrase, said) = (-1, 0) }
      return
    }
    // a word lights up just before it's heard, so the eye gets there with the ear
    let words = begun(chapter.starts, by: time + 0.08)
    var (low, high) = (0, chapter.phrases.count)
    while low < high {
      let middle = (low + high) / 2
      if chapter.phrases[middle].from < words { low = middle + 1 } else { high = middle }
    }
    let at = low - 1
    let count = at < 0 ? 0 : lines ? chapter.phrases[at].ends.count : min(words - chapter.phrases[at].from, chapter.phrases[at].ends.count)
    if phrase != at { phrase = at }
    if said != count { said = count }
  }
}
