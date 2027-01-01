import AVFoundation
import SwiftUI
import WatchKit

/// The microphone. A recording goes on when your wrist drops, and it's kept
/// however it ends: only throwing it away yourself doesn't. The sound is made
/// the same way as on the iPhone (src/listen/recorder.ts).
@MainActor
final class Recorder: NSObject, ObservableObject {
  static let shared = Recorder()

  struct Sound {
    var id: String
    var began: Date
    var seconds: Double
    var levels: [Float]
  }
  enum State: Equatable {
    case off, starting, on, paused
    /// it's over, and this is how long it was
    case kept(Double)
    case failed(String)
  }

  @Published private(set) var state: State = .off
  @Published private(set) var seconds: Double = 0
  /// the latest levels from 0 to 1, the newest first
  @Published private(set) var recent: [CGFloat] = []
  @Published private(set) var about = Subject()
  /// what else it could be about: the whole chapter, or nothing
  private var others: [Subject] = []

  private var recorder: AVAudioRecorder?
  private var id = ""
  private var began = Date.now
  private var levels: [Float] = []
  private var timer: Timer?
  /// counts starts, so one that was called off while the watch was still asking knows it
  private var turn = 0

  private static let most: Double = 60 * 60
  private static let how: [String: Any] = [
    AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 22_050, AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 32_000,
  ]

  /// the page it's on is up
  var open: Bool { state != .off }

  override private init() {
    super.init()
    NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
      let ended = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.ended.rawValue
      Task { @MainActor in self?.interrupted(ended) }
    }
  }

  /// About what you say, or about the verse you're listening to.
  func start(_ about: Subject? = nil) {
    // asked for twice, like from the watch face while it's already listening
    guard recorder == nil, state != .starting else { return }
    turn += 1
    let mine = turn
    let about = about ?? (Listener.shared.fresh ? Listener.shared.subject() : nil) ?? Subject()
    self.about = about
    others = about.plan == nil && !about.prayer ? about.start.map { [Subject.chapter(Spot(verse: $0)), Subject()] } ?? [] : []
    (state, seconds, recent, levels) = (.starting, 0, [], [])
    Task {
      guard await AVAudioApplication.requestRecordPermission() else {
        if mine == turn { state = .failed("Bible CLI can’t use the microphone. You can turn it on in the watch’s Settings, under Privacy & Security.") }
        return
      }
      guard mine == turn else { return }
      Listener.shared.hold()
      WKInterfaceDevice.current().play(.start) // before the microphone opens: it would hear it
      try? await Task.sleep(for: .milliseconds(250))
      guard mine == turn else { return }
      begin()
    }
  }

  private func begin() {
    do {
      let session = AVAudioSession.sharedInstance()
      try? session.setActive(false)
      // the Bible may have been playing, which goes by the way for long recordings, and there's no microphone on that one
      try session.setCategory(.record, mode: .default, policy: .default)
      try session.setActive(true)
      began = .now
      id = noteId(at: began)
      let r = try AVAudioRecorder(url: Here.shared.shelf.sound(id), settings: Recorder.how)
      r.isMeteringEnabled = true
      guard r.record() else { throw CocoaError(.fileWriteUnknown) }
      recorder = r
      state = .on
      let t = Timer(timeInterval: 0.1, repeats: true) { [weak self] _ in Task { @MainActor in self?.tick() } }
      RunLoop.main.add(t, forMode: .common)
      timer = t
    } catch {
      putAway()
      Listener.shared.letGo()
      state = .failed("It couldn’t start recording. Something else may be using the microphone, like a call.")
    }
  }

  private func tick() {
    guard let r = recorder, state == .on, r.isRecording else { return }
    r.updateMeters()
    let level = r.averagePower(forChannel: 0)
    levels.append(level)
    seconds = r.currentTime
    recent = Array(([CGFloat(max(0, min(1, (level + 50) / 45)))] + recent).prefix(Fan.count))
    if seconds >= Recorder.most { stop() }
  }

  private func interrupted(_ ended: Bool) {
    guard let r = recorder else { return }
    if ended {
      try? AVAudioSession.sharedInstance().setActive(true)
      state = r.record() ? .on : .paused
    } else {
      state = .paused
    }
  }

  var canTurn: Bool { !others.isEmpty }
  /// From the verse to its chapter, to nothing, and back.
  func turnSubject() {
    guard !others.isEmpty else { return }
    others.append(about)
    about = others.removeFirst()
  }

  /// Goes on after a call that didn't hand the microphone back.
  func goOn() { interrupted(true) }

  /// Stops, and keeps it.
  func stop() {
    guard let r = recorder else {
      turn += 1 // called off before it began
      state = .off
      Listener.shared.letGo()
      return
    }
    let sound = Sound(id: id, began: began, seconds: max(seconds, r.currentTime), levels: levels)
    r.stop()
    putAway()
    defer { Listener.shared.letGo() }
    // pressed twice by accident
    if sound.seconds < 0.8 {
      erase(sound.id)
      state = .off
      return
    }
    do {
      try Here.shared.keep(sound, about: about)
      WKInterfaceDevice.current().play(.success)
      state = .kept(sound.seconds)
    } catch {
      erase(sound.id)
      state = .failed("That recording was lost. The watch may be full.")
    }
  }

  /// Stops, and throws it away.
  func drop() {
    turn += 1
    recorder?.stop()
    if recorder != nil { erase(id) }
    putAway()
    state = .off
    Listener.shared.letGo()
  }

  func close() {
    if recorder == nil { state = .off }
  }

  private func erase(_ id: String) { try? FileManager.default.removeItem(at: Here.shared.shelf.sound(id)) }
  private func putAway() {
    timer?.invalidate()
    timer = nil
    recorder = nil
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
  }
}
