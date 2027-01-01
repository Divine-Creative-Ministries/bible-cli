import SwiftUI
import WatchKit

/// Listening, from the pages: what you'd hear, a button to hear it, and a way to
/// somewhere else.
struct ListenPage: View {
  @ObservedObject private var listener = Listener.shared

  var body: some View {
    let id = listener.place?.verse ?? 43_001_001
    let on = listener.playing
    // a chapter from its start is just the chapter
    let name = id % 1000 > 1 ? Library.shared.name(verse: id) : Library.shared.name(Spot(verse: id))
    VStack(spacing: 8) {
      Dial(book: id / 1_000_000, label: on ? "Playing. Show the words" : listener.place == nil ? "Listen" : "Keep listening", press: { on ? listener.open = true : listener.goOn() }) {
        Image(systemName: on ? "waveform" : "play.fill").font(.system(size: 30, weight: .medium)).offset(x: on ? 0 : 2)
          .symbolEffect(.variableColor.iterative, isActive: listener.state == .on)
      }
      Button { listener.choosing = true } label: {
        HStack(spacing: 5) {
          Text(name).lineLimit(1).minimumScaleFactor(0.8)
          Image(systemName: "chevron.up.chevron.down").font(.system(size: 10, weight: .semibold)).foregroundStyle(Look.gold)
        }
        .font(Look.heading(18)).foregroundStyle(Look.linen)
        .padding(.horizontal, 16).padding(.vertical, 7)
        .background(Look.card, in: Capsule())
        .contentShape(Rectangle())
      }
      .buttonStyle(Pressed())
      .accessibilityLabel("\(name). Choose what to listen to")
    }
    .padding(.bottom, 2)
    .containerBackground(for: .tabView) { Look.page }
  }
}

/// The words, lighting up as they're said. A highlight, a note and a pause are
/// one press away, and anything you do seldom is behind the dots.
struct PlayerPage: View {
  @ObservedObject private var listener = Listener.shared
  @ObservedObject private var library = Library.shared
  @ObservedObject private var here = Here.shared
  @State private var picked: Picked?
  @State private var more = false
  @State private var books = false
  @Environment(\.isLuminanceReduced) private var dimmed
  @Environment(\.scenePhase) private var phase

  var body: some View {
    NavigationStack {
      ZStack(alignment: .bottom) {
        if let chapter = listener.chapter {
          if case .failed(let why) = listener.state {
            Trouble(why: why) { books = true }
          } else if chapter.verses.isEmpty {
            NoWords(name: chapter.name).padding(.bottom, 40).frame(maxHeight: .infinity).background { VolumeCrown(mine: listener.playing && clear) }
          } else {
            Lines(chapter: chapter, playing: listener.playing, clear: clear, dimmed: dimmed) { picked = Picked(at: $0) }.id("\(chapter.spot.at) \(listener.voice.id)")
          }
          buttons
        }
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .ignoresSafeArea(edges: .bottom)
      .overlay { VolumeBar() }
      .containerBackground(for: .navigation) { Look.page }
      .navigationDestination(isPresented: $books) { KeptPage() }
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button { listener.open = false } label: { Image(systemName: "chevron.down") }.accessibilityLabel(listener.playing ? "Close. It goes on playing" : "Close")
        }
        ToolbarItem(placement: .topBarTrailing) {
          Button { more = true } label: { Image(systemName: "ellipsis") }.accessibilityLabel("Speed, sleep timer, voice and more")
        }
      }
    }
    .sheet(item: $picked) { one in
      if let chapter = listener.chapter { VersePick(lines: chapter.verses.filter { $0.number > 0 }.map { VersePick.Line($0) }, at: one.at, listening: true) }
    }
    .sheet(isPresented: $more) { Options() }
    .onChange(of: eyes, initial: true) { _, eyes in listener.follow(eyes) }
    .onDisappear { listener.follow(.away) }
  }

  /// nothing is open over the words
  private var clear: Bool { picked == nil && !more && !books }
  /// Under another page nobody sees the words, so they don't keep up with the voice there. They were once
  /// found laying themselves out over and over under one, all night, in the simulator.
  private var eyes: Listener.Eyes { !clear ? .away : phase == .active && !dimmed ? .here : dimmed && phase != .background ? .resting : .away }

  /// Highlight, pause, speak: in the round corners, where a thumb finds them without looking.
  /// They stay where they are on a dimmed screen, with none of their light.
  private var buttons: some View {
    let lost = if case .failed = listener.state { true } else { false }
    return HStack(alignment: .bottom) {
      Corner(sign: "highlighter", say: "Highlight this verse") { picked = listener.subject()?.start.map { Picked(at: $0) } }
        .opacity(here.kinds.isEmpty || lost ? 0 : 1).disabled(here.kinds.isEmpty || lost)
      Spacer(minLength: 0)
      Button(action: listener.toggle) {
        ZStack {
          if dimmed { Circle().strokeBorder(Look.gold.opacity(0.6), lineWidth: 1.5) } else { Circle().fill(Look.gold) }
          if listener.state == .waiting, !dimmed { ProgressView().tint(Look.night).frame(width: 24, height: 24) } else {
            Image(systemName: lost ? "arrow.clockwise" : listener.playing ? "pause.fill" : "play.fill").font(.system(size: 21, weight: .medium)).foregroundStyle(dimmed ? Look.gold.opacity(0.8) : Look.night).offset(x: listener.playing || lost ? 0 : 1.5)
          }
        }
        .frame(width: 50, height: 50)
        .contentShape(Circle())
      }
      .buttonStyle(Pressed())
      .doubleTap()
      .accessibilityLabel(lost ? "Try again" : listener.playing ? "Pause" : "Play")
      Spacer(minLength: 0)
      Corner(sign: "mic.fill", say: "Speak a note about this verse") { Recorder.shared.start() }
        .opacity(lost ? 0 : 1).disabled(lost)
    }
    .padding(.horizontal, 13)
    .padding(.bottom, 10)
    .background(alignment: .bottom) {
      // the words go out under them
      LinearGradient(stops: [.init(color: .clear, location: 0), .init(color: .black.opacity(0.9), location: 0.55), .init(color: .black, location: 1)], startPoint: .top, endPoint: .bottom)
        .frame(height: 92).allowsHitTesting(false)
    }
  }

  private struct Corner: View {
    var sign: String
    var say: String
    var press: () -> Void
    var body: some View {
      Button(action: press) {
        Image(systemName: sign).font(.system(size: 17, weight: .medium)).foregroundStyle(Look.linen)
          .frame(width: 40, height: 40).background(Look.card, in: Circle())
          // larger under a finger than it looks
          .padding(.top, 8).padding(.horizontal, 4).contentShape(Rectangle()).padding(.horizontal, -4)
      }
      .buttonStyle(Pressed())
      .accessibilityLabel(say)
    }
  }
}

/// A verse someone pressed.
struct Picked: Identifiable {
  var at: Int
  var id: Int { at }
}

private struct Trouble: View {
  var why: String
  var books: () -> Void
  var body: some View {
    ScrollView {
      VStack(spacing: 8) {
        Text(why).font(Look.text(16)).foregroundStyle(Look.linen).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
        Button(action: books) { Text("On this watch").font(Look.heading(16)).frame(maxWidth: .infinity) }.buttonStyle(Quiet())
      }
      .padding(.horizontal, 4)
      .padding(.bottom, 70)
    }
  }
}

/// The voice reads a Bible whose words aren't on the watch yet.
private struct NoWords: View {
  var name: String
  @ObservedObject private var library = Library.shared
  var body: some View {
    VStack(spacing: 8) {
      Text(name).font(Look.heading(22, .title3)).foregroundStyle(Look.linen)
      if library.getting != nil {
        ProgressView().frame(height: 24)
        Text("Getting the words").font(Look.text(14, .footnote)).foregroundStyle(Look.soft)
      } else {
        Text("The words aren’t here yet.").font(Look.text(14, .footnote)).foregroundStyle(Look.soft)
        Button { Listener.shared.fetchWords() } label: { Text("Get them").font(Look.heading(16)) }.buttonStyle(Quiet())
      }
    }
    .multilineTextAlignment(.center)
  }
}

// ------------------------------------------------------------------ the words

/// A chapter in the lines it's spoken in. The one being read stays in view,
/// unless you've gone somewhere else yourself: then it leaves you there a while.
/// While it's being read the crown is the volume, so only a finger moves the page.
/// Paused, the crown does too. The watch dims its screen while you're still reading along, so the words stay
/// up then too, a line at a time and with nothing moving.
private struct Lines: View {
  var chapter: Chapter
  var playing: Bool
  /// nothing is open over them
  var clear: Bool
  var dimmed: Bool
  var pick: (Int) -> Void
  @ObservedObject private var follow = Follow.shared
  @ObservedObject private var listener = Listener.shared
  @ObservedObject private var here = Here.shared
  @Environment(\.accessibilityReduceMotion) private var still
  @State private var away: Date?

  var body: some View {
    ScrollViewReader { scroll in
      ScrollView {
        LazyVStack(alignment: .leading, spacing: 0) {
          Text(chapter.name).font(Look.heading(24, .title2)).foregroundStyle(Look.linen).padding(.bottom, 8).id(-1).accessibilityAddTraits(.isHeader)
          ForEach(chapter.phrases) { phrase in
            Line(
              phrase: phrase,
              // before the first word, and with no times to go by, it's just a page to read
              said: chapter.starts.isEmpty ? nil : phrase.id < follow.phrase ? phrase.ends.count : phrase.id == follow.phrase ? follow.said : 0,
              now: phrase.id == follow.phrase, kind: here.kind(of: phrase.verse), still: still, dimmed: dimmed,
              whole: phrase.first ? chapter.verses.first { $0.id == phrase.verse }?.text ?? "" : "", pick: pick
            )
            .equatable()
          }
        }
        .padding(.horizontal, 6)
        // the last line can stand where the others do
        .padding(.bottom, 90)
        .background(alignment: .top) { VolumeCrown(mine: playing && clear, touched: away) }
      }
      .left { away = $0 ? .distantFuture : .now }
      // a page that can't be scrolled can't take the crown either
      .scrollDisabled(playing)
      .byFinger(playing) { away = $0 ? .distantFuture : .now }
      .onAppear { scroll.scrollTo(follow.phrase, anchor: Lines.eye) }
      // it goes on from the line being read, wherever you looked in the meantime
      .onChange(of: playing) { _, playing in
        guard playing else { return }
        away = nil
        withAnimation(still || dimmed ? nil : .easeInOut(duration: 0.4)) { scroll.scrollTo(follow.phrase, anchor: Lines.eye) }
      }
      .onChange(of: follow.phrase) { _, to in
        if let away, Date.now.timeIntervalSince(away) < 4.5 { return }
        away = nil
        withAnimation(still || dimmed ? nil : .easeInOut(duration: 0.4)) { scroll.scrollTo(to, anchor: Lines.eye) }
      }
    }
  }

  /// a little above the middle, where the buttons don't cover what's next
  private static let eye = UnitPoint(x: 0.5, y: 0.36)
}

private struct Line: View, Equatable {
  var phrase: Phrase
  /// how many of its words have been said, or nothing when that isn't known
  var said: Int?
  var now: Bool
  var kind: Study.Kind?
  var still: Bool
  var dimmed: Bool
  /// the verse, for someone who has the screen read to them
  var whole: String
  var pick: (Int) -> Void
  @Environment(\.colorSchemeContrast) private var contrast

  static func == (a: Line, b: Line) -> Bool { a.phrase == b.phrase && a.said == b.said && a.now == b.now && a.kind == b.kind && a.still == b.still && a.dimmed == b.dimmed }

  var body: some View {
    let number = phrase.verse % 1000
    VStack(alignment: .leading, spacing: 1) {
      if phrase.first, number > 0 {
        HStack(spacing: 5) {
          Text("\(phrase.verse / 1000 % 1000):\(String(number))").foregroundStyle(Look.gold)
          if let kind { Text(kind.ray).foregroundStyle(Color(hex: kind.color)) }
        }
        .font(Look.mono(12))
        .padding(.top, 9)
      }
      words
        .font(Look.scripture(number > 0 ? 19 : 15)).lineSpacing(1)
        .padding(.vertical, 2)
        .padding(.horizontal, kind == nil ? 0 : 5)
        .background { if let kind { RoundedRectangle(cornerRadius: 6, style: .continuous).fill(Color(hex: kind.behind)) } }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .contentShape(Rectangle())
    .onTapGesture { if number > 0 { pick(phrase.verse) } }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(number > 0 ? "\(number). \(whole)\(kind.map { ". Highlighted, \($0.label)" } ?? "")" : whole)
    .accessibilityAddTraits(number > 0 ? .isButton : [])
    .accessibilityAction { if number > 0 { pick(phrase.verse) } }
    // a verse is one thing to go to, not each of its lines
    .accessibilityHidden(!phrase.first)
  }

  /// what hasn't been said yet can still be read
  private var ahead: Double { contrast == .increased ? 0.75 : 0.5 }

  @ViewBuilder private var words: some View {
    if let said {
      if #available(watchOS 11, *) {
        lit.textRenderer(Lit(said: Double(said), ahead: ahead, rise: still ? 0 : 2.5)).animation(still || dimmed ? nil : .easeOut(duration: 0.22), value: said)
          .foregroundStyle(Look.linen).opacity(now || said == 0 ? 1 : 0.72)
      } else {
        Text(colored(said)).opacity(now || said == 0 ? 1 : 0.72)
      }
    } else {
      Text(phrase.text).foregroundStyle(Look.linen)
    }
  }

  /// The line with every word told apart, so that each can light up by itself.
  @available(watchOS 11, *)
  private var lit: Text {
    var from = phrase.text.startIndex
    return phrase.ends.enumerated().reduce(Text("")) { all, word in
      let to = phrase.text.index(phrase.text.startIndex, offsetBy: word.element)
      defer { from = to }
      return Text("\(all)\(Text(phrase.text[from..<to]).customAttribute(Word(index: word.offset)))")
    }
  }
  private func colored(_ said: Int) -> AttributedString {
    let end = said > 0 ? phrase.text.index(phrase.text.startIndex, offsetBy: phrase.ends[said - 1]) : phrase.text.startIndex
    var (before, after) = (AttributedString(phrase.text[..<end]), AttributedString(phrase.text[end...]))
    before.foregroundColor = Look.linen
    after.foregroundColor = Look.linen.opacity(ahead)
    return before + after
  }
}

@available(watchOS 11, *)
private struct Word: TextAttribute { var index: Int }

/// Each word comes up into the light as it's said.
@available(watchOS 11, *)
private struct Lit: TextRenderer {
  var said: Double
  var ahead: Double
  var rise: Double
  var animatableData: Double {
    get { said }
    set { said = newValue }
  }

  func draw(layout: Text.Layout, in context: inout GraphicsContext) {
    for line in layout {
      for run in line {
        let k = min(1, max(0, said - Double(run[Word.self]?.index ?? 0)))
        var ink = context
        ink.opacity = ahead + (1 - ahead) * k
        ink.translateBy(x: 0, y: rise * (1 - k))
        ink.draw(run)
      }
    }
  }
}

private extension View {
  /// Tells when someone starts moving the page themselves, and when they let go of it.
  @ViewBuilder func left(_ then: @escaping (Bool) -> Void) -> some View {
    if #available(watchOS 11, *) {
      onScrollPhaseChange { was, now in
        if now == .interacting || now == .tracking { then(true) } else if was == .interacting || was == .tracking || was == .decelerating { then(false) }
      }
    } else {
      simultaneousGesture(DragGesture(minimumDistance: 4).onChanged { _ in then(true) }.onEnded { _ in then(false) })
    }
  }
}

private extension View {
  /// Lets a finger move a page that's otherwise held still. Before watchOS 11 there's no way to, and you pause first.
  @ViewBuilder func byFinger(_ on: Bool, _ then: @escaping (Bool) -> Void) -> some View {
    if #available(watchOS 11, *) { modifier(ByFinger(on: on, then: then)) } else { self }
  }
}

@available(watchOS 11, *)
private struct ByFinger: ViewModifier {
  var on: Bool
  /// a finger has the page, or let go of it
  var then: (Bool) -> Void
  /// where the page is, and how far it goes. Not something to draw again for
  private final class Page {
    var at: CGFloat = 0
    var end: CGFloat = 0
    var from: CGFloat?
  }
  @State private var page = Page()
  @State private var place = ScrollPosition()

  func body(content: Content) -> some View {
    content
      .scrollPosition($place)
      // what it's asked to scroll to counts from under the clock, and where it is from the top of the screen
      .onScrollGeometryChange(for: [CGFloat].self) { [$0.contentOffset.y + $0.contentInsets.top, $0.contentSize.height + $0.contentInsets.top + $0.contentInsets.bottom - $0.containerSize.height] } action: { _, now in
        (page.at, page.end) = (now[0], max(0, now[1]))
      }
      .simultaneousGesture(
        DragGesture(minimumDistance: 6)
          .onChanged { drag in
            if page.from == nil {
              page.from = page.at + drag.translation.height
              then(true)
            }
            go(drag.translation.height)
          }
          .onEnded { drag in
            withAnimation(.easeOut(duration: 0.5)) { go(drag.predictedEndTranslation.height) }
            page.from = nil
            then(false)
          },
        isEnabled: on
      )
  }

  private func go(_ by: CGFloat) { if let from = page.from { place.scrollTo(y: max(0, min(page.end, from - by))) } }
}

// ------------------------------------------------------------- behind the dots

private struct Options: View {
  @ObservedObject private var listener = Listener.shared
  @ObservedObject private var keep = Keep.shared
  @Environment(\.dismiss) private var dismiss

  private enum Nap: Hashable { case off, chapter, minutes(Int), running }
  private var nap: Nap {
    switch listener.sleep {
    case nil: .off
    case .chapter: .chapter
    case .at: .running
    }
  }

  /// what plays with no connection
  private var kept: String {
    let bible = keep.bible(listener.voice)
    if bible.whole { return "On this watch, with its audio" }
    if keep.coming(listener.voice) { return "\(bible.done.formatted()) of \(bible.of.formatted()) chapters" }
    return "Download it, with its audio"
  }

  var body: some View {
    NavigationStack {
      List {
        NavigationLink { NowPlayingView() } label: { Text("Volume") }
        Picker(selection: Binding(get: { listener.speed }, set: { listener.set(speed: $0) })) {
          ForEach(Listener.speeds, id: \.self) { Text(Options.times($0)).tag($0) }
        } label: { Text("Speed") }
        Picker(selection: Binding(get: { nap }, set: sleep)) {
          if case .at(let when) = listener.sleep { Text("Until \(when.formatted(date: .omitted, time: .shortened))").tag(Nap.running) }
          Text("Off").tag(Nap.off)
          Text("End of the chapter").tag(Nap.chapter)
          ForEach([10, 15, 30, 45, 60], id: \.self) { Text("\($0) minutes").tag(Nap.minutes($0)) }
        } label: { Text("Sleep timer") }
        Picker(selection: Binding(get: { listener.voice.id }, set: { listener.set(voice: .called($0)) })) {
          ForEach(Voice.all) { voice in
            VStack(alignment: .leading, spacing: 1) {
              Text(voice.name)
              Text([voice.bibleName, voice.note].compactMap { $0 }.joined(separator: ". ")).font(Look.text(12, .footnote)).foregroundStyle(Look.soft)
            }
            .tag(voice.id)
          }
        } label: { Text("Voice") }
        Button {
          dismiss()
          listener.choosing = true
        } label: { Text("Choose a place") }
        NavigationLink { KeptPage() } label: {
          VStack(alignment: .leading, spacing: 1) {
            Text("The whole Bible")
            Text(kept).font(Look.text(12, .footnote)).foregroundStyle(Look.soft)
          }
        }
      }
      .pickerStyle(.navigationLink)
      .font(Look.heading(16)).foregroundStyle(Look.linen)
      .containerBackground(for: .navigation) { Look.page }
    }
  }

  private func sleep(_ to: Nap) {
    switch to {
    case .off: listener.setSleep(nil)
    case .chapter: listener.setSleep(.chapter)
    case .minutes(let n): listener.setSleep(.at(.now + Double(n) * 60))
    case .running: break
    }
  }
  /// "1.25×", "1×"
  private static func times(_ speed: Float) -> String { "\(speed.formatted(.number.precision(.fractionLength(0...2))))×" }
}
