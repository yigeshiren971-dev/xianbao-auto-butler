import Cocoa
import WebKit

class RedirectCookieCollector: NSObject, URLSessionTaskDelegate {
    var collectedCookies: [String] = []
    private let lock = NSLock()

    func harvestCookies(from response: HTTPURLResponse?, url: URL?) {
        guard let httpResp = response else { return }
        let targetUrl = url ?? httpResp.url ?? URL(string: "https://passport.goofish.com/")!
        var stringHeaders: [String: String] = [:]
        for (k, v) in httpResp.allHeaderFields {
            stringHeaders[String(describing: k)] = String(describing: v)
        }
        let parsed = HTTPCookie.cookies(withResponseHeaderFields: stringHeaders, for: targetUrl)
        lock.lock()
        if !parsed.isEmpty {
            for c in parsed {
                collectedCookies.append("\(c.name)=\(c.value)")
            }
        } else {
            for (k, v) in httpResp.allHeaderFields {
                if String(describing: k).lowercased() == "set-cookie" {
                    collectedCookies.append(String(describing: v))
                }
            }
        }
        lock.unlock()
    }

    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        harvestCookies(from: response, url: task.originalRequest?.url)
        var nextReq = request
        nextReq.httpShouldHandleCookies = false
        lock.lock()
        let merged = collectedCookies.joined(separator: "; ")
        lock.unlock()
        if !merged.isEmpty {
            if let existing = nextReq.value(forHTTPHeaderField: "Cookie"), !existing.isEmpty {
                nextReq.setValue("\(existing); \(merged)", forHTTPHeaderField: "Cookie")
            } else {
                nextReq.setValue(merged, forHTTPHeaderField: "Cookie")
            }
        }
        completionHandler(nextReq)
    }
}

class AppDelegate: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandler, NSWindowDelegate {
    var window: NSWindow!
    var webView: WKWebView!
    var authWindow: NSWindow?
    var authWebView: WKWebView?
    var authTimer: Timer?
    var pendingAuthReqId: String?
    var pendingAuthPlatform: String = "xianyu"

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
        contentController.add(self, name: "xianbaoAuthWindow")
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
        window.__XIANBAO_OPEN_AUTH_WEBVIEW__ = function(opts) {
            return new Promise(function(resolve) {
                var reqId = 'auth_' + Date.now() + '_' + Math.random().toString(36).slice(2);
                window.__XIANBAO_PENDING_REQ__[reqId] = resolve;
                window.webkit.messageHandlers.xianbaoAuthWindow.postMessage({
                    reqId: reqId,
                    platform: (opts && opts.platform) || 'xianyu',
                    url: (opts && opts.url) || 'https://passport.goofish.com/mini_login.htm?lang=zh_cn&appName=xianyu&fromSite=77'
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
        if message.name == "xianbaoAuthWindow",
           let dict = message.body as? [String: Any],
           let reqId = dict["reqId"] as? String {
            let platform = (dict["platform"] as? String) ?? "xianyu"
            let urlStr = (dict["url"] as? String) ?? "https://passport.goofish.com/mini_login.htm?lang=zh_cn&appName=xianyu&fromSite=77"
            openAuthSheet(reqId: reqId, platform: platform, urlStr: urlStr)
            return
        }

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

        let collector = RedirectCookieCollector()
        let session = URLSession(configuration: .ephemeral, delegate: collector, delegateQueue: nil)
        session.dataTask(with: request) { [weak self] data, response, error in
            let httpResp = response as? HTTPURLResponse
            collector.harvestCookies(from: httpResp, url: url)
            let status = httpResp?.statusCode ?? 0
            let text = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            let payload: [String: Any] = [
                "ok": (status >= 200 && status < 400 && error == nil),
                "status": status,
                "text": text,
                "setCookies": collector.collectedCookies
            ]
            if let jsonData = try? JSONSerialization.data(withJSONObject: payload),
               let jsonStr = String(data: jsonData, encoding: .utf8) {
                DispatchQueue.main.async {
                    let js = "if(window.__XIANBAO_PENDING_REQ__ && window.__XIANBAO_PENDING_REQ__['\(reqId)']){window.__XIANBAO_PENDING_REQ__['\(reqId)'](\(jsonStr));delete window.__XIANBAO_PENDING_REQ__['\(reqId)'];}"
                    self?.webView.evaluateJavaScript(js, completionHandler: nil)
                }
            }
            session.finishTasksAndInvalidate()
        }.resume()
    }

    private func openAuthSheet(reqId: String, platform: String, urlStr: String) {
        authTimer?.invalidate()
        authWindow?.close()
        pendingAuthReqId = reqId
        pendingAuthPlatform = platform

        let rect = NSRect(x: 0, y: 0, width: 480, height: 580)
        let win = NSWindow(
            contentRect: rect,
            styleMask: [.titled, .closable, .resizable],
            backing: .buffered,
            defer: false
        )
        win.title = platform == "taobao" ? "淘宝官方安全扫码登录" : "闲鱼官方安全扫码登录"
        win.delegate = self
        win.center()

        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .default()
        let wv = WKWebView(frame: rect, configuration: cfg)
        wv.autoresizingMask = [.width, .height]
        win.contentView = wv
        win.makeKeyAndOrderFront(nil)

        if let u = URL(string: urlStr) {
            wv.load(URLRequest(url: u))
        }

        authWindow = win
        authWebView = wv

        authTimer = Timer.scheduledTimer(withTimeInterval: 1.0, repeats: true) { [weak self] _ in
            self?.checkAuthCookies()
        }
    }

    private func checkAuthCookies() {
        guard let reqId = pendingAuthReqId else { return }
        let domainSuffix = pendingAuthPlatform == "taobao" ? "taobao.com" : "goofish.com"
        WKWebsiteDataStore.default().httpCookieStore.getAllCookies { [weak self] cookies in
            guard let self = self else { return }
            let relevant = cookies.filter { $0.domain.contains(domainSuffix) || $0.domain.contains("taobao.com") }
            var map: [String: String] = [:]
            for c in relevant {
                map[c.name] = c.value
            }
            let hasUser = (map["unb"] != nil && !map["unb"]!.isEmpty) ||
                          (map["tracknick"] != nil && !map["tracknick"]!.isEmpty) ||
                          (map["_nk_"] != nil && !map["_nk_"]!.isEmpty) ||
                          (map["lgc"] != nil && !map["lgc"]!.isEmpty)
            let hasSession = map["cookie2"] != nil || map["sgcookie"] != nil || map["_tb_token_"] != nil
            if hasUser && hasSession {
                self.authTimer?.invalidate()
                self.authTimer = nil
                self.pendingAuthReqId = nil
                let cookieStr = map.map { "\($0.key)=\($0.value)" }.joined(separator: "; ")
                let nick = map["tracknick"] ?? map["_nk_"] ?? map["lgc"] ?? ""
                let uid = map["unb"] ?? ""
                let payload: [String: Any] = [
                    "ok": true,
                    "platform": self.pendingAuthPlatform,
                    "cookies": cookieStr,
                    "nick": nick,
                    "userId": uid
                ]
                if let jsonData = try? JSONSerialization.data(withJSONObject: payload),
                   let jsonStr = String(data: jsonData, encoding: .utf8) {
                    DispatchQueue.main.async {
                        self.authWindow?.close()
                        self.authWindow = nil
                        let js = "if(window.__XIANBAO_PENDING_REQ__ && window.__XIANBAO_PENDING_REQ__['\(reqId)']){window.__XIANBAO_PENDING_REQ__['\(reqId)'](\(jsonStr));delete window.__XIANBAO_PENDING_REQ__['\(reqId)'];}"
                        self.webView.evaluateJavaScript(js, completionHandler: nil)
                    }
                }
            }
        }
    }

    func windowWillClose(_ notification: Notification) {
        guard let closingWin = notification.object as? NSWindow, closingWin == authWindow else { return }
        authTimer?.invalidate()
        authTimer = nil
        if let reqId = pendingAuthReqId {
            pendingAuthReqId = nil
            let js = "if(window.__XIANBAO_PENDING_REQ__ && window.__XIANBAO_PENDING_REQ__['\(reqId)']){window.__XIANBAO_PENDING_REQ__['\(reqId)']({ok:false,error:'窗口已关闭'});delete window.__XIANBAO_PENDING_REQ__['\(reqId)'];}"
            webView.evaluateJavaScript(js, completionHandler: nil)
        }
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
