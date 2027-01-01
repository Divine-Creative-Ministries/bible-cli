import AppIntents
import SwiftUI
import WidgetKit

@main
struct BibleWatchWidgets: WidgetBundle {
  var body: some Widget {
    SpeakWidget()
    ListenWidget()
    ReadingWidget()
    VerseWidget()
    if #available(watchOS 26, *) { SpeakControl() }
  }
}

/// The days ahead that are drawn at once. The watch redraws at midnight by itself.
private let daysAhead = 7

struct Moment: TimelineEntry {
  var date: Date
  var study: Study
  /// where you stopped listening
  var place: Place?
}

/// Every complication shows the study as it stands on the wrist, a day at a time.
struct Days: TimelineProvider {
  func placeholder(in context: Context) -> Moment { Moment(date: .now, study: .sample) }
  func getSnapshot(in context: Context, completion: @escaping (Moment) -> Void) {
    let now = Shelf().now
    // where you choose one, it shows what it could look like
    completion(Moment(date: .now, study: context.isPreview && !now.ready ? .sample : now))
  }
  func getTimeline(in context: Context, completion: @escaping (Timeline<Moment>) -> Void) {
    let now = Shelf().now
    let today = Calendar.current.startOfDay(for: .now)
    let mornings = (1...daysAhead).compactMap { Calendar.current.date(byAdding: .day, value: $0, to: today) }
    let place = Shelf().place
    completion(Timeline(entries: ([.now] + mornings).map { Moment(date: $0, study: now, place: place) }, policy: .atEnd))
  }
}

extension Study {
  /// Only for the page where you choose a complication.
  static let sample = Study(
    ready: true,
    verses: [Verse(day: Day.of(.now), ref: "Psalm 119:105", text: "Your word is a lamp to my feet and a light to my path.", start: 19_119_105, end: 19_119_105)],
    plan: Plan(id: "", name: "John in 21 days", days: 21, portions: [Portion(day: 1, label: "John 1", chapters: nil)], from: 0, cursor: 0, pace: 1, length: 21, doneAt: 0, doneFrom: 0),
    prayers: []
  )
}

// ------------------------------------------------------------- record a note

struct SpeakWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "Speak", provider: Days()) { _ in SpeakFace() }
      .configurationDisplayName("Record a note")
      .description("One tap, and it’s listening.")
      .supportedFamilies([.accessoryCircular, .accessoryCorner, .accessoryInline])
  }
}

private struct SpeakFace: View {
  @Environment(\.widgetFamily) private var family
  var body: some View {
    Group {
      switch family {
      case .accessoryInline: Label("Record a note", systemImage: "mic.fill")
      case .accessoryCorner:
        Image(systemName: "mic.fill").font(.system(size: 22, weight: .medium)).foregroundStyle(Look.gold).widgetAccentable()
          .widgetLabel("Record a note")
      default:
        ZStack {
          AccessoryWidgetBackground()
          GeometryReader { box in
            let r = box.size.width / 2
            ZStack {
              Fan(hole: 0.7).fill(Look.gold).frame(width: r * 1.8, height: r * 0.9).position(x: r, y: r * 0.55 + r * 0.3)
              Image(systemName: "mic.fill").font(.system(size: r * 0.72, weight: .medium)).foregroundStyle(Look.gold).position(x: r, y: r * 1.16)
            }
          }
          .widgetAccentable()
        }
      }
    }
    .accessibilityLabel("Record a note in Bible CLI")
    .containerBackground(.clear, for: .widget)
    .widgetURL(Ask.link(.note))
  }
}

@available(watchOS 26, *)
struct SpeakControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "SpeakControl") {
      ControlWidgetButton(action: SpeakNote()) { Label("Record a note", systemImage: "mic.fill") }
    }
    .displayName("Record a note")
    .description("Starts a recording in Bible CLI.")
  }
}

// --------------------------------------------------------------- listen on

struct ListenWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "Listen", provider: Days()) { ListenFace(place: $0.place) }
      .configurationDisplayName("Keep listening")
      .description("The Bible read aloud, from where you stopped.")
      .supportedFamilies([.accessoryCircular, .accessoryCorner, .accessoryInline, .accessoryRectangular])
  }
}

private struct ListenFace: View {
  var place: Place?
  @Environment(\.widgetFamily) private var family

  var body: some View {
    let name = place?.name ?? "Listen"
    Group {
      switch family {
      case .accessoryInline: Label(name, systemImage: "headphones")
      case .accessoryCorner:
        Image(systemName: "headphones").font(.system(size: 22, weight: .medium)).foregroundStyle(Look.gold).widgetAccentable()
          .widgetLabel(name)
      case .accessoryRectangular:
        HStack(spacing: 8) {
          VStack(alignment: .leading, spacing: 1) {
            Text(place == nil ? "The Bible, aloud" : "Keep listening").font(Look.text(13, .footnote)).foregroundStyle(Look.gold).widgetAccentable()
            Text(name).font(Look.heading(20, .title3)).lineLimit(2).minimumScaleFactor(0.7)
          }
          Spacer(minLength: 0)
          Image(systemName: "play.fill").font(.system(size: 20)).foregroundStyle(Look.gold).widgetAccentable()
        }
      default:
        ZStack {
          AccessoryWidgetBackground()
          Image(systemName: "headphones").font(.system(size: 22, weight: .medium)).foregroundStyle(Look.gold).widgetAccentable()
        }
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(place.map { "Keep listening to \($0.name)" } ?? "Listen to the Bible")
    .containerBackground(.clear, for: .widget)
    .widgetURL(Ask.link(.listen))
  }
}

// ----------------------------------------------------------- today's reading

struct ReadingWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "Reading", provider: Days()) { ReadingFace(at: $0) }
      .configurationDisplayName("Today’s reading")
      .description("What’s next in your plan, whenever you’re ready.")
      .supportedFamilies([.accessoryRectangular, .accessoryCircular, .accessoryCorner, .accessoryInline])
  }
}

private struct ReadingFace: View {
  var at: Moment
  @Environment(\.widgetFamily) private var family

  var body: some View {
    let plan = at.study.plan
    let done = plan?.finished(on: at.date)
    let shown = done ?? plan?.next
    let label = shown?.label ?? (plan?.ended == true ? "All read" : "Bible CLI")
    let share = plan.map { min(1, Double($0.cursor) / Double(max(1, $0.length))) } ?? 0
    Group {
      switch family {
      case .accessoryInline: Label(label, systemImage: done == nil ? "book.fill" : "checkmark")
      case .accessoryCorner:
        Image(systemName: done == nil ? "book.fill" : "checkmark").font(.system(size: 20, weight: .medium)).foregroundStyle(Look.gold).widgetAccentable()
          .widgetLabel(label)
      case .accessoryCircular:
        Gauge(value: share) { Image(systemName: done == nil ? "book.fill" : "checkmark") } currentValueLabel: {
          Image(systemName: done == nil ? "book.fill" : "checkmark").foregroundStyle(Look.gold)
        }
        .gaugeStyle(.accessoryCircularCapacity).tint(Look.gold).widgetAccentable()
      default:
        VStack(alignment: .leading, spacing: 1) {
          Group {
            if done == nil { Text("Today’s reading") } else { Text("\(Image(systemName: "checkmark")) Done today") }
          }
          .font(Look.text(13, .footnote)).foregroundStyle(Look.gold).widgetAccentable()
          Text(shown == nil && plan == nil ? "Pick a plan on your iPhone" : label).font(Look.heading(20, .title3)).lineLimit(2).minimumScaleFactor(0.7)
          if let plan, let shown {
            Text(done == nil ? "Day \(shown.day) of \(plan.days)" : plan.next.map { "Next: \($0.label)" } ?? plan.name)
              .font(Look.text(13, .footnote)).foregroundStyle(.secondary).lineLimit(1)
          }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(shown == nil ? "Today’s reading. \(label)" : done == nil ? "Today’s reading, \(label)" : "\(label), done today")
    .containerBackground(.clear, for: .widget)
    .widgetURL(Ask.link(.reading))
  }
}

// ------------------------------------------------------------ light for today

struct VerseWidget: Widget {
  var body: some WidgetConfiguration {
    StaticConfiguration(kind: "Verse", provider: Days()) { VerseFace(at: $0) }
      .configurationDisplayName("Light for today")
      .description("A verse a day.")
      .supportedFamilies([.accessoryRectangular, .accessoryInline])
  }
}

private struct VerseFace: View {
  var at: Moment
  @Environment(\.widgetFamily) private var family

  var body: some View {
    let verse = at.study.verse(on: at.date)
    Group {
      if family == .accessoryInline {
        Label(verse?.ref ?? "Light for today", systemImage: "sun.max.fill")
      } else if let verse {
        // a verse that can't be shown whole isn't shown in part
        let whole = verse.text.count <= 95
        VStack(alignment: .leading, spacing: 1) {
          Text(whole ? verse.text : "Light for today").font(Look.text(whole ? 14 : 13, .footnote)).lineLimit(4).minimumScaleFactor(0.75)
          Text(verse.ref).font(Look.heading(whole ? 13 : 20, whole ? .footnote : .title3)).foregroundStyle(Look.gold).lineLimit(1).minimumScaleFactor(0.6).widgetAccentable()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      } else {
        Text("Open Bible CLI on your iPhone for today’s light.").font(Look.text(13, .footnote))
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(verse.map { "Light for today. \($0.text) \($0.ref)" } ?? "Light for today")
    .containerBackground(.clear, for: .widget)
    .widgetURL(Ask.link(.verse))
  }
}
