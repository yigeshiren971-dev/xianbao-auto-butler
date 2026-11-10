import SwiftUI
import WebKit

private final class ListingRedirectBlocker: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

class IOSBridgeCoordinator: NSObject, WKScriptMessageHandler {
    weak var webView: WKWebView?

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "xianbaoBridge",
              let dict = message.body as? [String: Any],
              let reqId = dict["reqId"] as? String,
              let urlStr = dict["url"] as? String,
              let url = URL(string: urlStr) else {
            return
        }
        let method = (dict["method"] as? String) ?? "GET"
        let headers = (dict["headers"] as? [String: String]) ?? [:]
        let bodyStr = (dict["body"] as? String) ?? ""
        let publicListing = (dict["publicListing"] as? Bool) == true
        if publicListing && !(url.scheme == "https" && url.user == nil && url.password == nil && url.port == nil &&
            ["item.taobao.com", "detail.tmall.com", "mobile.yangkeduo.com", "mobile.pinduoduo.com",
             "p.pinduoduo.com", "detail.1688.com", "www.goofish.com"].contains(url.host ?? "")) {
            let js = "window.__XIANBAO_PENDING_REQ__['\(reqId)']({ok:false,status:400});delete window.__XIANBAO_PENDING_REQ__['\(reqId)'];"
            webView?.evaluateJavaScript(js, completionHandler: nil)
            return
        }

        var request = URLRequest(url: url)
        request.httpMethod = publicListing ? "GET" : method
        if publicListing { request.timeoutInterval = 8 }
        request.httpShouldHandleCookies = false
        for (k, v) in (publicListing ? ["Accept": "text/html"] : headers) {
            request.setValue(v, forHTTPHeaderField: k)
        }
        if !publicListing && !bodyStr.isEmpty && method != "GET" && method != "HEAD" {
            request.httpBody = bodyStr.data(using: .utf8)
        }

        let session = publicListing ? URLSession(configuration: .ephemeral, delegate: ListingRedirectBlocker(), delegateQueue: nil) : .shared
        session.dataTask(with: request) { [weak self] data, response, error in
            defer { if publicListing { session.finishTasksAndInvalidate() } }
            let httpResp = response as? HTTPURLResponse
            let status = httpResp?.statusCode ?? 0
            let text = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            var setCookies: [String] = []
            if !publicListing, let headerFields = httpResp?.allHeaderFields {
                var strFields: [String: String] = [:]
                for (k, v) in headerFields {
                    strFields[String(describing: k)] = String(describing: v)
                }
                let parsed = HTTPCookie.cookies(withResponseHeaderFields: strFields, for: url)
                if !parsed.isEmpty {
                    setCookies = parsed.map { "\($0.name)=\($0.value)" }
                } else {
                    for (k, v) in headerFields {
                        if String(describing: k).lowercased() == "set-cookie" {
                            setCookies.append(String(describing: v))
                        }
                    }
                }
            }
            let payload: [String: Any] = [
                "ok": (status >= 200 && status < (publicListing ? 300 : 400) && error == nil),
                "status": status,
                "location": publicListing ? httpResp?.value(forHTTPHeaderField: "Location") ?? "" : "",
                "text": text,
                "setCookies": setCookies
            ]
            if let jsonData = try? JSONSerialization.data(withJSONObject: payload),
               let jsonStr = String(data: jsonData, encoding: .utf8) {
                DispatchQueue.main.async {
                    let js = "if(window.__XIANBAO_PENDING_REQ__ && window.__XIANBAO_PENDING_REQ__['\(reqId)']){window.__XIANBAO_PENDING_REQ__['\(reqId)'](\(jsonStr));delete window.__XIANBAO_PENDING_REQ__['\(reqId)'];}"
                    self?.webView?.evaluateJavaScript(js, completionHandler: nil)
                }
            }
        }.resume()
    }
}

struct WorkbenchWebView: UIViewRepresentable {
    func makeCoordinator() -> IOSBridgeCoordinator {
        IOSBridgeCoordinator()
    }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        let contentController = WKUserContentController()
        contentController.add(context.coordinator, name: "xianbaoBridge")
        let bridgeJs = """
        window.__XIANBAO_PENDING_REQ__ = {};
        window.__XIANBAO_NATIVE_FETCH__ = function(opts) {
            return new Promise(function(resolve) {
                var reqId = 'req_' + Date.now() + '_' + Math.random().toString(36).slice(2);
                window.__XIANBAO_PENDING_REQ__[reqId] = resolve;
                window.webkit.messageHandlers.xianbaoBridge.postMessage({
                    reqId: reqId,
                    url: opts.url || '',
                    method: opts.method || 'GET',
                    headers: opts.headers || {},
                    body: opts.body || '',
                    publicListing: opts.publicListing === true
                });
            });
        };
        """
        contentController.addUserScript(WKUserScript(source: bridgeJs, injectionTime: .atDocumentStart, forMainFrameOnly: false))
        config.userContentController = contentController
        let webView = WKWebView(frame: .zero, configuration: config)
        context.coordinator.webView = webView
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
