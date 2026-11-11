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
using System.Runtime.InteropServices;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;

namespace XianBaoAutoButler
{
    internal static class Program
    {
        private static readonly HttpClient ProxyClient = new HttpClient(new HttpClientHandler
        {
            UseCookies = false,
            AllowAutoRedirect = false
        });

        private static async Task<int> Main(string[] args)
        {
            string appData = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "XianBaoAutoButler");
            Directory.CreateDirectory(appData);
            try
            {
                if (args.Length == 2 && args[0] == "--diagnostics")
                {
                    string coreClr = Process.GetCurrentProcess().Modules.Cast<ProcessModule>()
                        .FirstOrDefault(m => string.Equals(m.ModuleName, "coreclr.dll", StringComparison.OrdinalIgnoreCase))?.FileName ?? "";
                    await File.WriteAllTextAsync(args[1], JsonSerializer.Serialize(new {
                        product = "XianBaoAutoButler", version = AppVersion, framework = RuntimeInformation.FrameworkDescription,
                        architecture = RuntimeInformation.ProcessArchitecture.ToString(), integratedRuntime = coreClr.Length == 0,
                        runtimeModule = coreClr.Length == 0 ? Environment.ProcessPath : coreClr
                    }));
                    return 0;
                }
                bool headless = args.Contains("--headless");
                int port = 18991;
                int portIndex = Array.IndexOf(args, "--port");
                if (portIndex >= 0 && (portIndex + 1 >= args.Length || !int.TryParse(args[portIndex + 1], out port) || port < 1024 || port > 65535))
                    throw new ArgumentException("本机端口无效");
                string url = $"http://127.0.0.1:{port}/";
                if (!headless && await IsAlreadyRunning(url)) { LaunchAppWindow(url); return 0; }

                var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions {
                    Args = Array.Empty<string>(), ContentRootPath = AppContext.BaseDirectory
                });
                builder.Logging.ClearProviders();
                builder.WebHost.UseKestrel(options => options.Listen(IPAddress.Loopback, port));
                var app = builder.Build();
                string html = LoadEmbeddedHtml();
                app.MapGet("/", () => Results.Content(html, "text/html; charset=utf-8"));
                app.MapGet("/health", () => Results.Json(new { product = "XianBaoAutoButler", version = AppVersion }));
                app.MapPost("/api/platform/proxy", HandlePlatformProxy);
                await app.StartAsync();
                if (!headless) LaunchAppWindow(url);
                await app.WaitForShutdownAsync();
                return 0;
            }
            catch (Exception error)
            {
                await File.WriteAllTextAsync(Path.Combine(appData, "startup-error.log"), error.ToString());
                if (!args.Contains("--headless") && OperatingSystem.IsWindows())
                    MessageBoxW(IntPtr.Zero, "闲宝自动管家启动失败：" + error.Message + "\n请关闭已运行的旧版后重试。", "闲宝自动管家", 0x10);
                return 1;
            }
        }

        private static string AppVersion => Assembly.GetExecutingAssembly().GetName().Version?.ToString(3) ?? "";
        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern int MessageBoxW(IntPtr window, string text, string caption, uint type);

        private static async Task<bool> IsAlreadyRunning(string url)
        {
            try {
                using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(2));
                string body = await ProxyClient.GetStringAsync(url + "health", timeout.Token);
                using var json = JsonDocument.Parse(body);
                return json.RootElement.GetProperty("product").GetString() == "XianBaoAutoButler";
            } catch { return false; }
        }

        private static async Task HandlePlatformProxy(HttpContext ctx)
        {
            try
            {
                // The proxy is private to this loopback workbench, including when another website is open.
                string origin = ctx.Request.Headers.Origin.ToString();
                if (origin.Length != 0 && origin != $"http://127.0.0.1:{ctx.Connection.LocalPort}") {
                    ctx.Response.StatusCode = 403; return;
                }
                using var doc = await JsonDocument.ParseAsync(ctx.Request.Body);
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
                    resp?.Dispose();
                    resp = await ProxyClient.SendAsync(reqMsg, timeout.Token);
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
                    respText = await resp.Content.ReadAsStringAsync(timeout.Token);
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
                resp?.Dispose();
                ctx.Response.ContentType = "application/json; charset=utf-8";
                await ctx.Response.WriteAsync(outJson);
            }
            catch (Exception ex)
            {
                ctx.Response.StatusCode = 500;
                await ctx.Response.WriteAsJsonAsync(new { proxied = true, ok = false, error = ex.Message });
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
