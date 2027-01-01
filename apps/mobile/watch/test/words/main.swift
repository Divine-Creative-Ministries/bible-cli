import Foundation

// test/watchWords.test.ts runs this over a whole Bible, as the watch reads it: words <Bible> <times> <voice>
struct Line: Encodable {
  var verse: Int
  var text: String
  /// when it starts, and when its last word does
  var from: Double
  var to: Double
}
struct Shown: Encodable {
  struct Chapter: Encodable {
    var at: Int
    var verses: Int
    var words: Int
    var times: Int
    /// which of the chapter's words each line starts with
    var lines: [Int]
    var longest: Int
    var length: Double
    /// when each verse's first word is said
    var starts: [String: Double]
    /// a verse's lines put together aren't the verse, or a word comes before the one in front of it
    var wrong: String?
  }
  var voices: [[String?]]
  var url: String
  var chapters: [Chapter]
  var john: [Line]
}

let args = CommandLine.arguments
guard args.count == 4, let words = Words(URL(fileURLWithPath: args[1])), let times = Times(URL(fileURLWithPath: args[2])) else { fatalError("words <Bible> <times> <voice>") }
let bare = { (s: String) in s.filter { !$0.isWhitespace } }

var chapters: [Shown.Chapter] = []
var john: [Line] = []
var i = 0
for (b, book) in words.books.enumerated() {
  let lengths = words.lengths(b + 1)
  precondition(lengths.count == book.chapters, "\(book.name) has \(book.chapters) chapters and verses in \(lengths.count)")
  for c in 1...book.chapters {
    let spot = Spot(b + 1, c)
    let verses = words.verses(spot)
    let lines = Words.phrases(verses)
    let starts = times.starts(i)
    let all = lines.reduce(0) { $0 + $1.ends.count }
    var wrong: String?
    for v in verses where bare(lines.filter { $0.verse == v.id }.map(\.text).joined()) != bare(v.text) { wrong = "\(v.id)" }
    for l in lines where l.ends.last != l.text.count || l.id != lines[l.id].id { wrong = "line \(l.id): \(l.text)" }
    if zip(starts, starts.dropFirst()).contains(where: { $0 > $1 }) || starts.last ?? 0 > times.length(i) { wrong = "times" }
    if verses.last?.number != lengths[c - 1] { wrong = "last verse" }
    let first = lines.filter { $0.first && starts.indices.contains($0.from) }.map { (String($0.verse % 1000), starts[$0.from]) }
    chapters.append(.init(
      at: spot.at, verses: verses.count, words: all, times: starts.count, lines: lines.map(\.from), longest: lines.map(\.text.count).max() ?? 0, length: times.length(i),
      starts: Dictionary(uniqueKeysWithValues: first), wrong: wrong
    ))
    if spot == Spot(43, 3), all == starts.count {
      john = lines.filter { $0.verse == 43_003_016 }.map { Line(verse: $0.verse, text: $0.text, from: starts[$0.from], to: starts[$0.from + $0.ends.count - 1]) }
    }
    i += 1
  }
}
let shown = Shown(
  voices: Voice.all.map { [$0.id, $0.name, $0.bible, $0.note, String($0.perMinute)] }, url: Voice.called(args[3]).url(Spot(62, 3)).absoluteString,
  chapters: chapters, john: john
)
FileHandle.standardOutput.write(try JSONEncoder().encode(shown))
