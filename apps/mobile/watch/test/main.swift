import Foundation

// test/watchSwift.test.ts runs this: a study and what was done on the watch go in, and what the watch would show comes out.
struct Given: Decodable {
  var study: Study
  var items: [Item]
  var now: Double
}
struct Shown: Encodable {
  var ready: Bool
  var verse: String?
  var translation: String?
  /// each highlighted verse with its kind
  var marked: [String: String]
  var place: String?
  var finished: Study.Portion?
  var next: Study.Portion?
  var ended: Bool?
  var prayers: [Study.Prayer]
  var said: [String?]
  var prayed: [Bool]
  /// the same items, written the way the watch sends them
  var items: [String]
  var id: String
  var thinned: [Int]
}

let given = try JSONDecoder().decode(Given.self, from: FileHandle.standardInput.readDataToEndOfFile())
let now = Date(timeIntervalSince1970: given.now / 1000)

// through a shelf and back, the way the app does it
let shelf = Shelf(folder: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true))
defer { try? FileManager.default.removeItem(at: shelf.folder) }
guard shelf.keep(study: try JSONEncoder().encode(given.study)) else { fatalError("the study can't be read back") }
try shelf.keep(items: given.items)
let study = shelf.now

// what the iPhone has goes with its sound, and nothing else does
for item in given.items { try Data([1]).write(to: shelf.sound(item.id)) }
try Data([1]).write(to: shelf.sound("stray"))
shelf.sweep()
precondition(!FileManager.default.fileExists(atPath: shelf.sound("stray").path))
if let first = given.items.first {
  shelf.forget([first.id])
  precondition(shelf.items == Array(given.items.dropFirst()) && !FileManager.default.fileExists(atPath: shelf.sound(first.id).path))
  if let last = shelf.items.last {
    precondition(FileManager.default.fileExists(atPath: shelf.sound(last.id).path))
    shelf.erase(before: last.at - 1)
    precondition(shelf.items.contains(last) && !shelf.study.ready)
    shelf.erase(before: .infinity)
    precondition(shelf.items.isEmpty)
  }
}

let shown = Shown(
  ready: study.ready, verse: study.verse(on: now)?.ref, translation: study.translation,
  marked: Dictionary(uniqueKeysWithValues: study.marked.map { (String($0.key), $0.value) }), place: study.place?.name,
  finished: study.plan?.finished(on: now), next: study.plan?.next, ended: study.plan?.ended,
  prayers: study.prayers, said: study.prayers.map { $0.said(now: now) }, prayed: study.prayers.map { $0.prayed(on: now) },
  items: try given.items.map { String(data: try JSONEncoder().encode($0), encoding: .utf8)! },
  id: noteId(at: now),
  thinned: thinned((0..<1300).map { Float($0 % 2 == 0 ? -30.4 : -160) } + [.nan, -.infinity])
)
FileHandle.standardOutput.write(try JSONEncoder().encode(shown))
