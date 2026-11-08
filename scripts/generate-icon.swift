import Cocoa

let fm = FileManager.default
let root = URL(fileURLWithPath: fm.currentDirectoryPath)
let assetsDir = root.appendingPathComponent("assets")
let iconsetDir = assetsDir.appendingPathComponent("AppIcon.iconset")

try? fm.removeItem(at: iconsetDir)
try fm.createDirectory(at: iconsetDir, withIntermediateDirectories: true)

func drawIcon(size: CGFloat) -> NSBitmapImageRep {
    let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: Int(size),
        pixelsHigh: Int(size),
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .deviceRGB,
        bytesPerRow: 0,
        bitsPerPixel: 0
    )!
    rep.size = NSSize(width: size, height: size)

    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    guard let ctx = NSGraphicsContext.current?.cgContext else {
        NSGraphicsContext.restoreGraphicsState()
        return rep
    }

    ctx.setAllowsAntialiasing(true)
    ctx.setShouldAntialias(true)

    let pad = size * 0.065
    let box = CGRect(x: pad, y: pad, width: size - pad * 2, height: size - pad * 2)
    let corner = box.width * 0.235

    // 1. Base Squircle with Deep Obsidian-Sapphire Gradient
    let bgPath = NSBezierPath(roundedRect: box, xRadius: corner, yRadius: corner)
    bgPath.addClip()

    let colorSpace = CGColorSpaceCreateDeviceRGB()
    let bgColors = [
        CGColor(red: 0.04, green: 0.07, blue: 0.14, alpha: 1.0),
        CGColor(red: 0.06, green: 0.12, blue: 0.22, alpha: 1.0),
        CGColor(red: 0.04, green: 0.18, blue: 0.24, alpha: 1.0)
    ] as CFArray
    let bgLocations: [CGFloat] = [0.0, 0.55, 1.0]
    if let bgGrad = CGGradient(colorsSpace: colorSpace, colors: bgColors, locations: bgLocations) {
        ctx.drawLinearGradient(
            bgGrad,
            start: CGPoint(x: box.minX, y: box.maxY),
            end: CGPoint(x: box.maxX, y: box.minY),
            options: []
        )
    }

    // 2. Ambient Emerald & Amber Glows inside Squircle
    if let glowGrad = CGGradient(
        colorsSpace: colorSpace,
        colors: [
            CGColor(red: 0.08, green: 0.72, blue: 0.65, alpha: 0.36),
            CGColor(red: 0.08, green: 0.72, blue: 0.65, alpha: 0.0)
        ] as CFArray,
        locations: [0.0, 1.0]
    ) {
        ctx.drawRadialGradient(
            glowGrad,
            startCenter: CGPoint(x: size * 0.32, y: size * 0.72),
            startRadius: 0,
            endCenter: CGPoint(x: size * 0.32, y: size * 0.72),
            endRadius: size * 0.48,
            options: []
        )
    }

    if let warmGlow = CGGradient(
        colorsSpace: colorSpace,
        colors: [
            CGColor(red: 0.96, green: 0.62, blue: 0.04, alpha: 0.28),
            CGColor(red: 0.96, green: 0.62, blue: 0.04, alpha: 0.0)
        ] as CFArray,
        locations: [0.0, 1.0]
    ) {
        ctx.drawRadialGradient(
            warmGlow,
            startCenter: CGPoint(x: size * 0.74, y: size * 0.28),
            startRadius: 0,
            endCenter: CGPoint(x: size * 0.74, y: size * 0.28),
            endRadius: size * 0.44,
            options: []
        )
    }

    // 3. Outer Hexagonal Treasure Vault Shield
    let cx = size * 0.5
    let cy = size * 0.5
    let r = size * 0.305
    let hexPath = NSBezierPath()
    for i in 0..<6 {
        let angle = CGFloat(i) * (.pi / 3.0) + (.pi / 6.0)
        let px = cx + r * cos(angle)
        let py = cy + r * sin(angle)
        if i == 0 {
            hexPath.move(to: NSPoint(x: px, y: py))
        } else {
            hexPath.line(to: NSPoint(x: px, y: py))
        }
    }
    hexPath.close()

    ctx.saveGState()
    NSColor(calibratedRed: 0.05, green: 0.11, blue: 0.20, alpha: 0.82).setFill()
    hexPath.fill()
    ctx.restoreGState()

    hexPath.lineWidth = max(1.5, size * 0.022)
    NSColor(calibratedRed: 0.16, green: 0.82, blue: 0.72, alpha: 0.85).setStroke()
    hexPath.stroke()

    // 4. Stacked Smart Card Layer (Top-Left Emerald Card + Bottom-Right Amber Card)
    let cardW = size * 0.34
    let cardH = size * 0.22
    let cardR = size * 0.038

    // Back card (Taobao Amber-Gold)
    let backCardRect = NSRect(x: cx - cardW * 0.36, y: cy - cardH * 0.68, width: cardW, height: cardH)
    let backCard = NSBezierPath(roundedRect: backCardRect, xRadius: cardR, yRadius: cardR)
    NSColor(calibratedRed: 0.96, green: 0.62, blue: 0.05, alpha: 0.88).setFill()
    backCard.fill()

    // Front card (Xianyu Emerald-Cyan)
    let frontCardRect = NSRect(x: cx - cardW * 0.64, y: cy - cardH * 0.22, width: cardW, height: cardH)
    let frontCard = NSBezierPath(roundedRect: frontCardRect, xRadius: cardR, yRadius: cardR)
    NSColor(calibratedRed: 0.06, green: 0.73, blue: 0.56, alpha: 0.95).setFill()
    frontCard.fill()
    frontCard.lineWidth = max(1.0, size * 0.012)
    NSColor(calibratedWhite: 1.0, alpha: 0.55).setStroke()
    frontCard.stroke()

    // Chip slot lines on front card
    let chipRect = NSRect(
        x: frontCardRect.minX + cardW * 0.14,
        y: frontCardRect.minY + cardH * 0.52,
        width: cardW * 0.38,
        height: max(1.5, size * 0.022)
    )
    NSColor(calibratedWhite: 1.0, alpha: 0.88).setFill()
    NSBezierPath(roundedRect: chipRect, xRadius: size * 0.01, yRadius: size * 0.01).fill()

    // 5. Center Lightning Bolt (Instant Auto-Consign)
    let bolt = NSBezierPath()
    bolt.move(to: NSPoint(x: cx + size * 0.055, y: cy + size * 0.21))
    bolt.line(to: NSPoint(x: cx - size * 0.095, y: cy + size * 0.01))
    bolt.line(to: NSPoint(x: cx + size * 0.010, y: cy + size * 0.01))
    bolt.line(to: NSPoint(x: cx - size * 0.055, y: cy - size * 0.21))
    bolt.line(to: NSPoint(x: cx + size * 0.105, y: cy - size * 0.005))
    bolt.line(to: NSPoint(x: cx - size * 0.005, y: cy - size * 0.005))
    bolt.close()

    NSColor(calibratedRed: 1.0, green: 0.96, blue: 0.82, alpha: 1.0).setFill()
    bolt.fill()
    bolt.lineWidth = max(1.0, size * 0.012)
    NSColor(calibratedRed: 0.98, green: 0.75, blue: 0.14, alpha: 0.95).setStroke()
    bolt.stroke()

    // 6. Outer Squircle Specular Rim
    let rimPath = NSBezierPath(roundedRect: box.insetBy(dx: size * 0.008, dy: size * 0.008), xRadius: corner, yRadius: corner)
    rimPath.lineWidth = max(1.0, size * 0.016)
    NSColor(calibratedRed: 0.35, green: 0.92, blue: 0.84, alpha: 0.38).setStroke()
    rimPath.stroke()

    NSGraphicsContext.restoreGraphicsState()
    return rep
}

let specs: [(String, CGFloat)] = [
    ("icon_16x16.png", 16),
    ("icon_16x16@2x.png", 32),
    ("icon_32x32.png", 32),
    ("icon_32x32@2x.png", 64),
    ("icon_128x128.png", 128),
    ("icon_128x128@2x.png", 256),
    ("icon_256x256.png", 256),
    ("icon_256x256@2x.png", 512),
    ("icon_512x512.png", 512),
    ("icon_512x512@2x.png", 1024)
]

for (name, dim) in specs {
    let rep = drawIcon(size: dim)
    if let png = rep.representation(using: .png, properties: [:]) {
        try png.write(to: iconsetDir.appendingPathComponent(name))
    }
}

let proc = Process()
proc.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
proc.arguments = ["-c", "icns", iconsetDir.path, "-o", assetsDir.appendingPathComponent("AppIcon.icns").path]
try proc.run()
proc.waitUntilExit()
try? fm.removeItem(at: iconsetDir)
print("Generated assets/AppIcon.icns (exit: \(proc.terminationStatus))")
