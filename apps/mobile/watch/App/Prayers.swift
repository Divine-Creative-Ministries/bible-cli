import SwiftUI
import WatchKit

/// What you're praying for, the newest first. It only says what you marked:
/// nothing here counts days in a row or asks why you haven't.
struct PrayersPage: View {
  var prayers: [Study.Prayer]

  var body: some View {
    NavigationStack {
      ScrollView {
        VStack(alignment: .leading, spacing: 8) {
          if prayers.isEmpty {
            VStack(spacing: 8) {
              Text("What are you praying for?").font(Look.heading(20, .title3)).foregroundStyle(Look.linen)
              Text("Speak a prayer, and mark the days you pray it.").font(Look.text(15)).foregroundStyle(Look.soft)
            }
            .multilineTextAlignment(.center).frame(maxWidth: .infinity).padding(.top, 10)
          } else {
            Text("Prayers").font(Look.heading(24, .title2)).foregroundStyle(Look.linen).padding(.leading, 4).accessibilityAddTraits(.isHeader)
          }
          ForEach(prayers) { Row(prayer: $0) }
          Button { Recorder.shared.start(Subject(prayer: true)) } label: {
            Label("Speak a prayer", systemImage: "mic.fill").font(Look.heading(17)).frame(maxWidth: .infinity)
          }
          .buttonStyle(Gold())
          .padding(.top, 4)
        }
      }
      .containerBackground(for: .navigation) { Look.page }
    }
  }
}

private struct Row: View {
  var prayer: Study.Prayer

  var body: some View {
    let done = prayer.prayed(on: .now)
    HStack(spacing: 4) {
      NavigationLink { PrayerPage(id: prayer.id) } label: {
        VStack(alignment: .leading, spacing: 2) {
          Text(prayer.title).font(Look.text(16)).foregroundStyle(Look.linen).lineLimit(2)
          if let said = prayer.said(now: .now) { Text(said).font(Look.text(12, .footnote)).foregroundStyle(Look.soft).lineLimit(2) }
        }
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      Button { mark(prayer, !done) } label: {
        ZStack {
          Circle().strokeBorder(Look.linen.opacity(done ? 0 : 0.5), lineWidth: 1.5).background(Circle().fill(done ? Look.gold : .clear)).frame(width: 28, height: 28)
          if done { Image(systemName: "checkmark").font(.system(size: 13, weight: .bold)).foregroundStyle(Look.night) }
        }
        .frame(width: 44, height: 44)
        .contentShape(Rectangle())
      }
      .buttonStyle(.plain)
      .accessibilityLabel(done ? "Prayed today for “\(prayer.title)”. Takes the mark off" : "I prayed for “\(prayer.title)”")
    }
    .padding(.leading, 12).padding(.vertical, 5)
    .background(Look.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
    .privacySensitive()
  }
}

@MainActor private func mark(_ prayer: Study.Prayer, _ on: Bool) {
  WKInterfaceDevice.current().play(on ? .success : .click)
  Here.shared.pray(prayer, on)
}

private struct PrayerPage: View {
  var id: String
  @ObservedObject private var here = Here.shared

  var body: some View {
    ScrollView {
      // it's gone when it was answered or deleted on the iPhone meanwhile
      if let prayer = here.study.prayers.first(where: { $0.id == id }) {
        let done = prayer.prayed(on: .now)
        VStack(alignment: .leading, spacing: 12) {
          Text(prayer.words).font(Look.text(17)).foregroundStyle(Look.linen).frame(maxWidth: .infinity, alignment: .leading)
          if let said = prayer.said(now: .now), !(done && prayer.times == 1) { Text(said).font(Look.text(13, .footnote)).foregroundStyle(Look.soft) }
          if done {
            Button { mark(prayer, false) } label: { Label("Prayed today", systemImage: "checkmark").font(Look.heading(17)).frame(maxWidth: .infinity) }
              .buttonStyle(Gold())
              .accessibilityHint("Takes the mark off")
          } else {
            Button { mark(prayer, true) } label: { Text("I prayed").font(Look.heading(17)).frame(maxWidth: .infinity) }.buttonStyle(Quiet())
          }
        }
        .padding(.horizontal, 4)
        .privacySensitive()
      } else {
        Text("This prayer isn’t on your list anymore.").font(Look.text(15)).foregroundStyle(Look.soft).multilineTextAlignment(.center).padding(.top, 20)
      }
    }
    .containerBackground(for: .navigation) { Look.page }
  }
}
