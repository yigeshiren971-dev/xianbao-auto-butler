import Cocoa
import WebKit

class RedirectCookieCollector: NSObject, URLSessionTaskDelegate {
    var collectedCookies: [String] = []
    var publicListing = false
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
        if publicListing {
            completionHandler(nil)
            return
        }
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
    var authDidNavigateToLogin: Bool = false

    var qrWebView: WKWebView?
    var qrSessionPlatform: String = "xianyu"
    var qrStartReqId: String?
    var qrStartTimer: Timer?
    var qrStartTime: Date?
    var qrCodeReceivedTime: Date?
    var qrConfirmedTime: Date?
    var latestQrState: [String: Any] = [:]

    let desktopUserAgent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    let defaultXianyuLoginUrl = "https://passport.goofish.com/mini_login.htm?lang=zh_cn&appName=xianyu&appEntrance=web&styleType=vertical&bizParams=&notLoadSsoView=true&notKeepLogin=true&isMobile=false&qrCodeFirst=true&returnUrl=https%3A%2F%2Fwww.goofish.com%2F&stie=77"
    let defaultTaobaoLoginUrl = "https://login.taobao.com/havanaone/login/login.htm?bizName=taobao&f=top&redirectURL=https%3A%2F%2Fwww.taobao.com%2F"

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
        contentController.add(self, name: "xianbaoQrSession")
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
        window.__XIANBAO_QR_SESSION_START__ = function(opts) {
            return new Promise(function(resolve) {
                var reqId = 'qrs_' + Date.now() + '_' + Math.random().toString(36).slice(2);
                window.__XIANBAO_PENDING_REQ__[reqId] = resolve;
                window.webkit.messageHandlers.xianbaoQrSession.postMessage({
                    action: 'start',
                    reqId: reqId,
                    platform: (opts && opts.platform) || 'xianyu',
                    url: (opts && opts.url) || ''
                });
            });
        };
        window.__XIANBAO_QR_SESSION_POLL__ = function(opts) {
            return new Promise(function(resolve) {
                var reqId = 'qrp_' + Date.now() + '_' + Math.random().toString(36).slice(2);
                window.__XIANBAO_PENDING_REQ__[reqId] = resolve;
                window.webkit.messageHandlers.xianbaoQrSession.postMessage({
                    action: 'poll',
                    reqId: reqId,
                    platform: (opts && opts.platform) || 'xianyu'
                });
            });
        };
        window.__XIANBAO_HARVEST_COOKIES__ = function(opts) {
            return new Promise(function(resolve) {
                var reqId = 'qrh_' + Date.now() + '_' + Math.random().toString(36).slice(2);
                window.__XIANBAO_PENDING_REQ__[reqId] = resolve;
                window.webkit.messageHandlers.xianbaoQrSession.postMessage({
                    action: 'harvest',
                    reqId: reqId,
                    platform: (opts && opts.platform) || 'xianyu'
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
                    url: (opts && opts.url) || ''
                });
            });
        };
        """
        let userScript = WKUserScript(source: bridgeJs, injectionTime: .atDocumentStart, forMainFrameOnly: false)
        contentController.addUserScript(userScript)
        config.userContentController = contentController

        webView = WKWebView(frame: rect, configuration: config)
        webView.customUserAgent = desktopUserAgent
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

    private func sendBridgeResponse(reqId: String, payload: [String: Any]) {
        guard let jsonData = try? JSONSerialization.data(withJSONObject: payload),
              let jsonStr = String(data: jsonData, encoding: .utf8) else {
            return
        }
        DispatchQueue.main.async { [weak self] in
            let js = "if(window.__XIANBAO_PENDING_REQ__ && window.__XIANBAO_PENDING_REQ__['\(reqId)']){window.__XIANBAO_PENDING_REQ__['\(reqId)'](\(jsonStr));delete window.__XIANBAO_PENDING_REQ__['\(reqId)'];}"
            self?.webView.evaluateJavaScript(js, completionHandler: nil)
        }
    }

    private func havanaQrHookScript() -> String {
        return """
        try {
            localStorage.removeItem("recommend_login_type");
            var origSetAttr = Element.prototype.setAttribute;
            Element.prototype.setAttribute = function(k, v) {
                if (this.tagName === "IMG" && String(k).toLowerCase() === "src") {
                    origSetAttr.call(this, "crossorigin", "anonymous");
                }
                return origSetAttr.apply(this, arguments);
            };
            var imgSrcDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
            if (imgSrcDesc && imgSrcDesc.set) {
                Object.defineProperty(HTMLImageElement.prototype, "src", {
                    set: function(v) {
                        this.setAttribute("crossorigin", "anonymous");
                        imgSrcDesc.set.call(this, v);
                    },
                    get: function() {
                        return imgSrcDesc.get.call(this);
                    }
                });
            }
        } catch(e) {}
        window.__XIANBAO_QR_DATA__ = {
            t: "",
            ck: "",
            lgToken: "",
            codeContent: "",
            qrDataUrl: "",
            qrCodeStatus: "LOADING",
            raw: {},
            updatedAt: Date.now()
        };
        window.__XIANBAO_EMIT_QR__ = function() {
            try {
                var c = document.querySelector("#qrcode-img canvas") || document.querySelector(".qrcode-img canvas") || document.querySelector("canvas");
                if (c && c.width > 50) {
                    var d = c.toDataURL("image/png");
                    if (d && d.length > 1000) {
                        window.__XIANBAO_QR_DATA__.qrDataUrl = d;
                    }
                }
            } catch(e) {}
            if (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.xianbaoQrEvent) {
                window.webkit.messageHandlers.xianbaoQrEvent.postMessage(window.__XIANBAO_QR_DATA__);
            }
        };
        function handleHavanaPayload(url, text) {
            try {
                var lower = String(url || "").toLowerCase();
                if (lower.indexOf("generate.do") === -1 && lower.indexOf("query.do") === -1) return;
                var json = JSON.parse(text);
                var data = (json && json.content && json.content.data) || {};
                if (lower.indexOf("generate.do") > -1 && data.codeContent) {
                    var lgToken = data.lgToken || data.ck || "";
                    try {
                        var u = new URL(data.codeContent);
                        lgToken = u.searchParams.get("lgToken") || lgToken;
                    } catch(e) {}
                    window.__XIANBAO_QR_DATA__.t = String(data.t || "");
                    window.__XIANBAO_QR_DATA__.ck = String(data.ck || "");
                    window.__XIANBAO_QR_DATA__.lgToken = String(lgToken);
                    window.__XIANBAO_QR_DATA__.codeContent = String(data.codeContent);
                    window.__XIANBAO_QR_DATA__.qrCodeStatus = "NEW";
                    window.__XIANBAO_QR_DATA__.raw = data;
                    window.__XIANBAO_QR_DATA__.updatedAt = Date.now();
                    window.__XIANBAO_EMIT_QR__();
                    setTimeout(window.__XIANBAO_EMIT_QR__, 140);
                    setTimeout(window.__XIANBAO_EMIT_QR__, 380);
                } else if (lower.indexOf("query.do") > -1 && data.qrCodeStatus) {
                    window.__XIANBAO_QR_DATA__.qrCodeStatus = String(data.qrCodeStatus);
                    window.__XIANBAO_QR_DATA__.raw = data;
                    window.__XIANBAO_QR_DATA__.updatedAt = Date.now();
                    if (data.qrCodeStatus === "CONFIRMED") {
                        if (data.feedbackPayload && data.feedbackPayload.dialogConfirmLoginUrl && window.miniLogin && typeof window.miniLogin.keepLoginSubmit === "function") {
                            try { window.miniLogin.keepLoginSubmit(data.feedbackPayload.dialogConfirmLoginUrl, {}); } catch(e) {}
                        }
                        if (Array.isArray(data.asyncUrls)) {
                            data.asyncUrls.forEach(function(u) {
                                try {
                                    var s = document.createElement("script");
                                    s.src = u;
                                    document.head.appendChild(s);
                                } catch(e) {}
                            });
                        }
                    }
                    window.__XIANBAO_EMIT_QR__();
                }
            } catch(e) {}
        }
        var origOpen = XMLHttpRequest.prototype.open;
        var origSend = XMLHttpRequest.prototype.send;
        XMLHttpRequest.prototype.open = function(m, u) {
            this.__xbUrl = String(u || "");
            return origOpen.apply(this, arguments);
        };
        XMLHttpRequest.prototype.send = function(b) {
            var self = this;
            this.addEventListener("load", function() {
                if (self.__xbUrl) handleHavanaPayload(self.__xbUrl, self.responseText);
            });
            return origSend.apply(this, arguments);
        };
        window.addEventListener("DOMContentLoaded", function() {
            setTimeout(function() {
                try {
                    if (window.events && typeof window.events.publish === "function" && !document.querySelector("#qrcode-img canvas")) {
                        window.events.publish("changeView", "qrcode");
                    }
                } catch(e) {}
                window.__XIANBAO_EMIT_QR__();
            }, 350);
        });
        """
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "xianbaoQrEvent",
           let dict = message.body as? [String: Any] {
            let prevCode = latestQrState["codeContent"] as? String ?? ""
            let newCode = dict["codeContent"] as? String ?? ""
            if !newCode.isEmpty && newCode != prevCode {
                qrCodeReceivedTime = Date()
            }
            let prevStatus = latestQrState["qrCodeStatus"] as? String ?? ""
            let newStatus = dict["qrCodeStatus"] as? String ?? ""
            if newStatus == "CONFIRMED" && prevStatus != "CONFIRMED" {
                qrConfirmedTime = Date()
            }
            for (k, v) in dict {
                latestQrState[k] = v
            }
            return
        }

        if message.name == "xianbaoQrSession",
           let dict = message.body as? [String: Any],
           let action = dict["action"] as? String,
           let reqId = dict["reqId"] as? String {
            let platform = (dict["platform"] as? String) ?? "xianyu"
            let urlStr = (dict["url"] as? String) ?? ""
            if action == "start" {
                startQrSession(reqId: reqId, platform: platform, urlStr: urlStr)
            } else if action == "poll" {
                pollQrSession(reqId: reqId, platform: platform)
            } else if action == "harvest" {
                harvestStoreCookies(platform: platform) { [weak self] cookieStr, nick, uid in
                    self?.sendBridgeResponse(reqId: reqId, payload: [
                        "ok": !cookieStr.isEmpty,
                        "platform": platform,
                        "cookies": cookieStr,
                        "nick": nick,
                        "userId": uid
                    ])
                }
            }
            return
        }

        if message.name == "xianbaoAuthWindow",
           let dict = message.body as? [String: Any],
           let reqId = dict["reqId"] as? String {
            let platform = (dict["platform"] as? String) ?? "xianyu"
            let rawUrl = (dict["url"] as? String) ?? ""
            let urlStr = rawUrl.isEmpty ? (platform == "taobao" ? defaultTaobaoLoginUrl : defaultXianyuLoginUrl) : rawUrl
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
        let publicListing = (dict["publicListing"] as? Bool) == true
        if publicListing && !Self.isPublicListingURL(url) {
            sendBridgeResponse(reqId: reqId, payload: ["ok": false, "status": 400])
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

        let collector = RedirectCookieCollector()
        collector.publicListing = publicListing
        let session = URLSession(configuration: .ephemeral, delegate: collector, delegateQueue: nil)
        session.dataTask(with: request) { [weak self] data, response, error in
            let httpResp = response as? HTTPURLResponse
            if !publicListing { collector.harvestCookies(from: httpResp, url: url) }
            let status = httpResp?.statusCode ?? 0
            let text = data.flatMap { String(data: $0, encoding: .utf8) } ?? ""
            let payload: [String: Any] = [
                "ok": (status >= 200 && status < (publicListing ? 300 : 400) && error == nil),
                "status": status,
                "location": publicListing ? httpResp?.value(forHTTPHeaderField: "Location") ?? "" : "",
                "text": text,
                "setCookies": collector.collectedCookies
            ]
            self?.sendBridgeResponse(reqId: reqId, payload: payload)
            session.finishTasksAndInvalidate()
        }.resume()
    }

    private static func isPublicListingURL(_ url: URL) -> Bool {
        let hosts = ["item.taobao.com", "detail.tmall.com", "mobile.yangkeduo.com", "mobile.pinduoduo.com",
                     "p.pinduoduo.com", "detail.1688.com", "www.goofish.com"]
        return url.scheme == "https" && hosts.contains(url.host ?? "") && url.user == nil && url.password == nil && url.port == nil
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if webView == self.webView, navigationAction.targetFrame == nil, navigationAction.navigationType == .linkActivated,
           let url = navigationAction.request.url, url.scheme == "https", url.host == "www.goofish.com", url.path == "/publish" {
            NSWorkspace.shared.open(url)
        }
        return nil
    }

    private func startQrSession(reqId: String, platform: String, urlStr: String) {
        qrStartTimer?.invalidate()
        qrStartTimer = nil
        qrStartReqId = reqId
        qrSessionPlatform = platform
        qrStartTime = Date()
        qrCodeReceivedTime = nil
        qrConfirmedTime = nil
        latestQrState = ["qrCodeStatus": "LOADING"]

        if qrWebView == nil {
            let cfg = WKWebViewConfiguration()
            cfg.websiteDataStore = .default()
            let ucc = WKUserContentController()
            ucc.add(self, name: "xianbaoQrEvent")
            let script = WKUserScript(source: havanaQrHookScript(), injectionTime: .atDocumentStart, forMainFrameOnly: false)
            ucc.addUserScript(script)
            cfg.userContentController = ucc
            let wv = WKWebView(frame: NSRect(x: 0, y: 0, width: 480, height: 560), configuration: cfg)
            wv.customUserAgent = desktopUserAgent
            qrWebView = wv
        }

        let targetUrlStr = urlStr.isEmpty ? (platform == "taobao" ? defaultTaobaoLoginUrl : defaultXianyuLoginUrl) : urlStr
        if let u = URL(string: targetUrlStr) {
            qrWebView?.load(URLRequest(url: u))
        }

        qrStartTimer = Timer.scheduledTimer(withTimeInterval: 0.15, repeats: true) { [weak self] _ in
            self?.checkQrStartReady()
        }
    }

    private func checkQrStartReady() {
        guard let reqId = qrStartReqId else {
            qrStartTimer?.invalidate()
            qrStartTimer = nil
            return
        }
        let elapsed = Date().timeIntervalSince(qrStartTime ?? Date())
        let codeContent = (latestQrState["codeContent"] as? String) ?? ""
        let qrDataUrl = (latestQrState["qrDataUrl"] as? String) ?? ""
        let sinceCode = qrCodeReceivedTime.map { Date().timeIntervalSince($0) } ?? 0.0

        if !codeContent.isEmpty && (!qrDataUrl.isEmpty || sinceCode >= 0.75) {
            qrStartTimer?.invalidate()
            qrStartTimer = nil
            qrStartReqId = nil
            harvestStoreCookies(platform: qrSessionPlatform) { [weak self] cookieStr, _, _ in
                guard let self = self else { return }
                let payload: [String: Any] = [
                    "ok": true,
                    "platform": self.qrSessionPlatform,
                    "t": (self.latestQrState["t"] as? String) ?? "",
                    "ck": (self.latestQrState["ck"] as? String) ?? "",
                    "lgToken": (self.latestQrState["lgToken"] as? String) ?? "",
                    "codeContent": codeContent,
                    "qrDataUrl": qrDataUrl,
                    "qrCodeStatus": (self.latestQrState["qrCodeStatus"] as? String) ?? "NEW",
                    "cookies": cookieStr
                ]
                self.sendBridgeResponse(reqId: reqId, payload: payload)
            }
            return
        }

        if elapsed >= 8.0 {
            qrStartTimer?.invalidate()
            qrStartTimer = nil
            qrStartReqId = nil
            sendBridgeResponse(reqId: reqId, payload: [
                "ok": false,
                "platform": qrSessionPlatform,
                "error": "等待官方扫码网关超时"
            ])
        }
    }

    private func pollQrSession(reqId: String, platform: String) {
        qrWebView?.evaluateJavaScript("if(window.__XIANBAO_EMIT_QR__) window.__XIANBAO_EMIT_QR__();", completionHandler: nil)
        harvestStoreCookies(platform: platform) { [weak self] cookieStr, nick, uid in
            guard let self = self else { return }
            var status = (self.latestQrState["qrCodeStatus"] as? String) ?? "NEW"
            let currentHost = self.qrWebView?.url?.host ?? ""
            if (status == "SCANED" || status == "CONFIRMED") &&
               (currentHost.contains("www.goofish.com") || currentHost.contains("www.taobao.com")) &&
               (!uid.isEmpty || !nick.isEmpty) {
                status = "CONFIRMED"
            }
            let raw = (self.latestQrState["raw"] as? [String: Any]) ?? [:]
            let rawNick = (raw["nick"] as? String) ?? (raw["snsNick"] as? String) ?? (raw["loginId"] as? String) ?? ""
            let rawUid = (raw["userId"] as? String) ?? (raw["havanaId"].map { String(describing: $0) } ?? "")
            let finalNick = !nick.isEmpty ? nick : rawNick
            let finalUid = !uid.isEmpty ? uid : rawUid
            if status == "CONFIRMED" && finalUid.isEmpty && finalNick.isEmpty {
                let sinceConfirm = self.qrConfirmedTime.map { Date().timeIntervalSince($0) } ?? 0.0
                if sinceConfirm < 3.2 {
                    status = "SCANED"
                }
            }
            let payload: [String: Any] = [
                "ok": true,
                "platform": platform,
                "qrCodeStatus": status,
                "codeContent": (self.latestQrState["codeContent"] as? String) ?? "",
                "lgToken": (self.latestQrState["lgToken"] as? String) ?? "",
                "qrDataUrl": (self.latestQrState["qrDataUrl"] as? String) ?? "",
                "cookies": cookieStr,
                "nick": finalNick,
                "userId": finalUid,
                "raw": raw
            ]
            self.sendBridgeResponse(reqId: reqId, payload: payload)
        }
    }

    private func harvestStoreCookies(platform: String, completion: @escaping (String, String, String) -> Void) {
        let domainSuffix = platform == "taobao" ? "taobao.com" : "goofish.com"
        WKWebsiteDataStore.default().httpCookieStore.getAllCookies { cookies in
            let sharedCookies = HTTPCookieStorage.shared.cookies ?? []
            let allCookies = sharedCookies + cookies
            let relevant = allCookies.filter { $0.domain.contains(domainSuffix) }
            var map: [String: String] = [:]
            let diskMap = self.parseBinaryCookies(domainSuffix: domainSuffix)
            for (k, v) in diskMap {
                map[k] = v
            }
            for c in relevant {
                map[c.name] = c.value
            }
            let cookieStr = map.map { "\($0.key)=\($0.value)" }.joined(separator: "; ")
            let nick = map["tracknick"] ?? map["_nk_"] ?? map["lgc"] ?? ""
            let uid = map["unb"] ?? ""
            completion(cookieStr, nick, uid)
        }
    }

    private func parseBinaryCookies(domainSuffix: String) -> [String: String] {
        var result: [String: String] = [:]
        let path = (NSHomeDirectory() as NSString).appendingPathComponent("Library/HTTPStorages/pro.xianbao.butler.binarycookies")
        guard let data = try? Data(contentsOf: URL(fileURLWithPath: path)), data.count > 16 else {
            return result
        }
        let bytes = [UInt8](data)
        guard bytes[0] == 0x63 && bytes[1] == 0x6f && bytes[2] == 0x6f && bytes[3] == 0x6b else {
            return result
        }
        func readBE32(_ off: Int) -> Int {
            guard off + 4 <= bytes.count else { return 0 }
            return (Int(bytes[off]) << 24) | (Int(bytes[off + 1]) << 16) | (Int(bytes[off + 2]) << 8) | Int(bytes[off + 3])
        }
        func readLE32(_ off: Int) -> Int {
            guard off + 4 <= bytes.count else { return 0 }
            return Int(bytes[off]) | (Int(bytes[off + 1]) << 8) | (Int(bytes[off + 2]) << 16) | (Int(bytes[off + 3]) << 24)
        }
        func readCStr(_ base: Int, _ rel: Int) -> String {
            let start = base + rel
            guard rel > 0 && start < bytes.count else { return "" }
            var end = start
            while end < bytes.count && bytes[end] != 0 {
                end += 1
            }
            return String(bytes: bytes[start..<end], encoding: .utf8) ?? ""
        }
        let numPages = readBE32(4)
        guard numPages > 0 && numPages < 512 else { return result }
        var pageSizes: [Int] = []
        for i in 0..<numPages {
            pageSizes.append(readBE32(8 + i * 4))
        }
        var pageOffset = 8 + numPages * 4
        for ps in pageSizes {
            guard ps > 8 && pageOffset + ps <= bytes.count else { break }
            let numCookies = readLE32(pageOffset + 4)
            if numCookies > 0 && numCookies < 2000 {
                for i in 0..<numCookies {
                    let cOffRel = readLE32(pageOffset + 8 + i * 4)
                    let recBase = pageOffset + cOffRel
                    if recBase + 32 <= pageOffset + ps {
                        let urlOff = readLE32(recBase + 16)
                        let nameOff = readLE32(recBase + 20)
                        let valOff = readLE32(recBase + 28)
                        let domain = readCStr(recBase, urlOff)
                        let name = readCStr(recBase, nameOff)
                        let val = readCStr(recBase, valOff)
                        if domain.contains(domainSuffix) && !name.isEmpty {
                            result[name] = val
                        }
                    }
                }
            }
            pageOffset += ps
        }
        return result
    }

    private func openAuthSheet(reqId: String, platform: String, urlStr: String) {
        authTimer?.invalidate()
        authWindow?.close()
        pendingAuthReqId = reqId
        pendingAuthPlatform = platform
        authDidNavigateToLogin = false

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
        let ucc = WKUserContentController()
        ucc.add(self, name: "xianbaoQrEvent")
        ucc.addUserScript(WKUserScript(source: havanaQrHookScript(), injectionTime: .atDocumentStart, forMainFrameOnly: false))
        cfg.userContentController = ucc
        let wv = WKWebView(frame: rect, configuration: cfg)
        wv.customUserAgent = desktopUserAgent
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
        let host = authWebView?.url?.host ?? ""
        if host.contains("passport.goofish.com") || host.contains("login.taobao.com") {
            authDidNavigateToLogin = true
        }
        let qrStatus = (latestQrState["qrCodeStatus"] as? String) ?? ""
        let redirectedAfterLogin = authDidNavigateToLogin && (host.contains("www.goofish.com") || host.contains("www.taobao.com"))
        guard qrStatus == "CONFIRMED" || redirectedAfterLogin else { return }

        let domainSuffix = pendingAuthPlatform == "taobao" ? "taobao.com" : "goofish.com"
        WKWebsiteDataStore.default().httpCookieStore.getAllCookies { [weak self] cookies in
            guard let self = self else { return }
            let relevant = cookies.filter { $0.domain.contains(domainSuffix) }
            var map: [String: String] = [:]
            let diskMap = self.parseBinaryCookies(domainSuffix: domainSuffix)
            for (k, v) in diskMap {
                map[k] = v
            }
            for c in relevant {
                map[c.name] = c.value
            }
            let raw = (self.latestQrState["raw"] as? [String: Any]) ?? [:]
            let rawNick = (raw["nick"] as? String) ?? (raw["snsNick"] as? String) ?? (raw["loginId"] as? String) ?? ""
            let rawUid = (raw["userId"] as? String) ?? (raw["havanaId"].map { String(describing: $0) } ?? "")
            let hasUser = (map["unb"] != nil && !map["unb"]!.isEmpty) ||
                          (map["tracknick"] != nil && !map["tracknick"]!.isEmpty) ||
                          (map["_nk_"] != nil && !map["_nk_"]!.isEmpty) ||
                          (map["lgc"] != nil && !map["lgc"]!.isEmpty) ||
                          !rawNick.isEmpty || !rawUid.isEmpty
            let hasSession = map["cookie2"] != nil || map["sgcookie"] != nil || map["_tb_token_"] != nil
            if hasUser && hasSession {
                self.authTimer?.invalidate()
                self.authTimer = nil
                self.pendingAuthReqId = nil
                let cookieStr = map.map { "\($0.key)=\($0.value)" }.joined(separator: "; ")
                let nick = map["tracknick"] ?? map["_nk_"] ?? map["lgc"] ?? rawNick
                let uid = map["unb"] ?? rawUid
                let payload: [String: Any] = [
                    "ok": true,
                    "platform": self.pendingAuthPlatform,
                    "cookies": cookieStr,
                    "nick": nick,
                    "userId": uid
                ]
                DispatchQueue.main.async {
                    self.authWindow?.close()
                    self.authWindow = nil
                    self.sendBridgeResponse(reqId: reqId, payload: payload)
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
