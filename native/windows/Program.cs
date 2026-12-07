using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace HanvikaSpeedTest
{
    internal static class Program
    {
        [STAThread]
        private static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new SpeedTestForm());
        }
    }

    internal sealed class SpeedTestForm : Form
    {
        private readonly Label _status;
        private readonly Label[] _values;
        private readonly Button _start;
        private readonly Button _cancel;
        private CancellationTokenSource _cancellation;

        public SpeedTestForm()
        {
            Text = "Hanvika Speed Test";
            MinimumSize = new Size(680, 520);
            Size = new Size(850, 640);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(12, 17, 31);
            ForeColor = Color.FromArgb(239, 244, 255);
            Font = new Font("Segoe UI", 10F);

            var root = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                Padding = new Padding(24),
                ColumnCount = 1,
                RowCount = 5,
                BackColor = BackColor,
            };
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            root.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            Controls.Add(root);

            var title = new Label
            {
                Text = "Hanvika Speed Test",
                AutoSize = true,
                Font = new Font("Segoe UI Semibold", 22F, FontStyle.Bold),
                ForeColor = Color.FromArgb(86, 240, 218),
                Margin = new Padding(0, 0, 0, 8),
            };
            root.Controls.Add(title, 0, 0);

            _status = new Label
            {
                Text = "Ready. Internet access is required to run a test.",
                AutoSize = true,
                ForeColor = Color.FromArgb(185, 198, 219),
                Margin = new Padding(0, 0, 0, 18),
            };
            root.Controls.Add(_status, 0, 1);

            var metrics = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                ColumnCount = 2,
                RowCount = 3,
                Padding = new Padding(0),
                Margin = new Padding(0, 0, 0, 18),
                BackColor = BackColor,
            };
            metrics.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50F));
            metrics.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 50F));
            for (var row = 0; row < 3; row++)
            {
                metrics.RowStyles.Add(new RowStyle(SizeType.Percent, 33.333F));
            }
            root.Controls.Add(metrics, 0, 2);

            var names = new[]
            {
                "DOWNLOAD", "UPLOAD", "IDLE LATENCY", "JITTER",
                "HTTP PROBE LOSS", "CLOUDFLARE EDGE",
            };
            _values = new Label[names.Length];
            for (var index = 0; index < names.Length; index++)
            {
                var card = new Panel
                {
                    Dock = DockStyle.Fill,
                    BackColor = Color.FromArgb(25, 34, 54),
                    Margin = new Padding(0, 0, 12, 12),
                    Padding = new Padding(16),
                };
                var name = new Label
                {
                    Text = names[index],
                    Dock = DockStyle.Top,
                    AutoSize = true,
                    ForeColor = Color.FromArgb(160, 177, 205),
                    Font = new Font("Segoe UI", 9F, FontStyle.Bold),
                };
                _values[index] = new Label
                {
                    Text = "--",
                    Dock = DockStyle.Fill,
                    TextAlign = ContentAlignment.MiddleLeft,
                    ForeColor = Color.FromArgb(239, 244, 255),
                    Font = new Font("Segoe UI Semibold", 20F, FontStyle.Bold),
                    AutoEllipsis = true,
                };
                card.Controls.Add(_values[index]);
                card.Controls.Add(name);
                metrics.Controls.Add(card, index % 2, index / 2);
            }

            var buttons = new FlowLayoutPanel
            {
                AutoSize = true,
                Dock = DockStyle.Fill,
                FlowDirection = FlowDirection.LeftToRight,
                Margin = new Padding(0, 0, 0, 16),
            };
            _start = new Button
            {
                Text = "Start test",
                AutoSize = true,
                MinimumSize = new Size(130, 42),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(86, 240, 218),
                ForeColor = Color.FromArgb(8, 18, 30),
                Font = new Font("Segoe UI Semibold", 10F, FontStyle.Bold),
            };
            _start.FlatAppearance.BorderSize = 0;
            _start.Click += StartTest;
            _cancel = new Button
            {
                Text = "Cancel",
                AutoSize = true,
                MinimumSize = new Size(100, 42),
                FlatStyle = FlatStyle.Flat,
                BackColor = Color.FromArgb(40, 51, 72),
                ForeColor = ForeColor,
                Enabled = false,
            };
            _cancel.Click += CancelTest;
            buttons.Controls.Add(_start);
            buttons.Controls.Add(_cancel);
            root.Controls.Add(buttons, 0, 3);

            var disclaimer = new Label
            {
                AutoSize = true,
                MaximumSize = new Size(760, 0),
                ForeColor = Color.FromArgb(160, 177, 205),
                Text = "Measurements are estimates and vary with your device, Wi-Fi/mobile network, VPN, and route. " +
                    "HTTP probe loss is not a measurement of IP packet loss. The edge code is an approximate " +
                    "Cloudflare point of presence, not a guaranteed physical server location. Test traffic is sent " +
                    "to speed.cloudflare.com; avoid running on a metered connection.",
            };
            root.Controls.Add(disclaimer, 0, 4);
        }

        private async void StartTest(object sender, EventArgs e)
        {
            _cancellation = new CancellationTokenSource();
            _start.Enabled = false;
            _cancel.Enabled = true;
            ClearValues();

            try
            {
                var result = await Task.Run(
                    () => SpeedTest.Run(_cancellation.Token, SetStatus));
                _values[0].Text = FormatSpeed(result.DownloadMbps);
                _values[1].Text = FormatSpeed(result.UploadMbps);
                _values[2].Text = FormatMilliseconds(result.IdleLatencyMs);
                _values[3].Text = FormatMilliseconds(result.JitterMs);
                _values[4].Text = result.HttpProbeLossPercent.HasValue
                    ? result.HttpProbeLossPercent.Value.ToString("0.#") + "% (HTTP)"
                    : "Unavailable";
                _values[5].Text = result.Edge;
                SetStatus("Test complete. Results are estimates for this device and route.");
            }
            catch (OperationCanceledException)
            {
                SetStatus("Test cancelled.");
            }
            catch (Exception error)
            {
                SetStatus("Test failed: " + error.Message);
            }
            finally
            {
                _cancellation.Dispose();
                _cancellation = null;
                _start.Enabled = true;
                _cancel.Enabled = false;
            }
        }

        private void CancelTest(object sender, EventArgs e)
        {
            if (_cancellation != null)
            {
                _cancellation.Cancel();
                SetStatus("Cancelling test…");
            }
        }

        private void ClearValues()
        {
            for (var index = 0; index < _values.Length; index++)
            {
                _values[index].Text = "--";
            }
        }

        private void SetStatus(string text)
        {
            if (IsDisposed || !IsHandleCreated)
            {
                return;
            }
            if (InvokeRequired)
            {
                BeginInvoke(new Action(() => _status.Text = text));
            }
            else
            {
                _status.Text = text;
            }
        }

        private static string FormatSpeed(double value)
        {
            return value.ToString("0.##") + " Mbps";
        }

        private static string FormatMilliseconds(double? value)
        {
            return value.HasValue ? value.Value.ToString("0.#") + " ms" : "Unavailable";
        }
    }

    internal sealed class SpeedTestResult
    {
        public double DownloadMbps;
        public double UploadMbps;
        public double? IdleLatencyMs;
        public double? JitterMs;
        public double? HttpProbeLossPercent;
        public string Edge;
    }

    internal static class SpeedTest
    {
        private const int PhaseSeconds = 10;
        private const int DownloadChunkBytes = 5000000;
        private const int UploadChunkBytes = 1000000;
        private const string DownloadEndpoint = "https://speed.cloudflare.com/__down";
        private const string UploadEndpoint = "https://speed.cloudflare.com/__up";
        private static readonly object MetadataLock = new object();
        private static string _edge = "Not exposed";

        public static async Task<SpeedTestResult> Run(CancellationToken token, Action<string> status)
        {
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
            ServicePointManager.DefaultConnectionLimit = 12;
            lock (MetadataLock)
            {
                _edge = "Not exposed";
            }

            status("Measuring idle Cloudflare edge latency (5 samples)…");
            var idle = await MeasureSamples(token, 5, status, "Idle latency");
            if (idle.Values.Count == 0)
            {
                throw new InvalidOperationException("No latency samples succeeded.");
            }

            var downloadTask = RunPhase(token, DownloadWorker, 3);
            var downloadPingsTask = MeasureSamplesDuring(token, status, "Download");
            status("Measuring download for 10 seconds…");
            await Task.WhenAll(downloadTask, downloadPingsTask);
            var downloadBytes = downloadTask.Result;

            var uploadTask = RunPhase(token, UploadWorker, 2);
            var uploadPingsTask = MeasureSamplesDuring(token, status, "Upload");
            status("Measuring upload for 10 seconds…");
            await Task.WhenAll(uploadTask, uploadPingsTask);
            var uploadBytes = uploadTask.Result;

            token.ThrowIfCancellationRequested();
            var latency = Median(idle.Values);
            var jitter = idle.Values.Count > 1
                ? Median(idle.Values.Skip(1).Select((value, index) => Math.Abs(value - idle.Values[index])).ToList())
                : (double?)null;
            var allProbes = idle.Total + downloadPingsTask.Result.Total + uploadPingsTask.Result.Total;
            var failedProbes = idle.Failed + downloadPingsTask.Result.Failed + uploadPingsTask.Result.Failed;
            var elapsedSeconds = PhaseSeconds;
            return new SpeedTestResult
            {
                DownloadMbps = downloadBytes * 8d / elapsedSeconds / 1000000d,
                UploadMbps = uploadBytes * 8d / elapsedSeconds / 1000000d,
                IdleLatencyMs = latency,
                JitterMs = jitter,
                HttpProbeLossPercent = allProbes > 0
                    ? failedProbes * 100d / allProbes
                    : (double?)null,
                Edge = _edge,
            };
        }

        private static async Task<long> RunPhase(
            CancellationToken userToken,
            Func<CancellationToken, long> worker,
            int workerCount)
        {
            using (var phase = CancellationTokenSource.CreateLinkedTokenSource(userToken))
            {
                var workers = new Task<long>[workerCount];
                for (var index = 0; index < workers.Length; index++)
                {
                    workers[index] = Task.Factory.StartNew(
                        () => worker(phase.Token),
                        phase.Token,
                        TaskCreationOptions.LongRunning,
                        TaskScheduler.Default);
                }

                try
                {
                    await Task.Delay(TimeSpan.FromSeconds(PhaseSeconds), userToken);
                }
                catch (OperationCanceledException)
                {
                }

                phase.Cancel();
                var results = await Task.WhenAll(workers);
                userToken.ThrowIfCancellationRequested();
                return results.Sum();
            }
        }

        private static long DownloadWorker(CancellationToken token)
        {
            long totalBytes = 0;
            while (!token.IsCancellationRequested)
            {
                var request = CreateRequest(DownloadEndpoint + "?bytes=" + DownloadChunkBytes + "&test=" + Guid.NewGuid().ToString("N"));
                using (token.Register(request.Abort))
                {
                    try
                    {
                        using (var response = (HttpWebResponse)request.GetResponse())
                        {
                            EnsureSuccess(response);
                            RecordEdge(response);
                            using (var stream = response.GetResponseStream())
                            {
                                var buffer = new byte[65536];
                                int read;
                                while (!token.IsCancellationRequested && (read = stream.Read(buffer, 0, buffer.Length)) > 0)
                                {
                                    totalBytes += read;
                                }
                            }
                        }
                    }
                    catch (WebException)
                    {
                        if (token.IsCancellationRequested)
                        {
                            break;
                        }
                        throw;
                    }
                }
            }
            return totalBytes;
        }

        private static long UploadWorker(CancellationToken token)
        {
            long totalBytes = 0;
            var data = new byte[UploadChunkBytes];
            using (var random = RandomNumberGenerator.Create())
            {
                random.GetBytes(data);
            }

            while (!token.IsCancellationRequested)
            {
                var request = CreateRequest(UploadEndpoint + "?test=" + Guid.NewGuid().ToString("N"));
                request.Method = "POST";
                request.ContentType = "application/octet-stream";
                request.ContentLength = data.Length;
                using (token.Register(request.Abort))
                {
                    try
                    {
                        using (var stream = request.GetRequestStream())
                        {
                            stream.Write(data, 0, data.Length);
                        }
                        using (var response = (HttpWebResponse)request.GetResponse())
                        {
                            EnsureSuccess(response);
                            RecordEdge(response);
                            totalBytes += data.Length;
                        }
                    }
                    catch (WebException)
                    {
                        if (token.IsCancellationRequested)
                        {
                            break;
                        }
                        throw;
                    }
                }
            }
            return totalBytes;
        }

        private static async Task<ProbeSet> MeasureSamplesDuring(
            CancellationToken token,
            Action<string> status,
            string phase)
        {
            return await MeasureSamples(token, 5, status, phase + " loaded latency", PhaseSeconds);
        }

        private static async Task<ProbeSet> MeasureSamples(
            CancellationToken token,
            int count,
            Action<string> status,
            string label,
            int spacingSeconds = 0)
        {
            var probes = Enumerable.Range(0, count).Select(async index =>
            {
                if (spacingSeconds > 0 && index > 0)
                {
                    await Task.Delay(TimeSpan.FromSeconds(spacingSeconds * (double)index / count), token);
                }
                token.ThrowIfCancellationRequested();
                status(label + " (" + (index + 1) + " of " + count + ")…");
                try
                {
                    return (double?)await Task.Run(() => MeasureProbe(token), token);
                }
                catch (WebException)
                {
                    token.ThrowIfCancellationRequested();
                    return null;
                }
                catch (IOException)
                {
                    token.ThrowIfCancellationRequested();
                    return null;
                }
            }).ToArray();
            var outcomes = await Task.WhenAll(probes);
            var result = new ProbeSet { Total = outcomes.Length };
            result.Values.AddRange(outcomes.Where(value => value.HasValue).Select(value => value.Value));
            result.Failed = outcomes.Length - result.Values.Count;
            return result;
        }

        private static double MeasureProbe(CancellationToken token)
        {
            token.ThrowIfCancellationRequested();
            var request = CreateRequest(DownloadEndpoint + "?bytes=1&ping=" + Guid.NewGuid().ToString("N"));
            request.Timeout = 5000;
            var started = Stopwatch.StartNew();
            using (token.Register(request.Abort))
            using (var response = (HttpWebResponse)request.GetResponse())
            {
                EnsureSuccess(response);
                RecordEdge(response);
                using (var stream = response.GetResponseStream())
                {
                    if (stream.ReadByte() < 0)
                    {
                        throw new IOException("The latency probe returned no response body.");
                    }
                }
            }
            return started.Elapsed.TotalMilliseconds;
        }

        private static HttpWebRequest CreateRequest(string address)
        {
            var request = (HttpWebRequest)WebRequest.Create(address);
            request.CachePolicy = new System.Net.Cache.RequestCachePolicy(System.Net.Cache.RequestCacheLevel.NoCacheNoStore);
            request.Timeout = 15000;
            request.ReadWriteTimeout = 15000;
            request.UserAgent = "Hanvika-Speed-Test/1.0";
            return request;
        }

        private static void EnsureSuccess(HttpWebResponse response)
        {
            if ((int)response.StatusCode < 200 || (int)response.StatusCode >= 300)
            {
                throw new WebException("Speed-test server returned HTTP " + (int)response.StatusCode + ".");
            }
        }

        private static void RecordEdge(HttpWebResponse response)
        {
            var colo = response.Headers["cf-meta-colo"];
            if (String.IsNullOrWhiteSpace(colo))
            {
                var ray = response.Headers["cf-ray"];
                if (!String.IsNullOrWhiteSpace(ray) && ray.Contains("-"))
                {
                    colo = ray.Substring(ray.LastIndexOf('-') + 1);
                }
            }
            if (!String.IsNullOrWhiteSpace(colo))
            {
                lock (MetadataLock)
                {
                    _edge = "Cloudflare " + colo;
                }
            }
        }

        private static double Median(IList<double> values)
        {
            var ordered = values.OrderBy(value => value).ToArray();
            var middle = ordered.Length / 2;
            return ordered.Length % 2 == 1
                ? ordered[middle]
                : (ordered[middle - 1] + ordered[middle]) / 2d;
        }

        private sealed class ProbeSet
        {
            public readonly List<double> Values = new List<double>();
            public int Failed;
            public int Total;
        }
    }
}
