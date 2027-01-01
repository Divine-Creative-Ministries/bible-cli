import Foundation
import ImageIO
import Vision

struct Piece {
  let text: String
  /// 0 to 1 from the top left. Vision counts from the bottom.
  let box: CGRect
  var title: Bool?

  init(_ text: String, _ vision: CGRect, title: Bool? = nil) {
    self.text = text
    self.box = CGRect(x: vision.minX, y: 1 - vision.maxY, width: vision.width, height: vision.height)
    self.title = title
  }

  var asDictionary: [String: Any] {
    var all: [String: Any] = ["text": text, "x": box.minX, "y": box.minY, "w": box.width, "h": box.height]
    if let title { all["title"] = title }
    return all
  }
}

struct Page {
  let lines: [Piece]
  let paragraphs: [Piece]?
}

/// Vision on this phone: the document reader where there is one, and plain lines everywhere else.
enum Reading {
  static func read(_ url: URL, names: [String]) async throws -> Page {
    if #available(iOS 26.0, *), let page = try? await document(url, names: names), !page.lines.isEmpty { return page }
    return try await lines(url, names: names)
  }

  @available(iOS 26.0, *)
  private static func document(_ url: URL, names: [String]) async throws -> Page {
    var request = RecognizeDocumentsRequest()
    request.textRecognitionOptions.useLanguageCorrection = true
    request.textRecognitionOptions.customWords = names
    request.barcodeDetectionOptions.enabled = false
    guard let document = try await request.perform(on: url, orientation: turned(url)).first?.document else { return Page(lines: [], paragraphs: []) }
    let title = document.title?.transcript
    return Page(
      lines: document.text.lines.map { Piece($0.transcript, $0.boundingBox.cgRect) },
      paragraphs: document.paragraphs.map { Piece($0.transcript, $0.boundingRegion.boundingBox.cgRect, title: $0.transcript == title) }
    )
  }

  private static func lines(_ url: URL, names: [String]) async throws -> Page {
    try await withCheckedThrowingContinuation { go in
      // Vision works on the thread that asks, and it can take a second
      DispatchQueue.global(qos: .userInitiated).async {
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = true
        request.customWords = names
        do {
          try VNImageRequestHandler(url: url, orientation: turned(url)).perform([request])
          let found = (request.results ?? []).compactMap { line in line.topCandidates(1).first.map { Piece($0.string, line.boundingBox) } }
          go.resume(returning: Page(lines: found, paragraphs: nil))
        } catch {
          go.resume(throwing: error)
        }
      }
    }
  }

  /// Which way up it was taken, as the camera wrote it in the file.
  private static func turned(_ url: URL) -> CGImagePropertyOrientation {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
      let about = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
      let way = about[kCGImagePropertyOrientation] as? UInt32
    else { return .up }
    return CGImagePropertyOrientation(rawValue: way) ?? .up
  }
}
