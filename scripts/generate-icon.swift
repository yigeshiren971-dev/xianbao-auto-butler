import Cocoa

let fm = FileManager.default
let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
let assets = root.appendingPathComponent("assets")
let source = assets.appendingPathComponent("logo.svg")
let tmp = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
let iconset = tmp.appendingPathComponent("AppIcon.iconset")
try fm.createDirectory(at: iconset, withIntermediateDirectories: true)
defer { try? fm.removeItem(at: tmp) }

guard let logo = NSImage(contentsOf: source) else {
    throw CocoaError(.fileReadCorruptFile)
}

func png(size: Int, opaque: Bool = false) throws -> Data {
    guard let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
        colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0),
        let context = NSGraphicsContext(bitmapImageRep: rep) else {
        throw CocoaError(.fileWriteUnknown)
    }
    let rect = NSRect(x: 0, y: 0, width: size, height: size)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = context
    context.imageInterpolation = .high
    if opaque {
        NSColor(red: 1, green: 0.97, blue: 0.79, alpha: 1).setFill()
        rect.fill()
    } else {
        context.cgContext.clear(rect)
    }
    logo.draw(in: rect, from: .zero, operation: .sourceOver, fraction: 1)
    NSGraphicsContext.restoreGraphicsState()
    var output = rep
    if opaque {
        guard let rgb = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size,
            bitsPerSample: 8, samplesPerPixel: 3, hasAlpha: false, isPlanar: false,
            colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0),
            let src = rep.bitmapData, let dst = rgb.bitmapData else { throw CocoaError(.fileWriteUnknown) }
        for y in 0..<size {
            for x in 0..<size {
                let i = y * rep.bytesPerRow + x * 4
                let j = y * rgb.bytesPerRow + x * 3
                dst[j] = src[i]
                dst[j + 1] = src[i + 1]
                dst[j + 2] = src[i + 2]
            }
        }
        output = rgb
    }
    guard let data = output.representation(using: .png, properties: [:]) else {
        throw CocoaError(.fileWriteUnknown)
    }
    return data
}

for pointSize in [16, 32, 128, 256, 512] {
    for scale in [1, 2] {
        let suffix = scale == 2 ? "@2x" : ""
        try png(size: pointSize * scale).write(to: iconset.appendingPathComponent("icon_\(pointSize)x\(pointSize)\(suffix).png"))
    }
}

let iconutil = Process()
iconutil.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
iconutil.arguments = ["-c", "icns", iconset.path, "-o", assets.appendingPathComponent("AppIcon.icns").path]
try iconutil.run()
iconutil.waitUntilExit()
guard iconutil.terminationStatus == 0 else { throw CocoaError(.fileWriteUnknown) }

extension Data {
    mutating func appendLE<T: FixedWidthInteger>(_ value: T) {
        var bytes = value.littleEndian
        Swift.withUnsafeBytes(of: &bytes) { append(contentsOf: $0) }
    }
}

let sizes = [16, 24, 32, 48, 64, 128, 256]
var ico = Data()
ico.appendLE(UInt16(0))
ico.appendLE(UInt16(1))
ico.appendLE(UInt16(sizes.count))
var offset = 6 + 16 * sizes.count
var images = Data()
for size in sizes {
    let bytes = try png(size: size)
    let dim = UInt8(size == 256 ? 0 : size)
    ico.append(contentsOf: [dim, dim, 0, 0])
    ico.appendLE(UInt16(1))
    ico.appendLE(UInt16(32))
    ico.appendLE(UInt32(bytes.count))
    ico.appendLE(UInt32(offset))
    offset += bytes.count
    images.append(bytes)
}
ico.append(images)
try ico.write(to: assets.appendingPathComponent("AppIcon.ico"))

for (density, size) in [("mdpi", 48), ("hdpi", 72), ("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)] {
    let directory = root.appendingPathComponent("platforms/android/apktool-src/res/mipmap-\(density)")
    try fm.createDirectory(at: directory, withIntermediateDirectories: true)
    try png(size: size).write(to: directory.appendingPathComponent("app_icon.png"))
}

let ios = assets.appendingPathComponent("ios-icons")
try fm.createDirectory(at: ios, withIntermediateDirectories: true)
for (name, size) in [("AppIcon@2x", 120), ("AppIcon@3x", 180), ("AppIconPad@2x", 152), ("AppIconPadPro@2x", 167), ("AppIconMarketing", 1024)] {
    try png(size: size, opaque: true).write(to: ios.appendingPathComponent("\(name).png"))
}
