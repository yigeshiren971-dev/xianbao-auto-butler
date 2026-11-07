import SwiftUI
import WebKit

struct WorkbenchWebView: UIViewRepresentable {
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        let webView = WKWebView(frame: .zero, configuration: config)
        webView.scrollView.bounces = false
        if let path = Bundle.main.path(forResource: "index", ofType: "html") {
            let url = URL(fileURLWithPath: path)
            webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        }
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}
}

@main
struct XianBaoAutoButleriOSApp: App {
    var body: some Scene {
        WindowGroup {
            WorkbenchWebView()
                .ignoresSafeArea()
        }
    }
}
