using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Reflection;
using System.Text;
using System.Text.Json;
using System.Threading;

namespace XianBaoAutoButler
{
    internal static class Program
    {
        private static readonly HttpClient ProxyClient = new HttpClient(new HttpClientHandler
        {
            UseCookies = false,
            AllowAutoRedirect = false
        });

        private static void Main(string[] args)
        {
            string appData = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "XianBaoAutoButler"
            );
            Directory.CreateDirectory(appData);

            string htmlContent = LoadEmbeddedHtml();
            int port = 18991;
            string url = $"http://127.0.0.1:{port}/";

            using var listener = new HttpListener();
            listener.Prefixes.Add(url);
            listener.Start();

            LaunchAppWindow(url);

            while (listener.IsListening)
            {
                try
                {
                    var ctx = listener.GetContext();
                    if (ctx.Request.HttpMethod == "POST" && ctx.Request.Url != null && ctx.Request.Url.AbsolutePath == "/api/platform/proxy")
                    {
                        HandlePlatformProxy(ctx);
                        continue;
                    }
                    byte[] buf = Encoding.UTF8.GetBytes(htmlContent);
                    ctx.Response.ContentType = "text/html; charset=utf-8";
                    ctx.Response.ContentLength64 = buf.Length;
                    ctx.Response.OutputStream.Write(buf, 0, buf.Length);
                    ctx.Response.OutputStream.Close();
                }
                catch
                {
                    break;
                }
            }
        }

        private static void HandlePlatformProxy(HttpListenerContext ctx)
        {
            try
            {
                using var sr = new StreamReader(ctx.Request.InputStream, Encoding.UTF8);
                string raw = sr.ReadToEnd();
                using var doc = JsonDocument.Parse(raw);
                var root = doc.RootElement;
                string targetUrl = root.TryGetProperty("url", out var uProp) ? (uProp.GetString() ?? "") : "";
                string method = root.TryGetProperty("method", out var mProp) ? (mProp.GetString() ?? "GET") : "GET";
                string body = root.TryGetProperty("body", out var bProp) ? (bProp.GetString() ?? "") : "";
                bool publicListing = root.TryGetProperty("publicListing", out var publicProp) && publicProp.ValueKind == JsonValueKind.True;
                if (publicListing && (!Uri.TryCreate(targetUrl, UriKind.Absolute, out var listingUri) ||
                    listingUri.Scheme != "https" || !listingUri.IsDefaultPort || listingUri.UserInfo.Length != 0 ||
                    Array.IndexOf(new[] { "item.taobao.com", "detail.tmall.com", "mobile.yangkeduo.com",
                        "mobile.pinduoduo.com", "p.pinduoduo.com", "detail.1688.com", "www.goofish.com" }, listingUri.Host) < 0))
                    throw new InvalidOperationException("Unsupported marketplace URL");

                var cookies = new List<string>();
                string currentUrl = targetUrl;
                string currentMethod = publicListing ? "GET" : method;
                string currentBody = publicListing ? "" : body;
                string contentType = "application/x-www-form-urlencoded";
                var customHeaders = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

                if (publicListing) customHeaders["Accept"] = "text/html";
                else if (root.TryGetProperty("headers", out var hProp) && hProp.ValueKind == JsonValueKind.Object)
                {
                    foreach (var kv in hProp.EnumerateObject())
                    {
                        if (string.Equals(kv.Name, "Content-Type", StringComparison.OrdinalIgnoreCase))
                        {
                            contentType = kv.Value.GetString() ?? contentType;
                        }
                        else
                        {
                            customHeaders[kv.Name] = kv.Value.GetString() ?? "";
                        }
                    }
                }

                HttpResponseMessage? resp = null;
                string respText = "";
                for (int hop = 0; hop < 5; hop++)
                {
                    using var reqMsg = new HttpRequestMessage(new HttpMethod(currentMethod), currentUrl);
                    foreach (var kv in customHeaders)
                    {
                        reqMsg.Headers.TryAddWithoutValidation(kv.Key, kv.Value);
                    }
                    if (!string.IsNullOrEmpty(currentBody) && currentMethod != "GET" && currentMethod != "HEAD")
                    {
                        reqMsg.Content = new StringContent(currentBody, Encoding.UTF8, contentType);
                    }
                    using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(publicListing ? 8 : 90));
                    resp = ProxyClient.SendAsync(reqMsg, timeout.Token).GetAwaiter().GetResult();
                    if (!publicListing && resp.Headers.TryGetValues("Set-Cookie", out var scVals))
                    {
                        cookies.AddRange(scVals);
                    }
                    int code = (int)resp.StatusCode;
                    if (!publicListing && (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) && resp.Headers.Location != null)
                    {
                        var nextUri = resp.Headers.Location.IsAbsoluteUri
                            ? resp.Headers.Location
                            : new Uri(new Uri(currentUrl), resp.Headers.Location);
                        currentUrl = nextUri.ToString();
                        currentMethod = "GET";
                        currentBody = "";
                        continue;
                    }
                    respText = resp.Content.ReadAsStringAsync().GetAwaiter().GetResult();
                    break;
                }

                string outJson = JsonSerializer.Serialize(new
                {
                    proxied = true,
                    ok = resp != null && resp.IsSuccessStatusCode,
                    status = resp != null ? (int)resp.StatusCode : 0,
                    location = publicListing ? resp?.Headers.Location?.OriginalString ?? "" : "",
                    setCookies = cookies,
                    text = respText
                });
                byte[] outBytes = Encoding.UTF8.GetBytes(outJson);
                ctx.Response.ContentType = "application/json; charset=utf-8";
                ctx.Response.ContentLength64 = outBytes.Length;
                ctx.Response.OutputStream.Write(outBytes, 0, outBytes.Length);
                ctx.Response.OutputStream.Close();
            }
            catch (Exception ex)
            {
                byte[] errBytes = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new { proxied = true, ok = false, error = ex.Message }));
                ctx.Response.StatusCode = 500;
                ctx.Response.ContentType = "application/json; charset=utf-8";
                ctx.Response.ContentLength64 = errBytes.Length;
                ctx.Response.OutputStream.Write(errBytes, 0, errBytes.Length);
                ctx.Response.OutputStream.Close();
            }
        }

        private static string LoadEmbeddedHtml()
        {
            var asm = Assembly.GetExecutingAssembly();
            using var stream = asm.GetManifestResourceStream("XianBao.index.html");
            if (stream == null) return "<h1>XianBao Auto Butler</h1>";
            using var reader = new StreamReader(stream, Encoding.UTF8);
            return reader.ReadToEnd();
        }

        private static void LaunchAppWindow(string url)
        {
            try
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = "msedge",
                    Arguments = $"--app={url} --window-size=1240,800",
                    UseShellExecute = true
                });
            }
            catch
            {
                try
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = url,
                        UseShellExecute = true
                    });
                }
                catch { }
            }
        }
    }
}
