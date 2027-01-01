import SwiftUI
import WatchKit

/// The books one under the other, the way the iPhone lists them.
struct BookList: View {
  /// the one the wheel stands at
  var at: Spot
  var done: () -> Void
  @ObservedObject private var listener = Listener.shared

  var body: some View {
    let books = Library.shared.books
    let here = at.book
    ScrollViewReader { scroll in
      List {
        NavigationLink { KeptPage() } label: { KeptLabel(voice: listener.voice) }
        ForEach([(name: "Old Testament", books: 1...39), (name: "New Testament", books: 40...66)], id: \.name) { part in
          Section {
            ForEach(part.books, id: \.self) { book in
              NavigationLink { BookPage(book: book, done: done) } label: {
                HStack(spacing: 6) {
                  Text(books[book - 1].name).font(Look.heading(17)).foregroundStyle(Look.linen).lineLimit(1).minimumScaleFactor(0.7)
                  Spacer(minLength: 2)
                  if book == here { Rectangle().fill(Look.gold).frame(width: 5, height: 16) }
                  Text(String(books[book - 1].chapters)).font(Look.mono(13)).foregroundStyle(Look.soft)
                }
              }
              .accessibilityLabel("\(books[book - 1].name), \(books[book - 1].chapters) chapter\(books[book - 1].chapters == 1 ? "" : "s")\(book == here ? ", where you are" : "")")
              .id(book)
            }
          } header: { Text(part.name).font(Look.text(14, .footnote)).foregroundStyle(Look.soft) }
        }
      }
      .onAppear { if here > 2 { scroll.scrollTo(here, anchor: .center) } }
    }
  }
}

/// A book's chapters.
struct BookPage: View {
  var book: Int
  var done: () -> Void
  @ObservedObject private var listener = Listener.shared

  var body: some View {
    let info = Library.shared.books[book - 1]
    let here = listener.chapter?.spot ?? listener.place.map { Spot(verse: $0.verse) }
    ScrollView {
      VStack(alignment: .leading, spacing: 10) {
        Text(info.name).font(Look.heading(24, .title2)).foregroundStyle(Look.linen).lineLimit(2).minimumScaleFactor(0.7).accessibilityAddTraits(.isHeader)
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 5), count: 4), spacing: 5) {
          ForEach(1...info.chapters, id: \.self) { chapter in
            let on = here == Spot(book, chapter)
            Button {
              listener.play(Spot(book, chapter))
              done()
            } label: {
              Text(String(chapter)).font(Look.heading(17)).lineLimit(1).minimumScaleFactor(0.7).foregroundStyle(on ? Look.night : Look.linen)
                .frame(maxWidth: .infinity, minHeight: 40)
                .background(on ? Look.gold : Look.card, in: RoundedRectangle(cornerRadius: 11, style: .continuous))
            }
            .buttonStyle(Pressed())
            .accessibilityLabel("Listen to \(info.one) \(chapter)\(on ? ", where you are" : "")")
          }
        }
      }
      .padding(.horizontal, 4)
    }
    .containerBackground(for: .navigation) { Look.page }
  }
}

/// The way to it from the list of books: having all of it, or how far that is.
private struct KeptLabel: View {
  var voice: Voice
  @ObservedObject private var keep = Keep.shared

  var body: some View {
    let bible = keep.bible(voice)
    let coming = keep.coming(voice)
    HStack(spacing: 8) {
      Image(systemName: bible.whole ? "checkmark.circle.fill" : "arrow.down.circle").foregroundStyle(Look.gold)
      VStack(alignment: .leading, spacing: 1) {
        Text(bible.whole ? "All on this watch" : coming ? "The Bible is coming" : "Download the Bible").font(Look.heading(16)).foregroundStyle(Look.linen).lineLimit(1).minimumScaleFactor(0.7)
        Text(bible.whole ? "With its audio" : coming ? "\(bible.done.formatted()) of \(bible.of.formatted()) chapters" : "All of it, with its audio").font(Look.text(12, .footnote)).foregroundStyle(Look.soft).lineLimit(1).minimumScaleFactor(0.7)
      }
    }
    .accessibilityElement(children: .combine)
  }
}

/// The whole Bible on the watch, asked once and at the top of what's kept: getting
/// it, how far it is, and that it's here.
struct KeepBible: View {
  var voice: Voice
  @ObservedObject private var keep = Keep.shared

  var body: some View {
    let bible = keep.bible(voice)
    let coming = keep.coming(voice)
    VStack(spacing: 5) {
      if coming {
        BibleComing(voice: voice)
      } else {
        KeptFan(voice: voice).frame(width: 76, height: 38)
        Text(bible.whole ? "The whole Bible" : "Download the Bible").font(Look.heading(20, .title3)).foregroundStyle(Look.linen).lineLimit(1).minimumScaleFactor(0.7).padding(.top, 2).accessibilityAddTraits(.isHeader)
        Text(bible.whole ? "It’s all on this watch, with its audio." : bible.done > 0 ? "\(bible.done.formatted()) of \(bible.of.formatted()) chapters are here." : "All of it, with its audio. Then you need no phone and no internet.")
          .font(Look.text(14, .footnote)).foregroundStyle(Look.soft).fixedSize(horizontal: false, vertical: true)
      }
      if let why = keep.trouble { Text(why).font(Look.text(13, .footnote)).foregroundStyle(Look.gold).fixedSize(horizontal: false, vertical: true) }
      if !bible.whole, !coming {
        Button { keep.keepBible(voice) } label: {
          VStack(spacing: 0) {
            Text(bible.done > 0 ? "Download the rest" : "Download").font(Look.heading(17)).lineLimit(1).minimumScaleFactor(0.7)
            Text("\(size(keep.left(voice))), over Wi-Fi").font(Look.text(12, .footnote)).opacity(0.8)
          }
          .frame(maxWidth: .infinity)
        }
        .buttonStyle(Gold())
        .padding(.top, 3)
      }
    }
    .multilineTextAlignment(.center)
    .frame(maxWidth: .infinity)
  }
}

/// The first time the app is open. It's asked once, and after that it's under "On this watch".
struct AskBible: View {
  @ObservedObject private var keep = Keep.shared
  @ObservedObject private var listener = Listener.shared

  var body: some View {
    let on = keep.coming(listener.voice) || keep.bible(listener.voice).whole
    NavigationStack {
      ScrollView {
        VStack(spacing: 8) {
          // up between the way out and the time, so the button is in view on a small watch
          KeepBible(voice: listener.voice).padding(.top, -16)
          if on {
            Button { keep.asking = false } label: { Text("Close").font(Look.heading(17)).frame(maxWidth: .infinity) }.buttonStyle(Quiet())
            if keep.coming(listener.voice) { ByItself().padding(.horizontal, 6) }
          } else {
            Button { keep.asking = false } label: { Text("Not now").font(Look.heading(17)).frame(maxWidth: .infinity) }.buttonStyle(Quiet())
            NavigationLink { Voices() } label: {
              HStack(spacing: 5) {
                Text("Read by \(listener.voice.name)").lineLimit(1).minimumScaleFactor(0.7)
                Image(systemName: "chevron.right").font(.system(size: 10, weight: .semibold)).foregroundStyle(Look.gold)
              }
              .font(Look.text(14, .footnote)).foregroundStyle(Look.soft).frame(maxWidth: .infinity, minHeight: 40).contentShape(Rectangle())
            }
            .buttonStyle(Pressed())
          }
        }
        .padding(.horizontal, 4)
      }
      .toolbar {
        ToolbarItem(placement: .cancellationAction) {
          Button { keep.asking = false } label: { Image(systemName: "xmark") }.accessibilityLabel(on ? "Close" : "Not now")
        }
      }
      .containerBackground(for: .navigation) { Look.page }
    }
  }
}

/// Nobody has to sit and watch it.
private struct ByItself: View {
  var body: some View {
    Text("It goes on by itself after you close it, quickest on the charger.").font(Look.text(12, .footnote)).foregroundStyle(Look.soft).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
  }
}

/// Who reads it, and whose words.
private struct Voices: View {
  @ObservedObject private var listener = Listener.shared
  @Environment(\.dismiss) private var dismiss

  var body: some View {
    List(Voice.all) { voice in
      Button {
        listener.set(voice: voice)
        dismiss()
      } label: {
        HStack {
          VStack(alignment: .leading, spacing: 1) {
            Text(voice.name).font(Look.heading(17)).foregroundStyle(Look.linen)
            Text([voice.bibleName, voice.note].compactMap { $0 }.joined(separator: ". ")).font(Look.text(12, .footnote)).foregroundStyle(Look.soft)
          }
          Spacer(minLength: 0)
          if voice == listener.voice { Image(systemName: "checkmark").foregroundStyle(Look.gold) }
        }
      }
      .accessibilityAddTraits(voice == listener.voice ? .isSelected : [])
    }
    .navigationTitle("Voice")
    .containerBackground(for: .navigation) { Look.page }
  }
}

/// The whole Bible with its audio: getting it, and taking it off again. It's all of it or none.
struct KeptPage: View {
  @ObservedObject private var keep = Keep.shared
  @ObservedObject private var listener = Listener.shared
  /// the voice someone wants to take off
  @State private var sure: Voice?

  var body: some View {
    let voice = listener.voice
    let coming = keep.coming(voice)
    List {
      KeepBible(voice: voice).listRowBackground(Color.clear).listRowInsets(EdgeInsets(top: 0, leading: 0, bottom: 6, trailing: 0))
      if coming || keep.bible(voice).done > 0 {
        Section {
          Button { sure = voice } label: { Text(coming ? "Stop getting it" : "Take it off").font(Look.heading(17)).foregroundStyle(Look.linen) }
        } footer: { if coming { ByItself() } }
      }
      ForEach(Voice.all.filter { $0 != voice && (keep.bible($0).done > 0 || keep.coming($0)) }) { other in
        Section {
          Button { sure = other } label: {
            VStack(alignment: .leading, spacing: 1) {
              Text("Take off \(other.name)").font(Look.heading(17)).foregroundStyle(Look.linen)
              Text("\(other.bible), \(size(keep.much(other).here))").font(Look.text(12, .footnote)).foregroundStyle(Look.soft)
            }
          }
        }
      }
    }
    .navigationTitle("On this watch")
    .confirmationDialog(sure.map { keep.coming($0) ? "Stop getting the Bible?" : "Take the audio off this watch?" } ?? "", isPresented: Binding(get: { sure != nil }, set: { if !$0 { sure = nil } }), titleVisibility: .visible) {
      if let sure {
        if keep.coming(sure) {
          Button("Stop") { keep.stop(sure) }
          Button("Stop, and take it off", role: .destructive) { keep.dropBible(sure) }
        } else {
          Button("Take it off", role: .destructive) { keep.dropBible(sure) }
        }
      }
      Button("Keep it", role: .cancel) {}
    }
    .containerBackground(for: .navigation) { Look.page }
  }
}
