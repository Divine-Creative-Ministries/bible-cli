import Foundation
import SQLite3

/// A chapter, by its book and its number.
struct Spot: Codable, Hashable {
  var book: Int
  var chapter: Int
  /// 43003, which is how a verse's id starts
  var at: Int { book * 1000 + chapter }

  init(_ book: Int, _ chapter: Int) { (self.book, self.chapter) = (book, chapter) }
  /// The one a verse is in.
  init(verse id: Int) { self.init(id / 1_000_000, id / 1000 % 1000) }
}

/// Someone who reads the Bible aloud. packages/scripture/src/voices.ts has the
/// same two, and a test holds them together.
struct Voice: Identifiable, Equatable {
  var id: String
  var name: String
  /// whose words are read, which are the ones that come up as you listen
  var bible: String
  var bibleName: String
  /// something to know before choosing it
  var note: String?
  /// about how much room a minute takes, in MB
  var perMinute: Double

  static let all = [
    Voice(id: "hays", name: "Barry Hays", bible: "BSB", bibleName: "Berean Standard Bible", perMinute: 0.83),
    Voice(id: "david", name: "David", bible: "KJV", bibleName: "King James Version", note: "Most likely a computer’s voice.", perMinute: 0.72),
  ]
  static func called(_ id: String?) -> Voice { all.first { $0.id == id } ?? all[0] }

  private static let codes = "Gen Exo Lev Num Deu Jos Jdg Rut 1Sa 2Sa 1Ki 2Ki 1Ch 2Ch Ezr Neh Est Job Psa Pro Ecc Sng Isa Jer Lam Ezk Dan Hos Jol Amo Oba Jon Mic Nam Hab Zep Hag Zec Mal Mat Mrk Luk Jhn Act Rom 1Co 2Co Gal Eph Php Col 1Th 2Th 1Ti 2Ti Tts Phm Heb Jas 1Pe 2Pe 1Jn 2Jn 3Jn Jud Rev".split(separator: " ")
  func url(_ spot: Spot) -> URL {
    let place = String(format: "%02d_%@_%03d", spot.book, String(Voice.codes[spot.book - 1]), spot.chapter)
    return URL(string: "https://audio.biblecli.org/\(id)/\(id == "hays" ? "BSB_\(place)_H" : "KJV_\(place)").mp3")!
  }
}

/// The Bible that comes with the app, and the one you can add. They're the same
/// files the iPhone has: `verses` holds the words, and `books` what they're called.
final class Words {
  struct Book: Equatable {
    var name: String
    var chapters: Int
    /// one psalm isn't "Psalms 23"
    var one: String { name == "Psalms" ? "Psalm" : name }
  }
  struct Verse: Equatable {
    var id: Int
    var text: String
    var number: Int { id % 1000 }
  }

  private var db: OpaquePointer?

  /// Nothing when the file isn't there, or isn't a Bible.
  init?(_ file: URL) {
    guard FileManager.default.fileExists(atPath: file.path) else { return nil }
    // it never changes, and it's where nothing can be written beside it
    let name = "file:\(file.path.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? file.path)?immutable=1"
    guard sqlite3_open_v2(name, &db, SQLITE_OPEN_READONLY | SQLITE_OPEN_URI, nil) == SQLITE_OK, books.count == 66 else {
      sqlite3_close(db)
      return nil
    }
  }
  deinit { sqlite3_close(db) }

  private func rows<T>(_ sql: String, _ row: (OpaquePointer) -> T) -> [T] {
    var ask: OpaquePointer?
    guard sqlite3_prepare_v2(db, sql, -1, &ask, nil) == SQLITE_OK, let ask else { return [] }
    defer { sqlite3_finalize(ask) }
    var out: [T] = []
    while sqlite3_step(ask) == SQLITE_ROW { out.append(row(ask)) }
    return out
  }
  private static func text(_ row: OpaquePointer, _ i: Int32) -> String { sqlite3_column_text(row, i).map { String(cString: $0) } ?? "" }

  /// Genesis is the first.
  private(set) lazy var books: [Book] = rows("SELECT name, n_chapters FROM books ORDER BY book_num") { Book(name: Words.text($0, 0), chapters: Int(sqlite3_column_int($0, 1))) }

  func verses(_ spot: Spot) -> [Verse] {
    rows("SELECT verse_id, text FROM verses WHERE verse_id BETWEEN \(spot.at * 1000) AND \(spot.at * 1000 + 999) ORDER BY verse_id") { Verse(id: Int(sqlite3_column_int($0, 0)), text: Words.printed(Words.text($0, 1))) }
  }
  /// The King James's own mark for a new paragraph isn't one of its words (asPrinted in packages/scripture).
  private static func printed(_ text: String) -> String { text.hasPrefix("¶") ? String(text.dropFirst().drop(while: \.isWhitespace)) : text }

  /// How many verses each chapter of a book has.
  func lengths(_ book: Int) -> [Int] {
    rows("SELECT MAX(verse_id % 1000) FROM verses WHERE verse_id BETWEEN \(book * 1_000_000) AND \(book * 1_000_000 + 999_999) GROUP BY verse_id / 1000 ORDER BY verse_id / 1000") { Int(sqlite3_column_int($0, 0)) }
  }
}

/// The moment every word of a recording is said. scripts/narration/build-words.mjs writes these.
struct Times {
  private let data: Data
  private let count: Int

  init?(_ file: URL) {
    guard let data = try? Data(contentsOf: file, options: .alwaysMapped), data.count > 4 else { return nil }
    self.data = data
    count = Int(Times.number(data, 0))
    guard count == 1189, data.count > 4 + count * 8 else { return nil }
  }

  private static func number(_ data: Data, _ at: Int) -> UInt32 {
    (0..<4).reduce(UInt32(0)) { $0 | UInt32(data[data.startIndex + at + $1]) << (8 * $1) }
  }

  /// How long the chapter runs, in seconds. The first in the Bible is 0.
  func length(_ chapter: Int) -> Double { Double(Times.number(data, 4 + chapter * 8 + 4)) / 10 }

  /// When each word starts, in seconds, all of the chapter's verses one after the other.
  func starts(_ chapter: Int) -> [Double] {
    let from = Int(Times.number(data, 4 + chapter * 8))
    let to = chapter + 1 < count ? Int(Times.number(data, 4 + (chapter + 1) * 8)) : data.count
    var out: [Double] = []
    var at = 0
    for byte in data[(data.startIndex + from)..<(data.startIndex + to)] {
      // twentieths of a second since the word before. 255 means there's more to add
      at += Int(byte)
      if byte < 255 { out.append(Double(at) / 20) }
    }
    return out
  }
}

/// A few words that are said in one go, on a line of their own.
struct Phrase: Identifiable, Equatable {
  /// its place in the chapter
  var id: Int
  /// the verse's id
  var verse: Int
  /// the verse starts here
  var first: Bool
  var text: String
  /// which word of the chapter it starts with, and where each of its words ends in `text`
  var from: Int
  var ends: [Int]
}

extension Words {
  /// What's between the spaces. A dash ends one, even with no space after it.
  /// tokens() in scripts/narration/align.py makes the same ones, and the times go by them.
  static func pieces(_ text: String) -> [Range<String.Index>] {
    var out: [Range<String.Index>] = []
    var start: String.Index?
    var i = text.startIndex
    while i < text.endIndex {
      let c = text[i]
      let next = text.index(after: i)
      if c.isWhitespace {
        if let s = start { out.append(s..<i) }
        start = nil
      } else {
        if start == nil { start = i }
        if c == "—", next == text.endIndex || text[next] != "—" {
          out.append(start!..<next)
          start = nil
        }
      }
      i = next
    }
    if let s = start { out.append(s..<text.endIndex) }
    return out
  }

  /// words that a line reads better starting with than ending on
  private static let openers: Set<String> = [
    "and", "but", "or", "nor", "for", "so", "yet", "that", "who", "whom", "whose", "which", "when", "where", "while", "because", "if", "as", "than", "then", "until", "before", "after",
    "in", "on", "at", "to", "from", "of", "with", "by", "into", "unto", "upon", "through", "against", "among", "like",
  ]
  /// and ones that belong with whatever comes after them
  private static let leaners: Set<String> = [
    "the", "a", "an", "my", "your", "thy", "his", "her", "its", "our", "their", "this", "these", "those", "every", "all", "no", "not", "o",
    "shall", "will", "would", "should", "may", "might", "can", "could", "must", "let", "is", "are", "was", "were", "be", "been", "has", "have", "had", "do", "does", "did", "hath", "shalt", "wilt",
    "i", "he", "she", "we", "they", "ye",
  ]

  /// Cuts verses into lines the way they're spoken: where there's a comma or a stop, and a long stretch without one about evenly.
  static func phrases(_ verses: [Verse], most: Int = 40) -> [Phrase] {
    var out: [Phrase] = []
    var from = 0
    for verse in verses {
      let text = verse.text
      let all = pieces(text)
      let long = { (r: Range<Int>) in text.distance(from: all[r.lowerBound].lowerBound, to: all[r.upperBound - 1].upperBound) }
      var parts: [Range<Int>] = []
      var start = 0
      for i in all.indices {
        let end = text[all[i]].last { !"”’)]\"'".contains($0) }
        let stop = end.map { ".?!:;".contains($0) } == true && (long(start..<(i + 1)) >= 8 || i == all.count - 1)
        let pause = end.map { ",—".contains($0) } == true && long(start..<(i + 1)) >= 15 && i + 1 < all.count && long((i + 1)..<all.count) >= 9
        if stop || pause {
          parts.append(start..<(i + 1))
          start = i + 1
        }
      }
      if start < all.count { parts.append(start..<all.count) }
      parts = parts.flatMap { part -> [Range<Int>] in
        let lines = Int((Double(long(part)) / Double(most)).rounded(.up))
        guard lines > 1, part.count > lines else { return [part] }
        var cut: [Range<Int>] = []
        var begin = part.lowerBound
        for n in 1..<lines {
          let want = Double(long(part)) * Double(n) / Double(lines)
          // the nearest place, and a good word to start with is worth a few letters
          let word = { (i: Int) in String(text[all[i]].filter(\.isLetter)).lowercased() }
          let off = { (i: Int) in
            let (last, first) = (word(i - 1), word(i))
            return abs(Double(long(part.lowerBound..<i)) - want) - (openers.contains(first) ? 7 : 0) + (openers.contains(last) || leaners.contains(last) ? 7 : 0)
          }
          guard begin + 1 < part.upperBound, let at = ((begin + 1)..<part.upperBound).min(by: { off($0) < off($1) }) else { continue }
          cut.append(begin..<at)
          begin = at
        }
        return cut + [begin..<part.upperBound]
      }
      for (n, part) in parts.enumerated() {
        let begin = all[part.lowerBound].lowerBound
        out.append(Phrase(
          id: out.count, verse: verse.id, first: n == 0, text: String(text[begin..<all[part.upperBound - 1].upperBound]),
          from: from + part.lowerBound, ends: part.map { text.distance(from: begin, to: all[$0].upperBound) }
        ))
      }
      from += all.count
    }
    return out
  }
}

/// How many of these have started by then: the words said so far.
func begun(_ starts: [Double], by time: Double) -> Int {
  var (low, high) = (0, starts.count)
  while low < high {
    let middle = (low + high) / 2
    if starts[middle] <= time { low = middle + 1 } else { high = middle }
  }
  return low
}
