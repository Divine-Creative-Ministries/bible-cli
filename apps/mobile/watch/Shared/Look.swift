import SwiftUI

/// Open Light on the wrist: gold on night, the way Greek and Hebrew look on the
/// iPhone. The numbers are the ones in src/theme/tokens.ts and packages/open-light.
enum Look {
  static let gold = Color(red: 0xf4 / 255, green: 0xb1 / 255, blue: 0x3e / 255)
  static let night = Color(red: 0x12 / 255, green: 0x13 / 255, blue: 0x1c / 255)
  static let linen = Color(red: 0xf3 / 255, green: 0xec / 255, blue: 0xdd / 255)
  static let soft = linen.opacity(0.72)
  static let card = linen.opacity(0.12)
  /// what every page stands on: night at the top, and the black of the screen's own edge below
  static var page: some View { LinearGradient(colors: [night, Color(red: 0.03, green: 0.03, blue: 0.05)], startPoint: .top, endPoint: .bottom).ignoresSafeArea() }

  /// titles and buttons
  static func heading(_ size: CGFloat, _ style: Font.TextStyle = .headline) -> Font { .custom("CompassSansMedium", size: size, relativeTo: style) }
  /// everything else you read
  static func text(_ size: CGFloat, _ style: Font.TextStyle = .body) -> Font { .custom("Figtree-Regular", size: size, relativeTo: style) }
  /// Scripture, and nothing but Scripture
  static func scripture(_ size: CGFloat) -> Font { .custom("Literata-Regular", size: size, relativeTo: .body) }
  /// references and counts
  static func mono(_ size: CGFloat, _ style: Font.TextStyle = .footnote) -> Font { .custom("PlotMonoRegular", size: size, relativeTo: style) }
}

extension Color {
  /// "#f4b13e", the way the iPhone writes the colors of your highlights
  init(hex: String) {
    let n = UInt32(hex.dropFirst(), radix: 16) ?? 0xf4b13e
    self.init(red: Double(n >> 16 & 0xff) / 255, green: Double(n >> 8 & 0xff) / 255, blue: Double(n & 0xff) / 255)
  }
}

/// The fan of 66 pages, the Old Testament on the left. It's drawn the way fan.ts
/// draws it, around the middle of the view's bottom edge.
struct Fan: Shape {
  /// how far out each page reaches, from 0 (at rest) to 1; one for each page, or nothing for all of them
  var reach: [CGFloat]?
  /// where the pages begin, as a part of the whole. The brand's own is 40 of 150.
  var hole: CGFloat = 40 / 150
  /// so they can glide from one length to the next
  var animatableData: Lengths {
    get { Lengths(all: reach ?? []) }
    set { if reach != nil { reach = newValue.all } }
  }

  static let count = 66
  private static let share = 0.6
  private static let gutter = 0.075
  static let angles: [(at: Double, wide: Double)] = {
    let half = Double.pi / 2 - gutter
    let step = { (n: Double) in half / (n - 1 + share) }
    let old = (0..<39).map { (at: Double.pi - step(39) * (Double($0) + share / 2), wide: step(39) * share) }
    let new = (0..<27).map { (at: half - step(27) * (Double($0) + share / 2), wide: step(27) * share) }
    return old + new
  }()

  func path(in rect: CGRect) -> Path {
    let r = min(rect.width / 2, rect.height)
    let middle = CGPoint(x: rect.midX, y: rect.maxY)
    let from = r * hole
    var path = Path()
    for (i, page) in Fan.angles.enumerated() {
      let long = reach.map { i < $0.count ? $0[i] : 0 } ?? 1
      guard long > 0 else { continue }
      let to = from + (r - from) * min(1, long)
      let point = { (q: CGFloat, side: Double) in
        let a = page.at + side * page.wide / 2
        return CGPoint(x: middle.x + CGFloat(cos(a)) * q, y: middle.y - CGFloat(sin(a)) * q)
      }
      path.move(to: point(from, -1))
      path.addLine(to: point(to, -1))
      path.addLine(to: point(to, 1))
      path.addLine(to: point(from, 1))
      path.closeSubpath()
    }
    return path
  }
}

/// A length for each page, which can be part of the way from one to another. One that isn't there is 0.
struct Lengths: VectorArithmetic {
  var all: [CGFloat] = []
  static let zero = Lengths()
  private static func each(_ a: Lengths, _ b: Lengths, _ how: (CGFloat, CGFloat) -> CGFloat) -> Lengths {
    Lengths(all: (0..<max(a.all.count, b.all.count)).map { how($0 < a.all.count ? a.all[$0] : 0, $0 < b.all.count ? b.all[$0] : 0) })
  }
  static func + (a: Lengths, b: Lengths) -> Lengths { each(a, b, +) }
  static func - (a: Lengths, b: Lengths) -> Lengths { each(a, b, -) }
  mutating func scale(by much: Double) { all = all.map { $0 * CGFloat(much) } }
  var magnitudeSquared: Double { all.reduce(0) { $0 + Double($1 * $1) } }
}

/// The notch in the edge of a round swatch, where its color is on the fan: notchPath() in hues.ts.
struct Notch: Shape {
  /// 0 is flat on the left, and 8 flat on the right
  var lean: Int
  func path(in box: CGRect) -> Path {
    let r = box.width / 2
    var p = Path()
    // drawn flat on the right, and turned to where it belongs
    let half = asin(0.17)
    p.move(to: CGPoint(x: 0.32 * r, y: -0.08 * r))
    p.addArc(center: .zero, radius: r, startAngle: .radians(-half), endAngle: .radians(half), clockwise: false)
    p.addLine(to: CGPoint(x: 0.32 * r, y: 0.08 * r))
    p.closeSubpath()
    return p.applying(CGAffineTransform(translationX: box.midX, y: box.midY).rotated(by: -.pi * (1 - CGFloat(lean) / 8)))
  }
}

/// The bar of light where the Testaments meet.
struct FanCursor: Shape {
  var hole: CGFloat = 40 / 150
  func path(in rect: CGRect) -> Path {
    let r = min(rect.width / 2, rect.height)
    let wide = r * 9 / 150
    return Path(CGRect(x: rect.midX - wide / 2, y: rect.maxY - r, width: wide, height: r * (1 - hole)))
  }
}
