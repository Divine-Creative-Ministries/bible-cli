import AppIntents
import SwiftUI

@main
struct BibleWatchApp: App {
  @WKApplicationDelegateAdaptor(Launch.self) private var launch

  var body: some Scene {
    WindowGroup { Pages() }
  }
}

/// One thing to a page: speak, listen, the day's verse, the day's reading, your
/// prayers. The crown goes from one to the next.
struct Pages: View {
  enum Page: Hashable { case speak, listen, verse, reading, prayers, hello }
  @ObservedObject private var here = Here.shared
  @ObservedObject private var recorder = Recorder.shared
  @ObservedObject private var listener = Listener.shared
  @ObservedObject private var ask = Ask.shared
  @ObservedObject private var keep = Keep.shared
  @Environment(\.scenePhase) private var phase
  @State private var page = Page.speak

  var body: some View {
    TabView(selection: $page) {
      SpeakPage(waiting: here.waiting).tag(Page.speak)
      ListenPage().tag(Page.listen)
      if here.study.ready {
        VersePage(study: here.study).tag(Page.verse)
        ReadingPage(study: here.study).tag(Page.reading)
        PrayersPage(prayers: here.study.prayers).tag(Page.prayers)
      } else {
        HelloPage().tag(Page.hello)
      }
    }
    .tabViewStyle(.verticalPage)
    .tint(Look.gold)
    // one page over the others at a time: a note you speak while you listen is in front, and the words are there again after it
    .fullScreenCover(isPresented: Binding(get: { recorder.open || listener.choosing || listener.open || keep.asking }, set: { if !$0 { close() } })) {
      if recorder.open { Recording() } else if listener.choosing { Choose() } else if listener.open { PlayerPage() } else { AskBible() }
    }
    // it opens in the same place as the button you pressed, so nothing needs to slide
    .transaction(value: recorder.open) { $0.disablesAnimations = true }
    .onOpenURL(perform: ask.open)
    // not on the way to something else
    .task(id: phase) {
      guard phase == .active else { return }
      try? await Task.sleep(for: .seconds(1))
      if !Task.isCancelled, !recorder.open, !listener.choosing, !listener.open, ask.want == nil { keep.ask() }
    }
    .onChange(of: ask.want, initial: true) { _, want in
      guard let want else { return }
      ask.want = nil
      switch want {
      case .note: recorder.start()
      case .prayer: recorder.start(Subject(prayer: true))
      case .listen: if !listener.playing { listener.goOn() } else { listener.open = true }
      case .verse: page = here.study.ready ? .verse : .hello
      case .reading: page = here.study.ready ? .reading : .hello
      }
    }
  }

  private func close() {
    if recorder.open { recorder.close() } else if listener.choosing { listener.choosing = false } else if listener.open { listener.open = false } else { keep.asking = false }
  }
}

/// Before the app on the iPhone has been opened once. Speaking a note works already.
struct HelloPage: View {
  var body: some View {
    VStack(spacing: 10) {
      ZStack {
        Fan().fill(Look.gold)
        FanCursor().fill(Look.linen)
      }
      .frame(width: 92, height: 46)
      .accessibilityHidden(true)
      Text("Open Bible CLI on your iPhone").font(Look.heading(18)).foregroundStyle(Look.linen)
      Text("Then your verse, reading and prayers show up here.").font(Look.text(14)).foregroundStyle(Look.soft)
    }
    .multilineTextAlignment(.center)
    .padding(.horizontal, 6)
    .containerBackground(for: .tabView) { Look.page }
  }
}
