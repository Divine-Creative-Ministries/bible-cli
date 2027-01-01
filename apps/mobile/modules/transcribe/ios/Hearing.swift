import AVFAudio
import Foundation
import Speech

/// Why there are no words. The names are what the app is told.
enum HearingError: Error {
  /// this phone can't, now or later
  case never
  /// it might work another time
  case notNow(String)
}

/// Speech to words, on the phone only. Nothing here can send the sound anywhere:
/// Apple's newer models only run on the device, and the older way is told to.
enum Hearing {
  static func ready() async -> String {
    if #available(iOS 26.0, macOS 26.0, *), await Listener.best() != nil { return "ready" }
    guard let recognizer = olderRecognizer() else { return "never" }
    guard recognizer.supportsOnDeviceRecognition else { return "never" }
    switch SFSpeechRecognizer.authorizationStatus() {
    case .authorized: return "ready"
    case .notDetermined: return "ask"
    default: return "never"
    }
  }

  static func write(_ url: URL, hints: [String]) async throws -> String {
    if #available(iOS 26.0, macOS 26.0, *), let listener = await Listener.best() {
      return try await listener.write(url, hints: hints)
    }
    return try await writeTheOlderWay(url, hints: hints)
  }

  // MARK: iOS 16 to 18

  /// The first of your languages it knows, or English.
  private static func olderRecognizer() -> SFSpeechRecognizer? {
    for language in Locale.preferredLanguages {
      if let r = SFSpeechRecognizer(locale: Locale(identifier: language)), r.supportsOnDeviceRecognition { return r }
    }
    return SFSpeechRecognizer(locale: Locale(identifier: "en-US"))
  }

  private static func writeTheOlderWay(_ url: URL, hints: [String]) async throws -> String {
    guard let recognizer = olderRecognizer(), recognizer.supportsOnDeviceRecognition else { throw HearingError.never }
    let allowed = await withCheckedContinuation { go in SFSpeechRecognizer.requestAuthorization { go.resume(returning: $0) } }
    guard allowed == .authorized else { throw HearingError.never }
    guard recognizer.isAvailable else { throw HearingError.notNow("busy") }

    let request = SFSpeechURLRecognitionRequest(url: url)
    request.requiresOnDeviceRecognition = true
    request.addsPunctuation = true
    request.shouldReportPartialResults = true
    request.taskHint = .dictation
    request.contextualStrings = hints

    var pieces = Pieces()
    var over = false
    return try await withCheckedThrowingContinuation { go in
      // the callbacks all come on the recognizer's own queue, one after another
      recognizer.recognitionTask(with: request) { result, error in
        guard !over else { return }
        if let result {
          pieces.add(result.bestTranscription.formattedString, ends: result.speechRecognitionMetadata != nil || result.isFinal)
          if result.isFinal {
            over = true
            go.resume(returning: pieces.text)
          }
        } else if let error = error as NSError? {
          over = true
          // 1110 is "no speech detected"
          if error.code == 1110 || !pieces.text.isEmpty { go.resume(returning: pieces.text) } else { go.resume(throwing: HearingError.notNow(error.localizedDescription)) }
        }
      }
    }
  }
}

/// On some versions of iOS a pause starts the words again from nothing, and on
/// others they keep growing. This puts either back together.
struct Pieces {
  private var done: [String] = []

  mutating func add(_ words: String, ends: Bool) {
    guard ends else { return }
    let words = words.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !words.isEmpty else { return }
    if words.hasPrefix(text) { done = [words] } else if done.last != words { done.append(words) }
  }

  var text: String { done.joined(separator: " ") }
}

// MARK: iOS 26

@available(iOS 26.0, macOS 26.0, *)
private enum Listener {
  /// for long recordings, on phones that can run it
  case transcriber(SpeechTranscriber)
  /// what the keyboard's microphone uses, on the others
  case dictation(DictationTranscriber)

  /// The best one this phone has, in the first of your languages it knows, or English.
  static func best() async -> Listener? {
    let languages = (Locale.preferredLanguages + ["en-US"]).map(Locale.init(identifier:))
    if SpeechTranscriber.isAvailable {
      for l in languages {
        if let known = await SpeechTranscriber.supportedLocale(equivalentTo: l) { return .transcriber(SpeechTranscriber(locale: known, preset: .transcription)) }
      }
    }
    for l in languages {
      if let known = await DictationTranscriber.supportedLocale(equivalentTo: l) { return .dictation(DictationTranscriber(locale: known, preset: .longDictation)) }
    }
    return nil
  }

  private var module: any LocaleDependentSpeechModule {
    switch self {
    case .transcriber(let t): return t
    case .dictation(let t): return t
    }
  }

  func write(_ url: URL, hints: [String]) async throws -> String {
    let modules: [any SpeechModule] = [module]
    guard await AssetInventory.status(forModules: modules) != .unsupported else { throw HearingError.never }
    do {
      // an app may hold only a few languages at once, and this one needs the one you speak
      for held in await AssetInventory.reservedLocales where !module.selectedLocales.contains(held) { _ = await AssetInventory.release(reservedLocale: held) }
      if let missing = try await AssetInventory.assetInstallationRequest(supporting: modules) { try await missing.downloadAndInstall() }

      let analyzer = SpeechAnalyzer(modules: modules)
      let context = AnalysisContext()
      context.contextualStrings = [.general: hints]
      try await analyzer.setContext(context)

      let file = try AVAudioFile(forReading: url)
      let words = Task { try await text() }
      do {
        if let end = try await analyzer.analyzeSequence(from: file) {
          try await analyzer.finalizeAndFinish(through: end)
        } else {
          await analyzer.cancelAndFinishNow()
        }
      } catch {
        // it would wait for more words for ever
        words.cancel()
        throw error
      }
      return try await words.value.trimmingCharacters(in: .whitespacesAndNewlines)
    } catch {
      throw HearingError.notNow(error.localizedDescription)
    }
  }

  private func text() async throws -> String {
    var all = ""
    switch self {
    case .transcriber(let t): for try await r in t.results { all += String(r.text.characters) }
    case .dictation(let t): for try await r in t.results where r.isFinal { all += String(r.text.characters) }
    }
    return all
  }
}
