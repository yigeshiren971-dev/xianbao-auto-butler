import Cocoa
import WebKit

class AppDelegate: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandler {
    var window: NSWindow!
    var webView: WKWebView!

    func applicationDidFinishLaunching(_ notification: Notification) {
        setupMainMenu()

        let rect = NSRect(x: 0, y: 0, width: 1240, height: 800)
        window = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "闲宝自动管家"
        window.minSize = NSSize(width: 900, height: 600)
        window.center()

        let config = WKWebViewConfiguration()
        config.preferences.setValue(true, forKey: "developerExtrasEnabled")
        let contentController = WKUserContentController()
        contentController.add(self, name: "xianbaoBridge")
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
                    body: opts.body || ''
                });
            });
        };
        """
        let userScript = WKUserScript(source: bridgeJs, injectionTime: .atDocumentStart, forMainFrameOnly: false)
        contentController.addUserScript(userScript)
        config.userContentController = contentController

        webView = WKWebView(frame: rect, configuration: config)
        webView.uiDelegate = self
        webView.navigationDelegate = self
        webView.autoresizingMask = [.width, .height]

        window.contentView = webView
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)

        if let htmlPath = Bundle.main.path(forResource: "index", ofType: "html") {
            let url = URL(fileURLWithPath: htmlPath)
            webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        }
    }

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

        var request = URLRequest(url: url)
        request.httpMethod = method
        request.httpShouldHandleCookies = false
        for (k, v) in headers {
            request.setValue(v, forHTTPHeaderField: k)
        }
        if !bodyStr.isEmpty && method != "GET" && method != "HEAD" {
            request.httpBody = bodyStr.data(using: .utf8)
        }

        URLSession.shared.dataTask(with: request) { [weak self] data, response, error in
            let httpResp = response as? HTTPURLResponse
            let status = httpResp?.statusCode ?? 0
            let text = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            var setCookies: [String] = []
            if let headerFields = httpResp?.allHeaderFields {
                for (k, v) in headerFields {
                    if String(describing: k).lowercased() == "set-cookie" {
                        setCookies.append(String(describing: v))
                    }
                }
            }
            let payload: [String: Any] = [
                "ok": (status >= 200 && status < 400 && error == nil),
                "status": status,
                "text": text,
                "setCookies": setCookies
            ]
            if let jsonData = try? JSONSerialization.data(withJSONObject: payload),
               let jsonStr = String(data: jsonData, encoding: .utf8) {
                DispatchQueue.main.async {
                    let js = "if(window.__XIANBAO_PENDING_REQ__ && window.__XIANBAO_PENDING_REQ__['\(reqId)']){window.__XIANBAO_PENDING_REQ__['\(reqId)'](\(jsonStr));delete window.__XIANBAO_PENDING_REQ__['\(reqId)'];}"
                    self?.webView.evaluateJavaScript(js, completionHandler: nil)
                }
            }
        }.resume()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        return true
    }

    private func setupMainMenu() {
        let mainMenu = NSMenu()

        // App Menu
        let appMenuItem = NSMenuItem()
        mainMenu.addItem(appMenuItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "关于 闲宝自动管家", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(NSMenuItem.separator())
        appMenu.addItem(withTitle: "退出 闲宝自动管家", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appMenuItem.submenu = appMenu

        // Edit Menu (enables Cmd+C / Cmd+V / Cmd+A inside WKWebView)
        let editMenuItem = NSMenuItem()
        mainMenu.addItem(editMenuItem)
        let editMenu = NSMenu(title: "编辑")
        editMenu.addItem(withTitle: "撤销", action: Selector(("undo:")), keyEquivalent: "z")
        editMenu.addItem(withTitle: "重做", action: Selector(("redo:")), keyEquivalent: "Z")
        editMenu.addItem(NSMenuItem.separator())
        editMenu.addItem(withTitle: "剪切", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "拷贝", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "粘贴", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "全选", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editMenuItem.submenu = editMenu

        NSApp.mainMenu = mainMenu
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
