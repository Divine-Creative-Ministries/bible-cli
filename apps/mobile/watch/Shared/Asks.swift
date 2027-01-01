import AppIntents
import SwiftUI

/// What the watch face, Siri, Control Center or the Action button asked the app
/// for, until the app is up and can do it.
@MainActor
final class Ask: ObservableObject {
  static let shared = Ask()
  enum Want: String { case note, prayer, listen, verse, reading }
  @Published var want: Want?

  /// biblecli://watch/note
  static func link(_ want: Want) -> URL { URL(string: "biblecli://watch/\(want.rawValue)")! }
  func open(_ url: URL) {
    if url.scheme == "biblecli", url.host == "watch" { want = Want(rawValue: url.lastPathComponent) }
  }
}

struct SpeakNote: AppIntent {
  static let title: LocalizedStringResource = "Record a note"
  static let description = IntentDescription("Opens Bible CLI on your watch and starts recording.")
  static let openAppWhenRun = true
  @MainActor func perform() async throws -> some IntentResult {
    Ask.shared.want = .note
    return .result()
  }
}

struct SpeakPrayer: AppIntent {
  static let title: LocalizedStringResource = "Record a prayer"
  static let description = IntentDescription("Opens Bible CLI on your watch and starts recording a prayer.")
  static let openAppWhenRun = true
  @MainActor func perform() async throws -> some IntentResult {
    Ask.shared.want = .prayer
    return .result()
  }
}
