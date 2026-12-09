// Draws the mark of docs/logo.svg (the L, the square and the pill) full-bleed for the iOS app icon:
//   swift ios/tools/make-app-icon.swift ios/App/App/Assets.xcassets/AppIcon.appiconset
import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

func color(_ rgb: UInt32, _ alpha: CGFloat = 1) -> CGColor {
    CGColor(srgbRed: CGFloat((rgb >> 16) & 0xFF) / 255, green: CGFloat((rgb >> 8) & 0xFF) / 255, blue: CGFloat(rgb & 0xFF) / 255, alpha: alpha)
}

func render(background: UInt32?, mark: UInt32, to path: String) {
    let size = 1024
    let context = CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0,
                            space: CGColorSpace(name: CGColorSpace.sRGB)!,
                            bitmapInfo: (background == nil ? CGImageAlphaInfo.premultipliedLast : CGImageAlphaInfo.noneSkipLast).rawValue)!
    if let background {
        context.setFillColor(color(background))
        context.fill(CGRect(x: 0, y: 0, width: size, height: size))
    }
    // SVG space: y down, the logo's 120-unit tile (4...124) becomes the whole icon.
    context.translateBy(x: 0, y: CGFloat(size))
    context.scaleBy(x: CGFloat(size) / 120, y: -CGFloat(size) / 120)
    context.translateBy(x: -4, y: -4 + 3)

    let l = CGMutablePath()
    l.move(to: CGPoint(x: 36, y: 34))
    l.addArc(center: CGPoint(x: 44, y: 34), radius: 8, startAngle: .pi, endAngle: 0, clockwise: false)
    l.addLine(to: CGPoint(x: 52, y: 80))
    l.addLine(to: CGPoint(x: 92, y: 80))
    l.addArc(center: CGPoint(x: 92, y: 88), radius: 8, startAngle: -.pi / 2, endAngle: .pi / 2, clockwise: false)
    l.addLine(to: CGPoint(x: 44, y: 96))
    l.addArc(center: CGPoint(x: 44, y: 88), radius: 8, startAngle: .pi / 2, endAngle: .pi, clockwise: false)
    l.closeSubpath()
    context.setFillColor(color(mark))
    context.addPath(l)
    context.fillPath()

    context.setFillColor(color(mark, 0.92))
    context.addPath(CGPath(roundedRect: CGRect(x: 62, y: 26, width: 30, height: 30), cornerWidth: 8, cornerHeight: 8, transform: nil))
    context.fillPath()
    context.setFillColor(color(mark, 0.45))
    context.addPath(CGPath(roundedRect: CGRect(x: 62, y: 61, width: 30, height: 11), cornerWidth: 5.5, cornerHeight: 5.5, transform: nil))
    context.fillPath()

    let destination = CGImageDestinationCreateWithURL(URL(fileURLWithPath: path) as CFURL, UTType.png.identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(destination, context.makeImage()!, nil)
    CGImageDestinationFinalize(destination)
}

let out = CommandLine.arguments[1]
// --color-accent on --color-bg (src/styles/app.css), light and dark; white on black for the system to tint.
render(background: 0xFBFAF9, mark: 0xE24A3F, to: out + "/AppIcon-light.png")
render(background: 0x0F0D0C, mark: 0xEF6856, to: out + "/AppIcon-dark.png")
render(background: 0x000000, mark: 0xFFFFFF, to: out + "/AppIcon-tinted.png")
