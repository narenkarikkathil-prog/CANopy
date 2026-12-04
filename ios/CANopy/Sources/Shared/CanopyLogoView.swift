import SwiftUI

struct CanopyLogoView: View {
    var size: CGFloat = 88

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: size * 0.28, style: .continuous)
                .fill(Color(red: 0.165, green: 0.141, blue: 0.125)) // #2A2420
                .frame(width: size, height: size)
                .shadow(color: Color.black.opacity(0.18), radius: 14, y: 6)

            Canvas { context, canvasSize in
                let scale = canvasSize.width / 32.0
                context.scaleBy(x: scale, y: scale)

                // Warm tan canopy leaf
                var leaf = Path()
                leaf.move(to: CGPoint(x: 7, y: 21))
                leaf.addCurve(
                    to: CGPoint(x: 25, y: 8),
                    control1: CGPoint(x: 7, y: 13),
                    control2: CGPoint(x: 13, y: 8)
                )
                leaf.addCurve(
                    to: CGPoint(x: 12, y: 21),
                    control1: CGPoint(x: 25, y: 16),
                    control2: CGPoint(x: 20, y: 21)
                )
                leaf.closeSubpath()
                context.fill(leaf, with: .color(Color(red: 0.737, green: 0.604, blue: 0.439))) // #BC9A70

                // Gauge hub dot
                let dotRect = CGRect(x: 13, y: 15, width: 6, height: 6)
                context.fill(Path(ellipseIn: dotRect), with: .color(.white))

                // Gauge needle
                var needle = Path()
                needle.move(to: CGPoint(x: 16, y: 18))
                needle.addLine(to: CGPoint(x: 21.5, y: 12.5))
                context.stroke(
                    needle,
                    with: .color(.white),
                    style: StrokeStyle(lineWidth: 2.2, lineCap: .round)
                )
            }
            .frame(width: size, height: size)
        }
        .accessibilityHidden(true)
    }
}
