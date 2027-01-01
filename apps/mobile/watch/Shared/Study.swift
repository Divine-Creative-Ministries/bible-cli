import Foundation

/// What the iPhone gives the watch: enough of your study for two weeks without
/// it. `src/watch/pack.ts` writes this, so the names have to be the same there.
struct Study: Codable, Equatable {
  struct Verse: Codable, Equatable {
    /// "2026-12-28"
    var day: String
    var ref: String
    var text: String
    var start: Int
    var end: Int
  }
  struct Line: Codable, Equatable {
    /// "5", "5–6" where a translation runs two together, or nothing for a psalm's title
    var n: String
    var text: String
  }
  struct Chapter: Codable, Equatable {
    var name: String
    var verses: [Line]
    /// which one it is: 43003 is John 3
    var at: Int
  }
  struct Portion: Codable, Equatable {
    var day: Int
    /// "John 12", "Genesis 4–6"
    var label: String
    /// nothing for a day too far ahead to have come along
    var chapters: [Chapter]?
  }
  struct Plan: Codable, Equatable {
    var id: String
    var name: String
    var days: Int
    var portions: [Portion]
    /// where the plan stood at the first portion, where it stands, how far a day goes, and where it ends
    var from: Int
    var cursor: Int
    var pace: Int
    var length: Int
    /// when a day of it was last finished (0 when that can't be taken back), and where it stood before
    var doneAt: Double
    var doneFrom: Int
  }
  struct Prayer: Codable, Equatable, Identifiable {
    var id: String
    var title: String
    var words: String
    /// how many days it's been prayed, the first of them, and the last two with the latest first
    var times: Int
    var first: String?
    var recent: [String]
  }
  /// A kind of highlight: its color, what it stands for, and its notch, since color alone isn't enough.
  struct Kind: Codable, Equatable, Identifiable {
    var key: String
    var label: String
    /// "#f4b13e" by itself, and "#6a4a16" behind words
    var color: String
    var behind: String
    /// which way its notch leans, 0 to 8: where its color is on the fan
    var lean: Int
    /// one of the ones to pick from
    var front: Bool
    var id: String { key }
    /// the notch as a letter of Plot Mono, for beside a verse number
    var ray: String { String(Character(UnicodeScalar(0xe010 + UInt32(min(8, max(0, lean))))!)) }
  }

  /// false until the app on the iPhone has been set up
  var ready: Bool
  var verses: [Verse]
  var plan: Plan?
  /// whose words you read on the iPhone, "WEB", and who reads aloud there
  var translation: String?
  var voice: String?
  var prayers: [Prayer]
  var kinds: [Kind]?
  /// what you've highlighted, by the kind: the first verse and the last, the first and the last...
  var marks: [String: [Int]]?
  /// where you stopped listening on the iPhone
  var place: Place?

  static let nothing = Study(ready: false, verses: [], plan: nil, prayers: [])
}

/// Where you stopped listening, on whichever of the two it was.
struct Place: Codable, Equatable {
  /// the verse's id
  var verse: Int
  /// "John 3"
  var name: String
  /// seconds into the chapter, in this voice
  var time: Double
  var voice: String
  /// when that was
  var at: Double
}

/// Something done on the watch that the iPhone still has to hear about. It's kept
/// here until the iPhone says it has it, so nothing depends on the two being near
/// each other. `src/watch/heard.ts` reads these.
struct Item: Codable, Equatable, Identifiable {
  enum Kind: String, Codable { case voice, text, mark, heard, prayed, read }
  /// a recording's is also its note's, so however often it's sent there's one note
  var id: String
  var kind: Kind
  /// milliseconds, like everywhere else in the study
  var at: Double

  // a recording, or a note Siri wrote down. A highlight and a chapter you heard have verses too
  var prayer: Bool?
  var start: Int?
  var end: Int?
  /// how long it is, or how long you listened
  var seconds: Double?
  /// how loud it was from start to end, in decibels
  var levels: [Int]?
  var text: String?

  /// what it's highlighted with now, or nothing when that was taken off
  var color: String?

  // where you stopped listening
  var time: Double?
  var voice: String?

  // a prayer you prayed, or didn't after all
  var note: String?
  var day: String?
  var on: Bool?

  // a day of a plan, read or taken back. A recording made on one has the first two as well
  var plan: String?
  var planDay: Int?
  var before: Int?
  var after: Int?
}

extension Date {
  /// whole ones: a study's dates are counts of them
  var milliseconds: Double { (timeIntervalSince1970 * 1000).rounded() }
}

enum Day {
  /// The day it is where you are, the way the study writes days.
  static func of(_ date: Date, _ calendar: Calendar = .current) -> String {
    var gregorian = Calendar(identifier: .gregorian)
    gregorian.timeZone = calendar.timeZone
    let d = gregorian.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", d.year!, d.month!, d.day!)
  }
  static func date(_ day: String) -> Date? {
    let parts = day.split(separator: "-").compactMap { Int($0) }
    guard parts.count == 3 else { return nil }
    return Calendar(identifier: .gregorian).date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2]))
  }
  /// "December 3", and the year when it was another one
  static func said(_ day: String, now: Date) -> String {
    guard let date = date(day) else { return day }
    let f = DateFormatter()
    f.locale = Locale(identifier: "en_US")
    f.dateFormat = day.prefix(4) == of(now).prefix(4) ? "MMMM d" : "MMMM d, yyyy"
    return f.string(from: date)
  }
}

extension Study {
  /// The study with what was done on the watch since the iPhone last wrote it.
  func with(_ items: [Item]) -> Study {
    var now = self
    for item in items.sorted(by: { $0.at < $1.at }) {
      switch item.kind {
      case .voice, .text, .heard: break
      case .mark:
        guard let start = item.start, let end = item.end, end >= start else { break }
        now.mark(start...end, item.color)
      case .prayed:
        guard let day = item.day, let on = item.on, let i = now.prayers.firstIndex(where: { $0.id == item.note }) else { break }
        now.prayers[i].mark(day, on)
      case .read:
        guard var plan = now.plan, plan.id == item.plan, let before = item.before, let after = item.after else { break }
        // the iPhone may have heard this one already, or gone further by itself
        guard plan.cursor == before || (after > before && after > plan.cursor) else { break }
        plan.cursor = after
        plan.doneAt = after > before ? item.at : 0
        plan.doneFrom = after > before ? before : after
        now.plan = plan
      }
    }
    return now
  }

  /// Gives these verses this color, or takes theirs off. What was around them keeps its own.
  mutating func mark(_ verses: ClosedRange<Int>, _ color: String?) {
    var left: [String: [Int]] = [:]
    for (key, ends) in marks ?? [:] {
      for i in stride(from: 0, to: ends.count - 1, by: 2) {
        let (a, z) = (ends[i], ends[i + 1])
        if a < verses.lowerBound { left[key, default: []] += [a, min(z, verses.lowerBound - 1)] }
        if a > verses.upperBound || z < verses.lowerBound {
          if a > verses.upperBound { left[key, default: []] += [a, z] }
        } else if z > verses.upperBound { left[key, default: []] += [verses.upperBound + 1, z] }
      }
    }
    if let color { left[color, default: []] += [verses.lowerBound, verses.upperBound] }
    marks = left
  }
  /// Which kind each highlighted verse has.
  var marked: [Int: String] {
    var out: [Int: String] = [:]
    for (key, ends) in marks ?? [:] {
      for i in stride(from: 0, to: ends.count - 1, by: 2) where ends[i + 1] - ends[i] < 200 { for v in ends[i]...max(ends[i], ends[i + 1]) { out[v] = key } }
    }
    return out
  }

  func verse(on date: Date) -> Verse? {
    let day = Day.of(date)
    return verses.first { $0.day == day }
  }
}

extension Study.Plan {
  /// The day finished today, which can still be taken back.
  func finished(on date: Date) -> Study.Portion? {
    guard doneAt > 0, Day.of(Date(timeIntervalSince1970: doneAt / 1000)) == Day.of(date) else { return nil }
    return portion(at: doneFrom)
  }
  /// What's next, or nothing at the end of the plan or of what came along.
  var next: Study.Portion? { cursor < length ? portion(at: cursor) : nil }
  var ended: Bool { cursor >= length }

  private func portion(at place: Int) -> Study.Portion? {
    let i = (place - from) / max(1, pace)
    return place >= from && portions.indices.contains(i) ? portions[i] : nil
  }
}

extension Study.Prayer {
  func prayed(on date: Date) -> Bool { recent.contains(Day.of(date)) }

  mutating func mark(_ day: String, _ on: Bool) {
    if on, !recent.contains(day) {
      recent.insert(day, at: 0)
      times += 1
      first = first ?? day
    } else if !on, recent.contains(day) {
      recent.removeAll { $0 == day }
      times = max(0, times - 1)
      if times == 0 { first = nil }
    }
  }

  /// "Prayed 6 times since December 3". Nothing before the first time. The same words as on the iPhone.
  func said(now: Date) -> String? {
    guard times > 0, let first else { return nil }
    if times > 1 { return "Prayed \(times) times since \(first == Day.of(now) ? "today" : Day.said(first, now: now))" }
    return first == Day.of(now) ? "Prayed today" : "Prayed on \(Day.said(first, now: now))"
  }
}

/// Loudness as the iPhone takes it: at most this many levels, each the loudest of its stretch.
func thinned(_ levels: [Float], to most: Int = 600) -> [Int] {
  let whole = levels.map { $0.isFinite ? Int($0.rounded()) : -160 }
  guard whole.count > most else { return whole }
  return (0..<most).map { i in whole[(i * whole.count / most)..<((i + 1) * whole.count / most)].max()! }
}

/// The same kind of id the study gives its notes: when it was made, then chance.
func noteId(at date: Date = .now) -> String {
  let letters = Array("0123456789ABCDEFGHJKMNPQRSTVWXYZ")
  var time = UInt64(date.timeIntervalSince1970 * 1000)
  var id = ""
  for _ in 0..<10 {
    id = String(letters[Int(time % 32)]) + id
    time /= 32
  }
  for _ in 0..<16 { id.append(letters.randomElement()!) }
  return id
}
