import AppIntents
import SwiftUI

// What you can ask Siri for. A note Siri writes down, and a highlight, are kept
// without the app coming up, so a walk goes on.

/// What you can say to Siri, and set the Action button to.
struct BibleShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: WriteNote(),
      phrases: [
        "Create a note in \(.applicationName)", "Make a note in \(.applicationName)", "Create a \(.applicationName) note", "Take a \(.applicationName) note",
        "Create a note on \(\.$which) in \(.applicationName)", "Create a note for \(\.$which) in \(.applicationName)", "Make a note on \(\.$which) in \(.applicationName)",
      ],
      shortTitle: "Say a note", systemImageName: "text.bubble.fill"
    )
    AppShortcut(
      intent: MarkVerse(),
      phrases: ["Highlight \(\.$which) in \(.applicationName)", "Highlight that in \(.applicationName)", "Mark \(\.$which) in \(.applicationName)"],
      shortTitle: "Highlight a verse", systemImageName: "highlighter"
    )
    AppShortcut(
      intent: KeepListening(), phrases: ["Keep listening in \(.applicationName)", "Keep listening to \(.applicationName)", "Play \(.applicationName)"],
      shortTitle: "Keep listening", systemImageName: "headphones"
    )
    AppShortcut(
      intent: ListenTo(), phrases: ["Listen to \(\.$book) in \(.applicationName)", "Play \(\.$book) in \(.applicationName)", "Read me \(\.$book) in \(.applicationName)"],
      shortTitle: "Listen to a book", systemImageName: "book.fill"
    )
    AppShortcut(intent: SpeakNote(), phrases: ["Record a note in \(.applicationName)", "New \(.applicationName) note"], shortTitle: "Record a note", systemImageName: "mic.fill")
    AppShortcut(intent: SpeakPrayer(), phrases: ["Record a prayer in \(.applicationName)", "New \(.applicationName) prayer"], shortTitle: "Record a prayer", systemImageName: "heart.fill")
  }
}

/// Which verse you mean, while you listen.
enum WhichVerse: String, AppEnum {
  case this, last, previous, chapter
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Verse"
  static let caseDisplayRepresentations: [WhichVerse: DisplayRepresentation] = [
    .this: DisplayRepresentation(title: "this verse", synonyms: ["the verse", "this"]),
    .last: DisplayRepresentation(title: "the last verse", synonyms: ["last verse", "that verse", "that"]),
    .previous: DisplayRepresentation(title: "the previous verse", synonyms: ["previous verse", "the verse before"]),
    .chapter: DisplayRepresentation(title: "this chapter", synonyms: ["the chapter"]),
  ]

  @MainActor var subject: Subject? {
    switch self {
    case .this: Listener.shared.subject(.this)
    case .last, .previous: Listener.shared.subject(.last)
    case .chapter: Listener.shared.subject(.chapter)
    }
  }
}

struct WriteNote: AppIntent {
  static let title: LocalizedStringResource = "Say a note"
  static let description = IntentDescription("Writes down what you say and keeps it as a note, without opening the app. While you listen to the Bible, it’s on the verse you’re hearing.")
  @Parameter(title: "On") var which: WhichVerse?
  @Parameter(title: "Note", requestValueDialog: "What’s your note?") var words: String
  static var parameterSummary: some ParameterSummary { Summary("Keep \(\.$words) on \(\.$which)") }

  @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
    // nobody said which, so it's on a verse only if you're listening
    let about = which.map(\.subject) ?? (Listener.shared.fresh ? Listener.shared.subject() : nil)
    try Here.shared.keep(words.trimmingCharacters(in: .whitespacesAndNewlines), about: about ?? Subject())
    return .result(dialog: about?.name.map { "Kept, on \($0)." } ?? "Kept.")
  }
}

struct MarkVerse: AppIntent {
  static let title: LocalizedStringResource = "Highlight a verse"
  static let description = IntentDescription("Highlights the verse you’re hearing, or the one before it.")
  @Parameter(title: "Verse") var which: WhichVerse?
  @Parameter(title: "Kind") var kind: KindEntity?
  static var parameterSummary: some ParameterSummary { Summary("Highlight \(\.$which) as \(\.$kind)") }

  @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
    let here = Here.shared
    guard let first = here.usual else { return .result(dialog: "Open Bible CLI on your iPhone first.") }
    guard let about = (which ?? .this).subject, let start = about.start, let end = about.end else { return .result(dialog: "Listen to a chapter first, and then I’ll know which verse.") }
    let with = kind.flatMap { k in here.kinds.first { $0.key == k.id } } ?? first
    here.mark(start, end, with)
    return .result(dialog: "Highlighted \(about.name ?? "it") as \(with.label).")
  }
}

/// One of your kinds of highlights, by the name you gave it.
struct KindEntity: AppEntity {
  var id: String
  var label: String
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Kind of highlight"
  static let defaultQuery = Kinds()
  var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(label)") }

  struct Kinds: EntityQuery {
    @MainActor func entities(for ids: [String]) async throws -> [KindEntity] { all.filter { ids.contains($0.id) } }
    @MainActor func suggestedEntities() async throws -> [KindEntity] { all }
    @MainActor private var all: [KindEntity] { Here.shared.kinds.map { KindEntity(id: $0.key, label: $0.label) } }
  }
}

struct KeepListening: AppIntent {
  static let title: LocalizedStringResource = "Keep listening"
  static let description = IntentDescription("Goes on where you stopped listening to the Bible.")
  static let openAppWhenRun = true
  @MainActor func perform() async throws -> some IntentResult {
    Ask.shared.want = .listen
    return .result()
  }
}

struct ListenTo: AppIntent {
  static let title: LocalizedStringResource = "Listen to a book"
  static let description = IntentDescription("Reads a book of the Bible to you, from the chapter you choose, or from where you were in it.")
  static let openAppWhenRun = true
  @Parameter(title: "Book") var book: BookName
  @Parameter(title: "Chapter", inclusiveRange: (1, 150)) var chapter: Int?
  static var parameterSummary: some ParameterSummary { Summary("Listen to \(\.$book) \(\.$chapter)") }

  @MainActor func perform() async throws -> some IntentResult {
    let listener = Listener.shared
    if chapter == nil, let place = listener.place, Spot(verse: place.verse).book == book.rawValue { listener.goOn() } else {
      listener.play(Spot(book.rawValue, min(max(1, chapter ?? 1), Library.shared.books[book.rawValue - 1].chapters)))
    }
    return .result()
  }
}

/// The 66 books, the first one first. Siri has to know their names before the app has run.
enum BookName: Int, AppEnum {
  case genesis = 1, exodus, leviticus, numbers, deuteronomy, joshua, judges, ruth, firstSamuel, secondSamuel, firstKings, secondKings, firstChronicles, secondChronicles
  case ezra, nehemiah, esther, job, psalms, proverbs, ecclesiastes, songofSolomon, isaiah, jeremiah, lamentations, ezekiel, daniel, hosea, joel, amos, obadiah, jonah
  case micah, nahum, habakkuk, zephaniah, haggai, zechariah, malachi, matthew, mark, luke, john, acts, romans, firstCorinthians, secondCorinthians, galatians, ephesians
  case philippians, colossians, firstThessalonians, secondThessalonians, firstTimothy, secondTimothy, titus, philemon, hebrews, james, firstPeter, secondPeter, firstJohn
  case secondJohn, thirdJohn, jude, revelation
  static let typeDisplayRepresentation: TypeDisplayRepresentation = "Book of the Bible"
  static let caseDisplayRepresentations: [BookName: DisplayRepresentation] = [
    .genesis: DisplayRepresentation(title: "Genesis"),
    .exodus: DisplayRepresentation(title: "Exodus"),
    .leviticus: DisplayRepresentation(title: "Leviticus"),
    .numbers: DisplayRepresentation(title: "Numbers"),
    .deuteronomy: DisplayRepresentation(title: "Deuteronomy"),
    .joshua: DisplayRepresentation(title: "Joshua"),
    .judges: DisplayRepresentation(title: "Judges"),
    .ruth: DisplayRepresentation(title: "Ruth"),
    .firstSamuel: DisplayRepresentation(title: "1 Samuel", synonyms: ["First Samuel"]),
    .secondSamuel: DisplayRepresentation(title: "2 Samuel", synonyms: ["Second Samuel"]),
    .firstKings: DisplayRepresentation(title: "1 Kings", synonyms: ["First Kings"]),
    .secondKings: DisplayRepresentation(title: "2 Kings", synonyms: ["Second Kings"]),
    .firstChronicles: DisplayRepresentation(title: "1 Chronicles", synonyms: ["First Chronicles"]),
    .secondChronicles: DisplayRepresentation(title: "2 Chronicles", synonyms: ["Second Chronicles"]),
    .ezra: DisplayRepresentation(title: "Ezra"),
    .nehemiah: DisplayRepresentation(title: "Nehemiah"),
    .esther: DisplayRepresentation(title: "Esther"),
    .job: DisplayRepresentation(title: "Job"),
    .psalms: DisplayRepresentation(title: "Psalms", synonyms: ["The Psalms", "Psalm"]),
    .proverbs: DisplayRepresentation(title: "Proverbs"),
    .ecclesiastes: DisplayRepresentation(title: "Ecclesiastes"),
    .songofSolomon: DisplayRepresentation(title: "Song of Solomon", synonyms: ["Song of Songs"]),
    .isaiah: DisplayRepresentation(title: "Isaiah"),
    .jeremiah: DisplayRepresentation(title: "Jeremiah"),
    .lamentations: DisplayRepresentation(title: "Lamentations"),
    .ezekiel: DisplayRepresentation(title: "Ezekiel"),
    .daniel: DisplayRepresentation(title: "Daniel"),
    .hosea: DisplayRepresentation(title: "Hosea"),
    .joel: DisplayRepresentation(title: "Joel"),
    .amos: DisplayRepresentation(title: "Amos"),
    .obadiah: DisplayRepresentation(title: "Obadiah"),
    .jonah: DisplayRepresentation(title: "Jonah"),
    .micah: DisplayRepresentation(title: "Micah"),
    .nahum: DisplayRepresentation(title: "Nahum"),
    .habakkuk: DisplayRepresentation(title: "Habakkuk"),
    .zephaniah: DisplayRepresentation(title: "Zephaniah"),
    .haggai: DisplayRepresentation(title: "Haggai"),
    .zechariah: DisplayRepresentation(title: "Zechariah"),
    .malachi: DisplayRepresentation(title: "Malachi"),
    .matthew: DisplayRepresentation(title: "Matthew"),
    .mark: DisplayRepresentation(title: "Mark"),
    .luke: DisplayRepresentation(title: "Luke"),
    .john: DisplayRepresentation(title: "John"),
    .acts: DisplayRepresentation(title: "Acts", synonyms: ["The Acts of the Apostles"]),
    .romans: DisplayRepresentation(title: "Romans"),
    .firstCorinthians: DisplayRepresentation(title: "1 Corinthians", synonyms: ["First Corinthians"]),
    .secondCorinthians: DisplayRepresentation(title: "2 Corinthians", synonyms: ["Second Corinthians"]),
    .galatians: DisplayRepresentation(title: "Galatians"),
    .ephesians: DisplayRepresentation(title: "Ephesians"),
    .philippians: DisplayRepresentation(title: "Philippians"),
    .colossians: DisplayRepresentation(title: "Colossians"),
    .firstThessalonians: DisplayRepresentation(title: "1 Thessalonians", synonyms: ["First Thessalonians"]),
    .secondThessalonians: DisplayRepresentation(title: "2 Thessalonians", synonyms: ["Second Thessalonians"]),
    .firstTimothy: DisplayRepresentation(title: "1 Timothy", synonyms: ["First Timothy"]),
    .secondTimothy: DisplayRepresentation(title: "2 Timothy", synonyms: ["Second Timothy"]),
    .titus: DisplayRepresentation(title: "Titus"),
    .philemon: DisplayRepresentation(title: "Philemon"),
    .hebrews: DisplayRepresentation(title: "Hebrews"),
    .james: DisplayRepresentation(title: "James"),
    .firstPeter: DisplayRepresentation(title: "1 Peter", synonyms: ["First Peter"]),
    .secondPeter: DisplayRepresentation(title: "2 Peter", synonyms: ["Second Peter"]),
    .firstJohn: DisplayRepresentation(title: "1 John", synonyms: ["First John"]),
    .secondJohn: DisplayRepresentation(title: "2 John", synonyms: ["Second John"]),
    .thirdJohn: DisplayRepresentation(title: "3 John", synonyms: ["Third John"]),
    .jude: DisplayRepresentation(title: "Jude"),
    .revelation: DisplayRepresentation(title: "Revelation", synonyms: ["The Book of Revelation", "Revelations"]),
  ]
}
