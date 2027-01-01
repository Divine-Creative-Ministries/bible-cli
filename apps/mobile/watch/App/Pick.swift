import SwiftUI
import WatchKit

/// A verse you pressed, or the one that's being read: highlight it, say something
/// about it, or hear it. The arrows go to the one before and the one after, for
/// when the reading was quicker than your finger.
struct VersePick: View {
  struct Line: Equatable {
    var start: Int
    var end: Int
    var ref: String
    var text: String
    @MainActor init(_ verse: Words.Verse) { (start, end, ref, text) = (verse.id, verse.id, Library.shared.name(verse: verse.id), verse.text) }
    init(start: Int, end: Int, ref: String, text: String) { (self.start, self.end, self.ref, self.text) = (start, end, ref, text) }
  }
  var lines: [Line]
  /// it's open in the player, so it can go on from here
  var listening: Bool
  @State private var i: Int
  @ObservedObject private var here = Here.shared
  @Environment(\.dismiss) private var dismiss

  init(lines: [Line], at: Int, listening: Bool) {
    (self.lines, self.listening) = (lines, listening)
    _i = State(initialValue: lines.lastIndex { $0.start <= at } ?? 0)
  }

  var body: some View {
    let line = lines[i]
    let has = here.kind(of: line.start)
    NavigationStack {
      ScrollView {
        VStack(spacing: 8) {
          HStack(spacing: 0) {
            Turn(to: "chevron.left", say: "The verse before", on: i > 0) { i -= 1 }
            Text(line.ref).font(Look.heading(19, .title3)).foregroundStyle(Look.linen).lineLimit(1).minimumScaleFactor(0.6).frame(maxWidth: .infinity).accessibilityAddTraits(.isHeader)
            Turn(to: "chevron.right", say: "The next verse", on: i + 1 < lines.count) { i += 1 }
          }
          if !here.kinds.isEmpty {
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 4), count: 3), spacing: 6) {
              ForEach(here.kinds) { kind in
                Swatch(kind: kind, on: has?.key == kind.key) { mark(line, has?.key == kind.key ? nil : kind) }
              }
              // one that isn't among these can still be taken off
              if let has {
                Button { mark(line, nil) } label: {
                  VStack(spacing: 3) {
                    Image(systemName: "xmark").font(.system(size: 13, weight: .semibold)).foregroundStyle(Look.linen).frame(width: 34, height: 34).background(Look.card, in: Circle())
                    Text("Remove").font(Look.text(11, .caption2)).foregroundStyle(Look.soft).lineLimit(1).minimumScaleFactor(0.7)
                  }
                  .frame(maxWidth: .infinity)
                }
                .buttonStyle(Pressed())
                .accessibilityLabel("Take the highlight off, \(has.label)")
              }
            }
          }
          Text(line.text).font(Look.scripture(16)).foregroundStyle(Look.linen).frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 2)
          Button {
            dismiss()
            let about = Subject(name: line.ref, start: line.start, end: line.end)
            // this page has to be gone before the microphone's can come up
            Task {
              try? await Task.sleep(for: .milliseconds(450))
              Recorder.shared.start(about)
            }
          } label: { Label("Speak a note", systemImage: "mic.fill").font(Look.heading(17)).frame(maxWidth: .infinity) }
            .buttonStyle(Quiet())
          if listening {
            Button {
              dismiss()
              Listener.shared.play(verse: line.start % 1000)
            } label: { Label("Play from here", systemImage: "play.fill").font(Look.heading(17)).frame(maxWidth: .infinity) }
              .buttonStyle(Quiet())
          }
        }
        .padding(.horizontal, 3)
      }
      .containerBackground(for: .navigation) { Look.page }
    }
  }

  private func mark(_ line: Line, _ kind: Study.Kind?) {
    here.mark(line.start, line.end, kind)
    WKInterfaceDevice.current().play(kind == nil ? .click : .success)
    AccessibilityNotification.Announcement(kind.map { "Highlighted, \($0.label)" } ?? "Highlight taken off").post()
    dismiss()
  }

  private struct Turn: View {
    var to: String
    var say: String
    var on: Bool
    var press: () -> Void
    var body: some View {
      Button(action: press) { Image(systemName: to).font(.system(size: 15, weight: .semibold)).foregroundStyle(Look.gold).frame(width: 40, height: 36).contentShape(Rectangle()) }
        .buttonStyle(Pressed())
        .opacity(on ? 1 : 0.25)
        .disabled(!on)
        .accessibilityLabel(say)
    }
  }

  /// A color with its notch and its name, the same three things as on the iPhone.
  private struct Swatch: View {
    var kind: Study.Kind
    var on: Bool
    var press: () -> Void
    var body: some View {
      Button(action: press) {
        VStack(spacing: 3) {
          Notch(lean: kind.lean).fill(Look.night)
            .frame(width: 34, height: 34)
            .background(Color(hex: kind.color), in: Circle())
            .overlay { if on { Circle().stroke(Look.linen, lineWidth: 2).padding(-3) } }
          Text(kind.label).font(Look.text(11, .caption2)).foregroundStyle(on ? Look.linen : Look.soft).lineLimit(1).minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity)
        .contentShape(Rectangle())
      }
      .buttonStyle(Pressed())
      .accessibilityLabel(kind.label)
      .accessibilityAddTraits(on ? .isSelected : [])
    }
  }
}
