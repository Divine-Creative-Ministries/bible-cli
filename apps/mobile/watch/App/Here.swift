import SwiftUI
import WidgetKit

/// Your study as it stands on this wrist: what the iPhone sent, and what you've
/// done here since. Everything on the screen reads this.
@MainActor
final class Here: ObservableObject {
  static let shared = Here()
  let shelf = Shelf()
  @Published private(set) var study: Study
  @Published private(set) var items: [Item]
  /// which kind of highlight each verse has
  @Published private(set) var marked: [Int: String]

  private init() {
    shelf.sweep()
    study = shelf.now
    items = shelf.items
    marked = shelf.now.marked
  }

  /// Notes the iPhone doesn't have yet, spoken or written down by Siri.
  var waiting: Int { items.filter { $0.kind == .voice || $0.kind == .text }.count }

  func reload() {
    study = shelf.now
    items = shelf.items
    marked = study.marked
    WidgetCenter.shared.reloadAllTimelines()
  }

  func add(_ item: Item) throws {
    try shelf.keep(items: shelf.items + [item])
    reload()
    Phone.shared.send()
  }

  /// A recording that's over. Its sound is already where it belongs.
  func keep(_ sound: Recorder.Sound, about: Subject) throws {
    try add(Item(
      id: sound.id, kind: .voice, at: sound.began.milliseconds,
      prayer: about.prayer, start: about.start, end: about.end, seconds: sound.seconds, levels: thinned(sound.levels),
      plan: about.plan, planDay: about.planDay
    ))
  }

  /// A note Siri wrote down.
  func keep(_ words: String, about: Subject) throws {
    try add(Item(id: noteId(), kind: .text, at: Date.now.milliseconds, prayer: about.prayer, start: about.start, end: about.end, text: words))
  }

  /// The kinds to pick from.
  var kinds: [Study.Kind] { (study.kinds ?? []).filter(\.front) }
  func kind(of verse: Int) -> Study.Kind? { marked[verse].flatMap { key in study.kinds?.first { $0.key == key } } }
  /// The one a highlight gets when you don't say which: the last one you picked here, or your first.
  var usual: Study.Kind? { kinds.first { $0.key == UserDefaults.standard.string(forKey: "kind") } ?? kinds.first }
  /// Highlights them, or takes it off.
  func mark(_ start: Int, _ end: Int, _ kind: Study.Kind?) {
    if let kind { UserDefaults.standard.set(kind.key, forKey: "kind") }
    try? add(Item(id: UUID().uuidString, kind: .mark, at: Date.now.milliseconds, start: start, end: end, color: kind?.key))
  }

  func pray(_ prayer: Study.Prayer, _ on: Bool) {
    // the day it is now, not the one the page opened on
    try? add(Item(id: UUID().uuidString, kind: .prayed, at: Date.now.milliseconds, note: prayer.id, day: Day.of(.now), on: on))
  }

  /// Done, or not done after all.
  func read(_ plan: Study.Plan, to place: Int) {
    try? add(Item(id: UUID().uuidString, kind: .read, at: Date.now.milliseconds, plan: plan.id, before: plan.cursor, after: min(place, plan.length)))
  }

  func heard(study data: Data?, kept: Set<String>, erased: Double) {
    if erased > UserDefaults.standard.double(forKey: "erased") {
      shelf.erase(before: erased)
      UserDefaults.standard.set(erased, forKey: "erased")
      Listener.shared.forget()
      Keep.shared.dropAll()
    }
    // what it has comes with what it made of it, so both go in before anything is drawn
    if let data { _ = shelf.keep(study: data) }
    shelf.forget(kept)
    reload()
    Listener.shared.suggest(voice: study.voice)
    Listener.shared.hear(of: study.place)
  }
}

/// What a recording is about: nothing, a prayer, or the verses you were on.
struct Subject: Equatable {
  var prayer = false
  /// "Isaiah 41:10", shown while you speak
  var name: String?
  var start: Int?
  var end: Int?
  var plan: String?
  var planDay: Int?

  @MainActor static func verse(_ id: Int) -> Subject { Subject(name: Library.shared.name(verse: id), start: id, end: id) }
  @MainActor static func chapter(_ spot: Spot) -> Subject {
    Subject(name: Library.shared.name(spot), start: spot.at * 1000 + 1, end: spot.at * 1000 + (Library.shared.words.lengths(spot.book)[spot.chapter - 1]))
  }
}
