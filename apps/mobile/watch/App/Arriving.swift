import SwiftUI

/// What's coming to the watch this moment. By itself, because it changes several
/// times a second and only the pages that show it are drawn again.
@MainActor
final class Arriving: ObservableObject {
  static let shared = Arriving()
  /// a chapter on its way
  struct Piece: Equatable, Identifiable {
    var voice: String
    var spot: Spot
    /// how much of it is here, from 0 to 1, and in MB
    var share: Double
    var mb: Double
    var id: String { Keep.name(voice, spot) }
  }
  /// the ones that began first come first
  @Published private(set) var pieces: [Piece] = []
  /// something came in the last moment
  @Published private(set) var moving = false
  /// there's no Wi-Fi to fetch them over
  @Published private(set) var waiting = false
  /// MB a second, once that's known
  @Published private(set) var pace: Double?

  /// how much had come by when, for the last while
  private var marks: [(at: Date, all: Int64)] = []
  private var looked = Date.distantPast
  /// when something last came
  private var came = (at: Date.distantPast, all: Int64(0))

  /// For as long as a page shows it.
  func watch() async {
    while !Task.isCancelled {
      look()
      try? await Task.sleep(for: .milliseconds(200))
    }
  }

  private func look() {
    let (now, tally) = (Date.now, Keep.shared.tally)
    // several can be watching at once
    guard now.timeIntervalSince(looked) >= 0.15 else { return }
    looked = now
    let new = tally.ones.sorted { $0.value.turn < $1.value.turn }.compactMap { name, one -> Piece? in
      let parts = name.split(separator: "-")
      guard parts.count == 3, let book = Int(parts[1]), let chapter = Int(parts[2]) else { return nil }
      return Piece(voice: String(parts[0]), spot: Spot(book, chapter), share: one.of > 0 ? min(1, Double(one.got) / Double(one.of)) : 0, mb: Double(one.got) / 1_000_000)
    }
    if new != pieces { pieces = new }
    if waiting != tally.waiting { waiting = tally.waiting }

    if tally.all != came.all { came = (now, tally.all) }
    // how long it takes goes by what comes, and not by a while when nothing did
    if now.timeIntervalSince(came.at) > 3 { marks = [] }
    if marks.last.map({ now.timeIntervalSince($0.at) >= 0.9 }) ?? true { marks.append((now, tally.all)) }
    marks.removeAll { now.timeIntervalSince($0.at) > 15 }
    let lately = marks.last { now.timeIntervalSince($0.at) >= 1.5 } ?? marks.first
    let going = lately.map { tally.all > $0.all } ?? false
    if moving != going { moving = going }
    // a few seconds are too few to go by
    guard let first = marks.first, now.timeIntervalSince(first.at) >= 5 else { return pace = nil }
    pace = tally.all > first.all ? Double(tally.all - first.all) / 1_000_000 / now.timeIntervalSince(first.at) : nil
  }

  /// "About 35 min left", in steps that don't jump about.
  static func left(_ mb: Double, at pace: Double) -> String {
    let minutes = mb / max(0.001, pace) / 60
    if minutes < 1.5 { return "About a minute left" }
    if minutes < 10 { return "About \(Int(minutes.rounded())) min left" }
    if minutes < 58 { return "About \(Int((minutes / 5).rounded()) * 5) min left" }
    if minutes < 600 {
      let quarters = Int((minutes / 30).rounded())
      return "About \(quarters / 2)\(quarters % 2 == 1 ? "½" : "") h left"
    }
    return "About \(Int((minutes / 60).rounded())) h left"
  }
}

/// How far something is. A light goes along it for as long as more is coming.
struct Bar: View {
  var share: Double
  var moving = false
  var tall: CGFloat = 6
  @Environment(\.accessibilityReduceMotion) private var still
  @Environment(\.isLuminanceReduced) private var dimmed

  var body: some View {
    GeometryReader { box in
      let wide = box.size.width
      Capsule().fill(Look.linen.opacity(0.16))
        .overlay(alignment: .leading) {
          // the first of it can be seen too
          Capsule().fill(Look.gold).frame(width: share > 0 ? max(tall, wide * min(1, share)) : 0)
            .animation(still || dimmed ? nil : .easeOut(duration: 0.3), value: share)
        }
        .overlay(alignment: .leading) {
          if moving, !still, !dimmed {
            TimelineView(.animation(minimumInterval: 1 / 30)) { time in
              let at = time.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1.7) / 1.7
              LinearGradient(colors: [Look.linen.opacity(0), Look.linen.opacity(0.75), Look.linen.opacity(0)], startPoint: .leading, endPoint: .trailing)
                .frame(width: wide * 0.34).offset(x: wide * (1.34 * at - 0.34))
            }
          }
        }
        .clipShape(Capsule())
    }
    .frame(height: tall)
    .accessibilityHidden(true)
  }
}

/// The whole Bible coming down, as it happens: the fan's pages fill with light, and
/// under it what's coming now, how far it is, and how long it may take.
struct BibleComing: View {
  var voice: Voice
  @ObservedObject private var keep = Keep.shared
  @ObservedObject private var arriving = Arriving.shared

  var body: some View {
    let bible = keep.bible(voice)
    let much = keep.much(voice)
    let pieces = arriving.pieces.filter { $0.voice == voice.id }
    // never more than there is, since how large it all is goes by its length
    let here = min(much.all, much.here + pieces.reduce(0) { $0 + $1.mb })
    let share = much.all > 0 ? here / much.all : 0
    let chapters = "\(bible.done.formatted()) of \(bible.of.formatted()) chapters"
    let left = arriving.moving ? arriving.pace.map { Arriving.left(much.all - here, at: $0) } : nil
    VStack(spacing: 4) {
      KeptFan(voice: voice, pieces: pieces, moving: arriving.moving).frame(width: 92, height: 46)
      Text(title(pieces.first)).font(Look.heading(19, .title3)).foregroundStyle(Look.linen).lineLimit(1).minimumScaleFactor(0.6).padding(.top, 1).accessibilityAddTraits(.isHeader)
      Bar(share: share, moving: arriving.moving).padding(.horizontal, 6).padding(.vertical, 2)
      HStack(spacing: 6) {
        Text("\(fine(here)) of \(size(much.all))")
        Spacer(minLength: 0)
        Text(share, format: .percent.precision(.fractionLength(share < 0.1 ? 1 : 0)))
      }
      .font(Look.mono(12)).foregroundStyle(Look.linen).lineLimit(1).minimumScaleFactor(0.8).padding(.horizontal, 6)
      // the second line keeps its place while the time isn't known, so the button under it stays where it is
      Text("\(chapters)\n\(left ?? " ")").font(Look.text(13, .footnote)).foregroundStyle(Look.soft).fixedSize(horizontal: false, vertical: true)
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel("\(title(pieces.first)). \(chapters), \(Int(share * 100)) percent. \(left ?? "")")
    .task { await arriving.watch() }
  }

  private func title(_ now: Arriving.Piece?) -> String {
    if arriving.waiting { return "Waiting for Wi-Fi" }
    // what went wrong is said under it
    if keep.trouble != nil, !arriving.moving { return "Waiting to go on" }
    return now.map { "Getting \(Library.shared.name($0.spot))" } ?? "It’s on its way"
  }
  /// "148 MB", and "1.24 GB", so it can be seen to grow
  private func fine(_ mb: Double) -> String { mb < 1000 ? "\(Int(mb)) MB" : String(format: "%.2f GB", mb / 1000) }
}

/// How much of the Bible is on the watch: the fan, with a page for each book that
/// grows as its chapters come. Light runs in along the ones that are coming now.
struct KeptFan: View {
  var voice: Voice
  var pieces: [Arriving.Piece] = []
  var moving = false
  @ObservedObject private var keep = Keep.shared
  @Environment(\.accessibilityReduceMotion) private var still
  @Environment(\.isLuminanceReduced) private var dimmed

  var body: some View {
    let coming = Dictionary(pieces.map { ($0.spot.book, $0.share) }, uniquingKeysWith: +)
    let reach = (1...Fan.count).map { book in
      keep.books[Keep.key(voice, book)].map { min(1, (CGFloat($0.done) + CGFloat(coming[book] ?? 0)) / CGFloat(max(1, $0.of))) } ?? 0
    }
    ZStack {
      Fan().fill(Look.gold.opacity(0.22))
      Fan(reach: reach).fill(Look.gold).animation(still || dimmed ? nil : .easeOut(duration: 0.4), value: reach)
      if !coming.isEmpty {
        // the pages that are coming stand out by themselves, and with motion the light runs in along them
        Fan(reach: (1...Fan.count).map { coming[$0] == nil ? 0 : 1 }).stroke(Look.gold.opacity(0.9), lineWidth: 0.8)
        if moving, !still, !dimmed { Rays(books: coming.keys.sorted()) }
      }
      FanCursor().fill(Look.linen)
    }
    .accessibilityHidden(true)
  }
}

/// Light on its way in, from the edge of the fan to its middle, along the pages it's for.
private struct Rays: View {
  var books: [Int]
  var body: some View {
    TimelineView(.animation(minimumInterval: 1 / 30)) { time in
      Canvas { ink, box in
        let r = min(box.width / 2, box.height)
        let from = r * 40 / 150
        let clock = time.date.timeIntervalSinceReferenceDate
        for book in books {
          let angle = Fan.angles[book - 1].at
          let way = CGPoint(x: cos(angle), y: -sin(angle))
          for part in 0..<3 {
            let k = (clock / 1.1 + Double(part) / 3).truncatingRemainder(dividingBy: 1)
            let head = r - (r - from) * k
            let tail = min(r, head + r * 0.16)
            var line = Path()
            line.move(to: CGPoint(x: box.width / 2 + way.x * head, y: box.height + way.y * head))
            line.addLine(to: CGPoint(x: box.width / 2 + way.x * tail, y: box.height + way.y * tail))
            // it comes up at the edge and goes out in the middle
            ink.stroke(line, with: .color(Look.linen.opacity(sin(.pi * k))), style: StrokeStyle(lineWidth: 2.4, lineCap: .round))
          }
        }
      }
    }
  }
}
