import CryptoKit
import Foundation

/// A chapter with everything it takes to follow along.
struct Chapter {
  var spot: Spot
  var name: String
  var verses: [Words.Verse]
  var phrases: [Phrase]
  /// when each word starts, or nothing when the words aren't on this watch
  var starts: [Double]
  /// in seconds
  var length: Double
  /// each verse's number, and where in `starts` it begins
  var begins: [(verse: Int, word: Int)]

  /// The verse being read then. The first one while the chapter is still being announced.
  func verse(at time: Double) -> Int {
    let words = begun(starts, by: time + 0.18)
    return begins.last { $0.word < words }?.verse ?? begins.first?.verse ?? 1
  }
  /// The number before this one. Some Bibles leave one out.
  func verse(before n: Int) -> Int { begins.last { $0.verse < n }?.verse ?? n }
  /// How much of a verse has been read by then, from 0 to 1.
  func share(of n: Int, by time: Double) -> Double {
    guard let i = begins.lastIndex(where: { $0.verse <= n }), starts.indices.contains(begins[i].word) else { return 1 }
    let from = starts[begins[i].word]
    let to = i + 1 < begins.count && starts.indices.contains(begins[i + 1].word) ? starts[begins[i + 1].word] : length
    return max(0, min(1, (time - from) / max(0.1, to - from)))
  }
  /// The id of its last verse.
  var last: Int { verses.last?.id ?? spot.at * 1000 + 1 }
  func start(of verse: Int) -> Double {
    guard verse > 1, let begin = begins.last(where: { $0.verse <= verse }), starts.indices.contains(begin.word) else { return 0 }
    return max(0, starts[begin.word] - 0.12)
  }
}

/// The Bible on this watch: the words that came with the app, the ones that were
/// added, and when each of them is said.
@MainActor
final class Library: ObservableObject {
  static let shared = Library()
  /// the Bible that's always here
  let words: Words
  let books: [Words.Book]
  /// how many chapters come before each book
  private let before: [Int]
  private var more: [String: Words] = [:]
  private var times: [String: Times] = [:]
  private var sizes: [String: [Double]] = [:]
  /// a Bible that's coming down, so the page can say so
  @Published private(set) var getting: String?
  @Published private(set) var missed: String?

  private init() {
    guard let file = Bundle.main.url(forResource: "bible-mobile-BSB", withExtension: "db"), let words = Words(file) else { fatalError("The Bible isn’t in the app") }
    self.words = words
    books = words.books
    before = books.reduce(into: [0]) { $0.append($0.last! + $1.chapters) }
  }

  func name(_ spot: Spot) -> String { "\(books[spot.book - 1].one) \(spot.chapter)" }
  func name(verse id: Int) -> String { "\(name(Spot(verse: id))):\(id % 1000)" }
  func index(_ spot: Spot) -> Int { before[spot.book - 1] + spot.chapter - 1 }
  /// The next chapter, over the end of a book too. Nothing after Revelation 22.
  func after(_ spot: Spot) -> Spot? {
    spot.chapter < books[spot.book - 1].chapters ? Spot(spot.book, spot.chapter + 1) : spot.book < 66 ? Spot(spot.book + 1, 1) : nil
  }

  // --------------------------------------------------------- whose words

  /// The King James isn't in the app: it's fetched when someone picks the voice that reads it.
  private static let kjv = (bytes: 7_573_504, sha256: "6d250a5427a1a7b9ec6402e1839606fe0dc2d646129d76dab5c92e150cc2163a")
  private static var folder: URL { FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("bibles", isDirectory: true) }

  func words(of voice: Voice) -> Words? {
    if voice.bible == "BSB" { return words }
    if let here = more[voice.bible] { return here }
    more[voice.bible] = Words(Library.folder.appendingPathComponent("\(voice.bible).db"))
    return more[voice.bible]
  }

  func get(_ voice: Voice) async {
    guard words(of: voice) == nil, getting == nil else { return }
    (getting, missed) = (voice.bible, nil)
    defer { getting = nil }
    do {
      let (file, answer) = try await URLSession.shared.download(from: URL(string: "https://packs.biblecli.org/1/bible-mobile-\(voice.bible).db")!)
      let data = try Data(contentsOf: file, options: .alwaysMapped)
      // all of it, and the same one the iPhone gets
      guard (answer as? HTTPURLResponse)?.statusCode == 200, data.count == Library.kjv.bytes,
            SHA256.hash(data: data).map({ String(format: "%02x", $0) }).joined() == Library.kjv.sha256 else { throw URLError(.cannotDecodeContentData) }
      try FileManager.default.createDirectory(at: Library.folder, withIntermediateDirectories: true)
      let to = Library.folder.appendingPathComponent("\(voice.bible).db")
      try? FileManager.default.removeItem(at: to)
      try FileManager.default.moveItem(at: file, to: to)
      var it = to
      var how = URLResourceValues()
      how.isExcludedFromBackup = true // it can always be fetched again
      try? it.setResourceValues(how)
    } catch { missed = voice.bible }
  }

  // ------------------------------------------------------------- a chapter

  private func times(of voice: Voice) -> Times? {
    if let here = times[voice.id] { return here }
    times[voice.id] = Bundle.main.url(forResource: voice.id, withExtension: "words").flatMap(Times.init)
    return times[voice.id]
  }
  /// How long it runs, in seconds.
  func length(_ spot: Spot, _ voice: Voice) -> Double { times(of: voice)?.length(index(spot)) ?? 0 }
  /// How much room a book takes, in MB.
  func size(_ book: Int, _ voice: Voice) -> Double {
    if sizes[voice.id] == nil {
      sizes[voice.id] = books.enumerated().map { i, one in (1...one.chapters).reduce(0) { $0 + length(Spot(i + 1, $1), voice) } / 60 * voice.perMinute }
    }
    return sizes[voice.id]![book - 1]
  }

  func chapter(_ spot: Spot, _ voice: Voice) -> Chapter {
    let verses = words(of: voice)?.verses(spot) ?? []
    let phrases = Words.phrases(verses)
    let starts = times(of: voice)?.starts(index(spot)) ?? []
    // the words and the times go together or not at all
    let fits = phrases.last.map { $0.from + $0.ends.count } == starts.count
    return Chapter(
      spot: spot, name: name(spot), verses: verses, phrases: phrases, starts: fits ? starts : [], length: length(spot, voice),
      begins: phrases.filter { $0.first && $0.verse % 1000 > 0 }.map { ($0.verse % 1000, $0.from) }
    )
  }
}
