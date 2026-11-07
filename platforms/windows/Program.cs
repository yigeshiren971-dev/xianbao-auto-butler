using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Text;
using System.Threading;

namespace XianBaoAutoButler
{
    internal static class Program
    {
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
