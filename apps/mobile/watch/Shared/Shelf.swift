import Foundation

/// Where the watch keeps things. The complications run apart from the app, so
/// it's a folder both can open.
struct Shelf {
  static let group = "group.org.biblecli.app"
  let folder: URL

  init(folder: URL? = nil) {
    let files = FileManager.default
    self.folder = folder
      ?? files.containerURL(forSecurityApplicationGroupIdentifier: Shelf.group)?.appendingPathComponent("study", isDirectory: true)
      ?? files.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("study", isDirectory: true)
    try? files.createDirectory(at: self.folder, withIntermediateDirectories: true)
  }

  private func file(_ name: String) -> URL { folder.appendingPathComponent(name) }
  private func read<T: Decodable>(_ name: String, as _: T.Type) -> T? {
    (try? Data(contentsOf: file(name))).flatMap { try? JSONDecoder().decode(T.self, from: $0) }
  }

  // ------------------------------------------------- what the iPhone last sent

  var study: Study { read("study.json", as: Study.self) ?? .nothing }
  /// Takes it only when it can be read: a newer app may write what this one doesn't know.
  func keep(study data: Data) -> Bool {
    guard (try? JSONDecoder().decode(Study.self, from: data)) != nil else { return false }
    return (try? data.write(to: file("study.json"), options: .atomic)) != nil
  }

  /// Where you stopped listening on this wrist.
  var place: Place? { read("place.json", as: Place.self) }
  func keep(place: Place?) {
    if let place { try? JSONEncoder().encode(place).write(to: file("place.json"), options: .atomic) } else { try? FileManager.default.removeItem(at: file("place.json")) }
  }

  // ------------------------------------------------ what it hasn't heard about

  var items: [Item] { read("items.json", as: [Item].self) ?? [] }
  func keep(items: [Item]) throws { try JSONEncoder().encode(items).write(to: file("items.json"), options: .atomic) }

  /// The study as it stands on this wrist.
  var now: Study { study.with(items) }

  func sound(_ id: String) -> URL { file("\(id).m4a") }

  /// The iPhone has these, so they can go.
  func forget(_ ids: Set<String>) {
    let left = items.filter { !ids.contains($0.id) }
    guard left.count < items.count, (try? keep(items: left)) != nil else { return }
    for id in ids { try? FileManager.default.removeItem(at: sound(id)) }
  }

  /// Everything was deleted on the iPhone, so what's here from before then goes too.
  func erase(before at: Double) {
    try? FileManager.default.removeItem(at: file("study.json"))
    if let place, place.at <= at { keep(place: nil) }
    forget(Set(items.filter { $0.at <= at }.map(\.id)))
  }

  /// When the app starts: sound that belongs to nothing, from a recording the watch was switched off in the middle of.
  func sweep() {
    let known = Set(items.map(\.id))
    let sounds = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
    for f in sounds where f.pathExtension == "m4a" && !known.contains(f.deletingPathExtension().lastPathComponent) {
      try? FileManager.default.removeItem(at: f)
    }
  }
}
