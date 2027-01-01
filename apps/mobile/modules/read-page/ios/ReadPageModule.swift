import ExpoModulesCore

public class ReadPageModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ReadPage")

    AsyncFunction("read") { (uri: URL, names: [String]) async throws -> [String: Any] in
      let page = try await Reading.read(uri, names: names)
      return [
        "lines": page.lines.map(\.asDictionary),
        "paragraphs": page.paragraphs?.map(\.asDictionary) as Any,
      ]
    }
  }
}
