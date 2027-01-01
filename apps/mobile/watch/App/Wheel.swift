import SwiftUI
import WatchKit

/// The fan as a wheel with any number of pages: 66 books, the chapters of one, or
/// the verses of a chapter. The chosen page stands out from the rest, and its
/// neighbors reach for it, like pages under a thumb (fan.ts on the iPhone).
struct WheelPages: Shape {
  enum Part { case rest, chosen }
  var part: Part
  var count: Int
  var chosen: Int
  var hole: CGFloat
  /// from 0, every page folded away in the middle, to 1
  var open: CGFloat = 1

  var animatableData: CGFloat {
    get { open }
    set { open = newValue }
  }

  /// how far a page stands out past the rim, for the ones next to the chosen one. Of 150, like the rest of the fan.
  static let pad: CGFloat = 10
  private static let lift: [CGFloat] = [10, 6.5, 4, 2]

  /// Where every page stands. The books keep the space between the Testaments.
  static func pages(_ count: Int) -> [(at: Double, wide: Double)] {
    if count == Fan.count { return Fan.angles }
    let share = 0.6
    let step = Double.pi / (Double(count - 1) + share)
    // a few chapters are still pages, and not slices of a pie
    let wide = min(step * share, 0.13)
    let edge = wide / 2
    guard count > 1 else { return [(Double.pi / 2, wide)] }
    let between = (Double.pi - 2 * edge) / Double(count - 1)
    return (0..<count).map { (Double.pi - edge - between * Double($0), wide) }
  }

  /// The page nearest to a point, from 1. The middle of the view's bottom edge is where they all meet.
  static func page(at point: CGPoint, in size: CGSize, count: Int) -> Int {
    let (x, y) = (Double(point.x - size.width / 2), Double(size.height - point.y))
    let angle = y > 0 ? atan2(y, x) : x < 0 ? Double.pi : 0
    let all = pages(count)
    return (all.indices.min { abs(all[$0].at - angle) < abs(all[$1].at - angle) } ?? 0) + 1
  }

  func path(in rect: CGRect) -> Path {
    let whole = min(rect.width / 2, rect.height)
    let r = whole * 150 / (150 + WheelPages.pad)
    let middle = CGPoint(x: rect.midX, y: rect.maxY)
    var path = Path()
    for (i, page) in WheelPages.pages(count).enumerated() where (i + 1 == chosen) == (part == .chosen) {
      let away = abs(i + 1 - chosen)
      let out = r * (150 + (away < 4 ? WheelPages.lift[away] : 0)) / 150
      let from = part == .chosen ? r * (hole - 0.03) : r * hole
      let wide = page.wide + (part == .chosen ? max(0.35 * page.wide, 0.022) : 0)
      // the ones near the middle settle first, and the outer ones sweep the furthest
      let far = abs(page.at - .pi / 2) / (.pi / 2)
      let k = min(1, max(0, Double(open) * 1.25 - (1 - far) * 0.25))
      let at = .pi / 2 + (page.at - .pi / 2) * (1 - pow(1 - k, 3))
      let point = { (q: CGFloat, side: Double) in
        let a = at + side * wide / 2
        return CGPoint(x: middle.x + CGFloat(cos(a)) * q, y: middle.y - CGFloat(sin(a)) * q)
      }
      path.move(to: point(from, -1))
      path.addLine(to: point(out, -1))
      path.addLine(to: point(out, 1))
      path.addLine(to: point(from, 1))
      path.closeSubpath()
    }
    return path
  }
}

/// Where to listen. One wheel for the book, the chapter and the verse: press the
/// one you want to change, turn the crown or slide along the fan, and press play.
/// The list is there for anyone who'd rather look a book up.
struct Choose: View {
  @State private var list = false
  /// where the wheel stands, for the list to open at, and to come back to
  @State private var at: Spot

  init() {
    let listener = Listener.shared
    _at = State(initialValue: listener.chapter?.spot ?? listener.place.map { Spot(verse: $0.verse) } ?? Spot(43, 1))
  }

  var body: some View {
    NavigationStack {
      Group {
        if list { BookList(at: at, done: close) } else { WheelPage(at: $at, done: close) }
      }
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button(action: close) { Image(systemName: "xmark") }.accessibilityLabel("Close")
        }
        ToolbarItem(placement: .topBarTrailing) {
          Button { list.toggle() } label: {
            if list { FanGlyph() } else { Image(systemName: "list.bullet") }
          }
          .accessibilityLabel(list ? "Show the wheel" : "Show books as a list")
        }
      }
      .containerBackground(for: .navigation) { Look.page }
    }
  }

  private func close() { Listener.shared.choosing = false }
}

/// The mark, small enough for a button.
struct FanGlyph: View {
  var body: some View {
    ZStack {
      WheelPages(part: .rest, count: 9, chosen: 5, hole: 0.3).fill(Look.gold)
      WheelPages(part: .chosen, count: 9, chosen: 5, hole: 0.3).fill(Look.linen)
    }
    .frame(width: 24, height: 12)
  }
}

struct WheelPage: View {
  enum Part { case book, chapter, verse }
  @Binding var at: Spot
  var done: () -> Void

  @State private var part = Part.book
  @State private var book: Int
  @State private var chapter: Int
  @State private var verse = 1
  /// how many verses each chapter of the book has
  @State private var lengths: [Int]
  /// what the crown turns
  @State private var spin: Double
  @State private var open: CGFloat = 1
  @FocusState private var focused: Bool
  @Environment(\.accessibilityReduceMotion) private var still

  init(at: Binding<Spot>, done: @escaping () -> Void) {
    self.done = done
    _at = at
    let spot = at.wrappedValue
    _book = State(initialValue: spot.book)
    _chapter = State(initialValue: spot.chapter)
    _lengths = State(initialValue: Library.shared.words.lengths(spot.book))
    _spin = State(initialValue: Double(spot.book))
  }

  private var info: Words.Book { Library.shared.books[book - 1] }
  private var count: Int {
    switch part {
    case .book: 66
    case .chapter: info.chapters
    case .verse: lengths[chapter - 1]
    }
  }
  private var chosen: Int {
    switch part {
    case .book: book
    case .chapter: chapter
    case .verse: verse
    }
  }

  var body: some View {
    GeometryReader { box in
      let button = box.size.width * 0.25
      // as wide as the watch when there's room for all of it
      let high = min(box.size.width / 2, box.size.height - 66 - button / 2)
      let wide = high * 2
      let hole = (button / 2 + 5) / (high * 150 / (150 + WheelPages.pad))
      VStack(spacing: 0) {
        Spacer(minLength: 0)
        Text(info.name)
          .font(Look.heading(30, .title2)).lineLimit(1).minimumScaleFactor(0.55)
          .foregroundStyle(part == .book ? Look.gold : Look.linen)
          .frame(maxWidth: .infinity, minHeight: 30)
          .contentShape(Rectangle())
          .onTapGesture { turn(to: .book) }
          .accessibilityAddTraits(part == .book ? [.isButton, .isSelected] : .isButton)
          .accessibilityLabel("Book, \(info.name)")
        HStack(spacing: 6) {
          if info.chapters > 1 { Field(name: info.name == "Psalms" ? "Psalm" : "Chapter", number: chapter, on: part == .chapter) { turn(to: .chapter) } }
          Field(name: "Verse", number: verse, on: part == .verse) { turn(to: .verse) }
        }
        .padding(.horizontal, 2)
        Spacer(minLength: 4)
        ZStack(alignment: .bottom) {
          ZStack {
            WheelPages(part: .rest, count: count, chosen: chosen, hole: hole, open: open).fill(Look.gold)
            WheelPages(part: .chosen, count: count, chosen: chosen, hole: hole, open: open).fill(Look.linen)
          }
          .frame(width: wide, height: high)
          .contentShape(Rectangle())
          .gesture(DragGesture(minimumDistance: 0).onChanged { pick(WheelPages.page(at: $0.location, in: CGSize(width: wide, height: high), count: count), click: true) })
          .focusable()
          .focused($focused)
          .digitalCrownRotation($spin, from: 1, through: Double(max(2, count)), by: 1, sensitivity: count > 80 ? .high : .medium, isContinuous: false, isHapticFeedbackEnabled: true)
          .focusEffectDisabled()
          .accessibilityElement()
          .accessibilityLabel(part == .book ? "Book" : part == .chapter ? "Chapter" : "Verse")
          .accessibilityValue(part == .book ? "\(info.name), \(book) of 66" : "\(chosen) of \(count)")
          .accessibilityAdjustableAction { pick(chosen + ($0 == .increment ? 1 : -1), click: true) }
          .padding(.bottom, button / 2)
          Button {
            Listener.shared.play(Spot(book, chapter), verse: verse)
            done()
          } label: {
            ZStack {
              Circle().fill(Look.gold)
              Image(systemName: "play.fill").font(.system(size: button * 0.42)).foregroundStyle(Look.night).offset(x: button * 0.03)
            }
            .frame(width: button, height: button)
            .contentShape(Circle())
          }
          .buttonStyle(Pressed())
          .doubleTap()
          .accessibilityLabel("Listen to \(info.one) \(chapter)\(verse > 1 ? ", from verse \(verse)" : "")")
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
    }
    // up to the buttons in the corners, and down to where the round ones start
    .padding(.top, -8)
    .padding(.bottom, 8)
    .ignoresSafeArea(edges: [.bottom, .horizontal])
    .onAppear { focused = true }
    .onChange(of: Spot(book, chapter)) { _, to in at = to }
    .onChange(of: spin) { _, to in pick(Int(to.rounded()), click: false) }
  }

  private func pick(_ wanted: Int, click: Bool) {
    let to = min(count, max(1, wanted))
    guard to != chosen else { return }
    switch part {
    case .book:
      // the watch clicks for the crown by itself, and this is the one between the Testaments
      if (to > 39) != (book > 39) { WKInterfaceDevice.current().play(.directionUp) } else if click { WKInterfaceDevice.current().play(.click) }
      (book, chapter, verse) = (to, 1, 1)
      lengths = Library.shared.words.lengths(to)
    case .chapter:
      if click { WKInterfaceDevice.current().play(.click) }
      (chapter, verse) = (to, 1)
    case .verse:
      if click { WKInterfaceDevice.current().play(.click) }
      verse = to
    }
    if click { spin = Double(to) }
  }

  /// The pages fold away and come out again as the ones of the other part.
  private func turn(to: Part) {
    guard to != part else { return }
    WKInterfaceDevice.current().play(.click)
    part = to
    spin = Double(chosen)
    focused = true
    guard !still else { return }
    open = 0
    withAnimation(.linear(duration: 0.42)) { open = 1 }
  }

  private struct Field: View {
    var name: String
    var number: Int
    var on: Bool
    var press: () -> Void
    var body: some View {
      Button(action: press) {
        HStack(spacing: 5) {
          Text(name).font(Look.text(13, .footnote)).foregroundStyle(on ? Look.night : Look.soft)
          Text(String(number)).font(Look.mono(15, .footnote)).foregroundStyle(on ? Look.night : Look.linen)
        }
        .lineLimit(1).minimumScaleFactor(0.7)
        .padding(.horizontal, 8)
        .frame(maxWidth: .infinity, minHeight: 30)
        .background(on ? Look.gold : Look.card, in: Capsule())
        .contentShape(Rectangle())
      }
      .buttonStyle(Pressed())
      .accessibilityLabel("\(name) \(number)")
      .accessibilityAddTraits(on ? .isSelected : [])
    }
  }
}
