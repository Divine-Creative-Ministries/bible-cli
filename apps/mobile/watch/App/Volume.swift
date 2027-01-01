import AVFoundation
import SwiftUI
import WatchKit

/// While it's being read aloud, the crown is the volume. Paused, it scrolls the words.
/// This goes inside the page that scrolls: only from in there does the watch's volume
/// control hand the crown back to the page when it lets go.
struct VolumeCrown: View {
  /// it's being read, and nothing is open over the words
  var mine: Bool
  /// when a finger last had the page, which may have taken the crown along
  var touched: Date?
  @State private var knob = Knob()
  @Environment(\.isLuminanceReduced) private var dimmed
  @Environment(\.scenePhase) private var phase

  var body: some View {
    // the only thing on a watch that's allowed to change its volume. It has a look of its own, which stays out of sight
    Control(knob: knob).frame(width: 40, height: 40).opacity(0.011).allowsHitTesting(false)
      .accessibilityHidden(true)
      // it stays on the screen while the words go by
      .visualEffect { view, box in view.offset(y: 70 - box.frame(in: .scrollView).minY) }
      .onChange(of: touched) { if mine { turn() } }
      // the screen dimmed or lit up again
      .onChange(of: dimmed) { turn() }
      .onChange(of: phase) { turn() }
      .task(id: mine) {
        turn()
        // a watch doesn't say when the crown went elsewhere, so it's asked for again now and then, but never in the middle of a turn
        while mine, !Task.isCancelled {
          try? await Task.sleep(for: .seconds(2))
          if !Task.isCancelled, !Loudness.shared.turning { knob.control?.focus() }
        }
      }
  }

  private func turn() { knob.turn(mine) }

  private struct Control: WKInterfaceObjectRepresentable {
    var knob: Knob
    func makeWKInterfaceObject(context: Context) -> WKInterfaceVolumeControl {
      let control = WKInterfaceVolumeControl(origin: .local)
      knob.control = control
      return control
    }
    func updateWKInterfaceObject(_ control: WKInterfaceVolumeControl, context: Context) {}
  }

  /// The watch's own volume control, and whether the crown is to turn it.
  @MainActor
  private final class Knob {
    weak var control: WKInterfaceVolumeControl?
    private var asked: Task<Void, Never>?

    /// The page is still settling when it comes up, so it's said again when that's over.
    func turn(_ mine: Bool) {
      asked?.cancel()
      asked = Task {
        for wait in [0, 0.3, 0.6] {
          try? await Task.sleep(for: .seconds(wait))
          if Task.isCancelled { return }
          mine ? control?.focus() : control?.resignFocus()
        }
      }
    }
  }
}

/// How loud it is. It comes up beside the crown as you turn, and goes away again.
struct VolumeBar: View {
  @ObservedObject private var loudness = Loudness.shared
  @Environment(\.accessibilityReduceMotion) private var still

  var body: some View {
    let left = WKInterfaceDevice.current().crownOrientation == .left
    GeometryReader { box in
      Bar(level: loudness.level)
        .opacity(loudness.turning ? 1 : 0)
        .animation(still ? nil : .easeOut(duration: loudness.turning ? 0.12 : 0.4), value: loudness.turning)
        // level with the crown, where the watch puts the bar of a page you scroll
        .position(x: left ? 6 : box.size.width - 6, y: box.size.height * 0.29)
    }
    .ignoresSafeArea()
    .allowsHitTesting(false)
    .accessibilityHidden(true)
    .task { await loudness.watch() }
  }

  private struct Bar: View {
    var level: Float
    var body: some View {
      Capsule().fill(Look.linen.opacity(0.25))
        .overlay(alignment: .bottom) { Capsule().fill(Look.gold).frame(height: 46 * CGFloat(level)) }
        .frame(width: 6, height: 46)
        .clipShape(Capsule())
        .background(Capsule().fill(.black).padding(-3))
    }
  }
}

/// How loud the watch is set, and whether someone is changing that right now.
@MainActor
private final class Loudness: ObservableObject {
  static let shared = Loudness()
  @Published private(set) var level = AVAudioSession.sharedInstance().outputVolume
  @Published private(set) var turning = false
  private var rest: Task<Void, Never>?

  /// For as long as the words are up.
  func watch() async {
    while !Task.isCancelled {
      let now = AVAudioSession.sharedInstance().outputVolume
      if now != level { turned(now) }
      try? await Task.sleep(for: .milliseconds(turning ? 60 : 200))
    }
  }

  private func turned(_ to: Float) {
    (level, turning) = (to, true)
    rest?.cancel()
    rest = Task {
      try? await Task.sleep(for: .seconds(1.2))
      if !Task.isCancelled { turning = false }
    }
  }
}
