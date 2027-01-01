import SwiftUI
import WatchKit

/// Light for today, the same verse as on the iPhone and its home screen. A short
/// one stands in the valley, like it does there. A longer one has the page to itself.
struct VersePage: View {
  var study: Study

  var body: some View {
    let verse = study.verse(on: .now)
    let short = (verse?.text.count ?? 100) <= 62
    NavigationStack {
      GeometryReader { box in
        ScrollView {
          if let verse {
            VStack(alignment: .leading, spacing: 8) {
              VStack(alignment: .leading, spacing: 8) {
                Text(verse.text).font(short ? Look.heading(21, .title3) : Look.scripture(18)).foregroundStyle(Look.linen).lineSpacing(short ? 0 : 2)
                Text(verse.ref.uppercased()).font(Look.mono(13)).foregroundStyle(Look.gold)
              }
              .frame(maxWidth: .infinity, alignment: .leading)
              .accessibilityElement(children: .ignore)
              .accessibilityLabel("Light for today. \(verse.text) \(verse.ref)")
              SpeakAbout(about: Subject(name: verse.ref, start: verse.start, end: verse.end)).padding(.top, 6)
            }
            .padding(.horizontal, 4)
            .padding(.top, short ? 62 : 0)
            .background(alignment: .top) {
              // it goes up with the words, so they never run over its light
              if short { Valley(size: WKInterfaceDevice.current().screenBounds.size).offset(y: -box.safeAreaInsets.top) }
            }
          } else {
            Behind()
          }
        }
      }
      .containerBackground(for: .navigation) { if short { Look.night } else { Look.page } }
    }
  }
}

/// The picture lies over a plain page and is cut to it, so its fan is in the middle on every size of watch.
private struct Valley: View {
  var size: CGSize
  var body: some View {
    Look.night
      .overlay { Image("night").resizable().scaledToFill() }
      .overlay { LinearGradient(colors: [.clear, Look.night], startPoint: .center, endPoint: .bottom) }
      .frame(width: size.width, height: size.height)
      .clipped()
      .accessibilityHidden(true)
  }
}

/// The watch has been away from the iPhone longer than what came along lasts.
struct Behind: View {
  var body: some View {
    Text("Open Bible CLI on your iPhone to bring more here.").font(Look.text(15)).foregroundStyle(Look.soft).multilineTextAlignment(.center).padding(.top, 24)
  }
}
