import SwiftUI

/// The fan with a round button where its light comes from. At rest it's the mark;
/// while you speak its pages reach out with your voice, from the middle. For
/// listening, one of its pages stands out: the book you're in.
struct Dial<Face: View>: View {
  /// the latest levels, the newest first; nothing at rest
  var voice: [CGFloat]?
  var book: Int?
  var label: String
  var press: () -> Void
  @ViewBuilder var face: Face
  @Environment(\.accessibilityReduceMotion) private var still

  var body: some View {
    GeometryReader { box in
      let r = min(box.size.width / 2, box.size.height * 0.72)
      let button = r * 0.86
      let hole = (button / 2 + r * 0.06) / r
      ZStack(alignment: .bottom) {
        Group {
          if let book {
            // these stand a little inside the rim, so the hole is a larger part of them
            let hole = hole * (150 + WheelPages.pad) / 150
            WheelPages(part: .rest, count: Fan.count, chosen: book, hole: hole).fill(Look.gold.opacity(0.3))
            WheelPages(part: .chosen, count: Fan.count, chosen: book, hole: hole).fill(Look.linen)
          } else {
            Fan(hole: hole).fill(Look.gold.opacity(voice == nil ? 0.3 : 0.16))
            if let voice { Fan(reach: reach(voice), hole: hole).fill(Look.gold).animation(.linear(duration: still ? 0.4 : 0.13), value: voice) }
            FanCursor(hole: hole).fill(Look.linen.opacity(voice == nil ? 0.75 : 1))
          }
        }
        .frame(width: r * 2, height: r)
        .offset(y: -button / 2)
        .accessibilityHidden(true)
        Button(action: press) {
          ZStack {
            Circle().fill(Look.gold)
            face.foregroundStyle(Look.night)
          }
          .frame(width: button, height: button)
          .contentShape(Circle())
        }
        .buttonStyle(Pressed())
        .accessibilityLabel(label)
        .doubleTap()
      }
      .frame(width: box.size.width, height: box.size.height, alignment: .center)
    }
  }

  private func reach(_ voice: [CGFloat]) -> [CGFloat] {
    if still {
      // they all rise and fall together, and nothing travels
      let last = voice.prefix(5)
      return Array(repeating: last.isEmpty ? 0 : max(0.04, last.reduce(0, +) / CGFloat(last.count)), count: Fan.count)
    }
    return (0..<Fan.count).map { i in
      let age = i < 39 ? 38 - i : i - 39
      return age < voice.count ? max(0.04, voice[age]) : 0
    }
  }
}

extension View {
  /// Two taps of finger and thumb do it, on a watch that knows them.
  @ViewBuilder func doubleTap() -> some View {
    if #available(watchOS 11, *) { handGestureShortcut(.primaryAction) } else { self }
  }
}

struct Pressed: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.scaleEffect(configuration.isPressed ? 0.94 : 1).opacity(configuration.isPressed ? 0.85 : 1)
  }
}

struct SpeakPage: View {
  var waiting: Int
  @ObservedObject private var listener = Listener.shared

  var body: some View {
    let about = listener.fresh ? listener.subject()?.name : nil
    VStack(spacing: 6) {
      Dial(label: "Record a note", press: { Recorder.shared.start() }) {
        Image(systemName: "mic.fill").font(.system(size: 30, weight: .medium))
      }
      Text("Speak a note").font(Look.heading(19)).foregroundStyle(Look.linen).accessibilityHidden(true)
      if let about {
        Text("on \(about)").font(Look.text(13, .footnote)).foregroundStyle(Look.soft).lineLimit(1)
      } else if waiting > 0 {
        Text(waiting == 1 ? "1 waiting for your iPhone" : "\(waiting) waiting for your iPhone").font(Look.text(12, .footnote)).foregroundStyle(Look.soft)
      }
    }
    .padding(.bottom, 4)
    .containerBackground(for: .tabView) { Look.page }
  }
}

/// Over everything while it's listening, whichever page you were on.
struct Recording: View {
  @ObservedObject private var recorder = Recorder.shared
  @State private var sure = false

  var body: some View {
    NavigationStack {
      Group {
        switch recorder.state {
        case .kept(let seconds): Kept(seconds: seconds, prayer: recorder.about.prayer)
        case .failed(let why): Failed(why: why)
        default: listening
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .containerBackground(for: .navigation) { Look.page }
    }
  }

  private var listening: some View {
    VStack(spacing: 4) {
      Dial(voice: recorder.recent, label: recorder.state == .paused ? "Go on" : "Stop and keep it", press: { recorder.state == .paused ? recorder.goOn() : recorder.stop() }) {
        if recorder.state == .paused {
          Image(systemName: "mic.fill").font(.system(size: 30, weight: .medium))
        } else {
          RoundedRectangle(cornerRadius: 5, style: .continuous).frame(width: 24, height: 24)
        }
      }
      Text(recorder.state == .paused ? "Paused" : clock(recorder.seconds))
        .font(Look.mono(19, .headline)).monospacedDigit().foregroundStyle(Look.linen)
        .accessibilityLabel(recorder.state == .paused ? "Paused" : "Recording, \(spoken(recorder.seconds))")
      if recorder.canTurn {
        Button(action: recorder.turnSubject) {
          HStack(spacing: 5) {
            Text(recorder.about.name.map { "On \($0)" } ?? "On nothing").lineLimit(1).minimumScaleFactor(0.8)
            Image(systemName: "chevron.up.chevron.down").font(.system(size: 9, weight: .semibold)).foregroundStyle(Look.gold)
          }
          .font(Look.text(13, .footnote)).foregroundStyle(Look.linen)
          .padding(.horizontal, 12).padding(.vertical, 6)
          .background(Look.card, in: Capsule())
          .contentShape(Rectangle())
        }
        .buttonStyle(Pressed())
        .accessibilityLabel(recorder.about.name.map { "A note on \($0)" } ?? "A note on nothing")
        .accessibilityHint("Changes between the verse, its chapter, and nothing")
      } else {
        Text(recorder.about.name ?? (recorder.about.prayer ? "A prayer" : "A note")).font(Look.text(13, .footnote)).foregroundStyle(Look.soft).lineLimit(1)
      }
    }
    // down to where the round corners start, so the fan is as large as it was before you pressed
    .padding(.bottom, 14)
    .ignoresSafeArea(edges: .bottom)
    .toolbar {
      ToolbarItem(placement: .cancellationAction) {
        Button {
          // nothing much to lose yet
          if recorder.seconds < 3 { recorder.drop() } else { sure = true }
        } label: { Image(systemName: "xmark") }
          .accessibilityLabel("Throw it away")
      }
    }
    .confirmationDialog("Throw this recording away?", isPresented: $sure, titleVisibility: .visible) {
      Button("Throw it away", role: .destructive) { recorder.drop() }
      Button("Keep recording", role: .cancel) {}
    }
  }
}

struct Kept: View {
  var seconds: Double
  var prayer: Bool

  var body: some View {
    VStack(spacing: 8) {
      ZStack {
        Circle().fill(Look.gold).frame(width: 54, height: 54)
        Image(systemName: "checkmark").font(.system(size: 24, weight: .bold)).foregroundStyle(Look.night)
      }
      .accessibilityHidden(true)
      Text(prayer ? "Prayer kept" : "Note kept").font(Look.heading(21, .title3)).foregroundStyle(Look.linen)
      Text("\(clock(seconds)). It turns into words on your iPhone.")
        .font(Look.text(14)).foregroundStyle(Look.soft)
        .accessibilityLabel("\(spoken(seconds)). It turns into words on your iPhone.")
    }
    .multilineTextAlignment(.center)
    .padding(.horizontal, 6)
    .toolbar {
      ToolbarItem(placement: .cancellationAction) {
        Button { Recorder.shared.close() } label: { Image(systemName: "xmark") }.accessibilityLabel("Close")
      }
    }
    .task {
      AccessibilityNotification.Announcement(prayer ? "Prayer kept" : "Note kept").post()
      try? await Task.sleep(for: .seconds(3))
      if !Task.isCancelled { Recorder.shared.close() }
    }
  }
}

struct Failed: View {
  var why: String
  var body: some View {
    ScrollView {
      Text(why).font(Look.text(15)).foregroundStyle(Look.linen).multilineTextAlignment(.center).padding(.horizontal, 6)
    }
    .toolbar {
      ToolbarItem(placement: .cancellationAction) {
        Button { Recorder.shared.close() } label: { Image(systemName: "xmark") }.accessibilityLabel("Close")
      }
    }
  }
}

/// "0:42", "12:05"
func clock(_ seconds: Double) -> String {
  let s = max(0, Int(seconds.rounded(.down)))
  return String(format: "%d:%02d", s / 60, s % 60)
}
/// "42 seconds", "1 minute 5 seconds"
func spoken(_ seconds: Double) -> String {
  let s = max(0, Int(seconds.rounded(.down)))
  let some = { (n: Int, one: String) in n > 0 ? ["\(n) \(one)\(n == 1 ? "" : "s")"] : [] }
  let all = some(s / 60, "minute") + some(s % 60, "second")
  return all.isEmpty ? "0 seconds" : all.joined(separator: " ")
}

/// Under what a page shows: a note about that.
struct SpeakAbout: View {
  var about: Subject
  var body: some View {
    Button { Recorder.shared.start(about) } label: {
      Label("Speak a note", systemImage: "mic.fill").font(Look.heading(17)).frame(maxWidth: .infinity)
    }
    .buttonStyle(Quiet())
    .accessibilityLabel("Record a note about \(about.name ?? "this")")
  }
}
