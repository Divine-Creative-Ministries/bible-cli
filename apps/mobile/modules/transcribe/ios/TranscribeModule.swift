import ExpoModulesCore

public class TranscribeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("Transcribe")

    AsyncFunction("ready") { () async -> String in
      await Hearing.ready()
    }

    AsyncFunction("write") { (uri: URL, hints: [String]) async throws -> String in
      do {
        return try await Hearing.write(uri, hints: hints)
      } catch HearingError.never {
        throw Exception(name: "Never", description: "This phone can't turn speech into words.", code: "ERR_NEVER")
      } catch HearingError.notNow(let why) {
        throw Exception(name: "NotNow", description: why, code: "ERR_NOT_NOW")
      }
    }
  }
}
