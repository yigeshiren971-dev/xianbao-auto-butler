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

                using var reqMsg = new HttpRequestMessage(new HttpMethod(method), targetUrl);
                if (root.TryGetProperty("headers", out var hProp) && hProp.ValueKind == JsonValueKind.Object)
                {
                    foreach (var kv in hProp.EnumerateObject())
                    {
                        if (!string.Equals(kv.Name, "Content-Type", StringComparison.OrdinalIgnoreCase))
                        {
                            reqMsg.Headers.TryAddWithoutValidation(kv.Name, kv.Value.GetString() ?? "");
                        }
                    }
                }
                if (!string.IsNullOrEmpty(body) && method != "GET" && method != "HEAD")
                {
                    reqMsg.Content = new StringContent(body, Encoding.UTF8, "application/x-www-form-urlencoded");
                }

                var resp = ProxyClient.SendAsync(reqMsg).GetAwaiter().GetResult();
                string respText = resp.Content.ReadAsStringAsync().GetAwaiter().GetResult();
                var cookies = new List<string>();
                if (resp.Headers.TryGetValues("Set-Cookie", out var scVals))
                {
                    cookies.AddRange(scVals);
                }

                string outJson = JsonSerializer.Serialize(new
                {
                    proxied = true,
                    ok = resp.IsSuccessStatusCode,
                    status = (int)resp.StatusCode,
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
