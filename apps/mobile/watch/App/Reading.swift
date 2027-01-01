import SwiftUI
import WatchKit

/// The day's part of your plan. A day you missed just waits, like on the iPhone.
struct ReadingPage: View {
  var study: Study

  var body: some View {
    NavigationStack {
      ScrollView {
        if let plan = study.plan {
          if let done = plan.finished(on: .now) {
            Done(plan: plan, done: done)
          } else if let next = plan.next {
            Next(study: study, plan: plan, portion: next)
          } else if plan.ended {
            Said(title: "You finished it", line: plan.name)
          } else {
            Behind()
          }
        } else {
          Said(title: "No reading plan yet", line: "Start one on your iPhone, and each day’s reading shows up here.")
        }
      }
      .containerBackground(for: .navigation) { Look.page }
    }
  }
}

private struct Said: View {
  var title: String
  var line: String
  var body: some View {
    VStack(spacing: 8) {
      Text(title).font(Look.heading(20, .title3)).foregroundStyle(Look.linen)
      Text(line).font(Look.text(15)).foregroundStyle(Look.soft)
    }
    .multilineTextAlignment(.center)
    .padding(.top, 20)
  }
}

private struct Next: View {
  var study: Study
  var plan: Study.Plan
  var portion: Study.Portion

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      VStack(alignment: .leading, spacing: 3) {
        Text(portion.label).font(Look.heading(26, .title2)).foregroundStyle(Look.linen)
        Text("Day \(portion.day) of \(plan.days)").font(Look.mono(13)).foregroundStyle(Look.gold)
        Text(plan.name).font(Look.text(14, .footnote)).foregroundStyle(Look.soft).lineLimit(2)
      }
      .accessibilityElement(children: .combine)
      if portion.chapters?.isEmpty == false {
        NavigationLink { Reader(plan: plan, portion: portion) } label: {
          Label("Read", systemImage: "book.fill").font(Look.heading(17)).frame(maxWidth: .infinity)
        }
        .buttonStyle(Gold())
        ListenButton(chapters: portion.chapters!, read: study.translation)
      } else {
        Text("Open Bible CLI on your iPhone to bring the words here.").font(Look.text(14, .footnote)).foregroundStyle(Look.soft)
      }
      MarkRead(plan: plan)
    }
    .padding(.horizontal, 2)
  }
}

private struct Done: View {
  var plan: Study.Plan
  var done: Study.Portion

  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      HStack(spacing: 8) {
        ZStack {
          Circle().fill(Look.gold).frame(width: 28, height: 28)
          Image(systemName: "checkmark").font(.system(size: 13, weight: .bold)).foregroundStyle(Look.night)
        }
        Text(done.label).font(Look.heading(24, .title2)).foregroundStyle(Look.linen)
      }
      .accessibilityElement(children: .ignore)
      .accessibilityLabel("\(done.label), read today")
      Text(plan.ended ? "That’s all of \(plan.name)." : plan.next.map { "Read today. \($0.label) is next." } ?? "Read today.")
        .font(Look.text(15)).foregroundStyle(Look.soft)
      Button { Here.shared.read(plan, to: plan.doneFrom) } label: { Text("Undo").font(Look.heading(17)).frame(maxWidth: .infinity) }
        .buttonStyle(Quiet())
        .accessibilityLabel("Undo. \(done.label) isn’t read yet")
    }
    .padding(.horizontal, 2)
    .padding(.top, 6)
  }
}

struct MarkRead: View {
  var plan: Study.Plan
  var after: () -> Void = {}
  var body: some View {
    Button {
      WKInterfaceDevice.current().play(.success)
      Here.shared.read(plan, to: plan.cursor + plan.pace)
      after()
    } label: {
      Label("Mark as read", systemImage: "checkmark").font(Look.heading(17)).frame(maxWidth: .infinity)
    }
    .buttonStyle(Quiet())
  }
}

private struct ListenButton: View {
  var chapters: [Study.Chapter]
  /// the Bible on the page, which may not be the one that's read aloud
  var read: String?
  @ObservedObject private var listener = Listener.shared

  var body: some View {
    let spots = chapters.map { Spot($0.at / 1000, $0.at % 1000) }
    let on = listener.playing && listener.chapter.map { spots.contains($0.spot) } == true
    let other = read.map { $0 != listener.voice.bible } == true
    Button {
      if on { listener.open = true } else { listener.play(spots[0], verse: chapters[0].verses.compactMap(\.numbers).first?.lowerBound ?? 1, only: spots) }
    } label: {
      Label(on ? "Playing" : other ? "Listen, \(listener.voice.bible)" : "Listen", systemImage: on ? "waveform" : "headphones")
        .font(Look.heading(17)).frame(maxWidth: .infinity)
    }
    .buttonStyle(Quiet())
  }
}

extension Study.Line {
  /// "5–6" is two of them, and a psalm's title is none.
  var numbers: ClosedRange<Int>? {
    let all = n.split(separator: "–").compactMap { Int($0) }
    return all.first.map { $0...max($0, all.last!) }
  }
}

/// The chapter itself, to go through with the crown. Press a verse to highlight
/// it or to say something about it.
struct Reader: View {
  var plan: Study.Plan
  var portion: Study.Portion
  @ObservedObject private var here = Here.shared
  @State private var picked: Picked?
  @Environment(\.dismiss) private var dismiss

  /// every verse of the day, for the page that opens when you press one
  private var lines: [VersePick.Line] {
    (portion.chapters ?? []).flatMap { chapter in
      chapter.verses.compactMap { verse in
        verse.numbers.map { VersePick.Line(start: chapter.at * 1000 + $0.lowerBound, end: chapter.at * 1000 + $0.upperBound, ref: "\(chapter.name):\(verse.n)", text: verse.text) }
      }
    }
  }

  var body: some View {
    ScrollView {
      LazyVStack(alignment: .leading, spacing: 8) {
        ForEach(portion.chapters ?? [], id: \.name) { chapter in
          Text(chapter.name).font(Look.heading(21, .title3)).foregroundStyle(Look.linen).padding(.top, 4).accessibilityAddTraits(.isHeader)
          ForEach(chapter.verses, id: \.n) { verse in
            if verse.n.isEmpty {
              Text(verse.text).font(Look.scripture(14)).foregroundStyle(Look.soft)
            } else {
              let id = chapter.at * 1000 + (verse.numbers?.lowerBound ?? 1)
              let kind = here.kind(of: id)
              let mark = Text(kind.map { "\($0.ray) " } ?? "").foregroundStyle(Color(hex: kind?.color ?? ""))
              Text("\(Text("\(verse.n) \(mark)").font(Look.mono(11)).foregroundStyle(Look.gold))\(Text(verse.text))")
                .font(Look.scripture(17)).foregroundStyle(Look.linen).lineSpacing(2)
                .padding(.horizontal, kind == nil ? 0 : 5).padding(.vertical, kind == nil ? 0 : 3)
                .background { if let kind { RoundedRectangle(cornerRadius: 7, style: .continuous).fill(Color(hex: kind.behind)) } }
                .contentShape(Rectangle())
                .onTapGesture { picked = Picked(at: id) }
                .accessibilityLabel("\(verse.n). \(verse.text)\(kind.map { ". Highlighted, \($0.label)" } ?? "")")
                .accessibilityAddTraits(.isButton)
            }
          }
        }
        VStack(spacing: 8) {
          MarkRead(plan: plan, after: { dismiss() })
          SpeakAbout(about: Subject(name: portion.label, plan: plan.id, planDay: portion.day))
        }
        .padding(.top, 10)
      }
      .padding(.horizontal, 4)
    }
    .containerBackground(for: .navigation) { Look.page }
    // its way out looks like every other one, not like something to press
    .sheet(item: $picked) { VersePick(lines: lines, at: $0.at, listening: false).tint(nil) }
  }
}

// ------------------------------------------------------------------- buttons

/// The one thing to do on a page.
struct Gold: ButtonStyle {
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.padding(.vertical, 11).padding(.horizontal, 12).foregroundStyle(Look.night)
      .background(Look.gold, in: Capsule()).opacity(configuration.isPressed ? 0.8 : 1).scaleEffect(configuration.isPressed ? 0.97 : 1)
  }
}
struct Quiet: ButtonStyle {
  /// how round its corners are, for one with more than a line in it
  var shape: CGFloat = 100
  func makeBody(configuration: Configuration) -> some View {
    configuration.label.padding(.vertical, 11).padding(.horizontal, 12).foregroundStyle(Look.linen)
      .background(Look.card, in: RoundedRectangle(cornerRadius: shape, style: .continuous)).opacity(configuration.isPressed ? 0.7 : 1).scaleEffect(configuration.isPressed ? 0.97 : 1)
  }
}
