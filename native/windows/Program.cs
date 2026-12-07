using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Linq;
using System.Net;
using System.Security.Cryptography;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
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
        private readonly Label _networkIdentity;
        private readonly Label _serverIdentity;
        private readonly Label[] _values;
        private readonly Button _start;
        private readonly Button _cancel;
        private readonly SpeedGauge _gauge;
        private readonly QualityIndicator _webQuality;
        private readonly QualityIndicator _gamingQuality;
        private readonly QualityIndicator _streamingQuality;
        private CancellationTokenSource _cancellation;

    private void UpdateLiveSpeed(string phase, double speed)
    {
        if (IsDisposed || !IsHandleCreated)
        {
            return;
        }
        if (InvokeRequired)
        {
            BeginInvoke(new Action(() => UpdateLiveSpeed(phase, speed)));
            return;
        }

        _gauge.SetPhase(phase.ToUpperInvariant());
        _gauge.SetSpeed(speed);
        if (phase == "Download")
        {
            UpdateStreamingQuality(speed);
        }
    }

    private void UpdateGamingQuality(double? latency, double? jitter)
    {
        if (IsDisposed || !IsHandleCreated)
        {
            return;
        }
        if (InvokeRequired)
        {
            BeginInvoke(new Action(() => UpdateGamingQuality(latency, jitter)));
            return;
        }
        if (!latency.HasValue)
        {
            _gamingQuality.SetMetric(null, "Latency unavailable");
            return;
        }

        var jitterValue = jitter ?? 0;
        var score = Math.Max(0, Math.Min(100, 100 - latency.Value * 0.6 - jitterValue * 0.4));
        var grade = score >= 80 ? "Excellent" : score >= 60 ? "Good" : score >= 40 ? "Fair" : "Poor";
        _gamingQuality.SetMetric(score, grade + " · " + FormatMilliseconds(latency) + " idle");
    }

    private void UpdateWebQuality(double? latency)
    {
        if (IsDisposed || !IsHandleCreated)
        {
            return;
        }
        if (InvokeRequired)
        {
            BeginInvoke(new Action(() => UpdateWebQuality(latency)));
            return;
        }
        if (!latency.HasValue)
        {
            _webQuality.SetMetric(null, "Loaded response unavailable");
            return;
        }

        var score = Math.Max(0, Math.Min(100, (500 - latency.Value) / 4.5));
        var grade = score >= 80 ? "Very responsive" : score >= 60 ? "Responsive" : score >= 35 ? "Slow" : "Very slow";
        _webQuality.SetMetric(score, grade + " · " + FormatMilliseconds(latency) + " loaded");
    }

    private void UpdateStreamingQuality(double speed)
    {
        if (IsDisposed || !IsHandleCreated)
        {
            return;
        }
        if (InvokeRequired)
        {
            BeginInvoke(new Action(() => UpdateStreamingQuality(speed)));
            return;
        }

        var score = Math.Max(0, Math.Min(100, speed / 25 * 100));
        var grade = speed >= 25 ? "4K target" : speed >= 10 ? "1080p target" :
            speed >= 5 ? "720p target" : speed >= 2 ? "480p target" : "Below SD target";
        _streamingQuality.SetMetric(score, grade + " · " + FormatSpeed(speed));
    }

        public SpeedTestForm()
        {
            Text = "Speed Test";
            MinimumSize = new Size(900, 760);
            Size = new Size(1080, 900);
            StartPosition = FormStartPosition.CenterScreen;
            BackColor = Color.FromArgb(12, 17, 31);
            ForeColor = Color.FromArgb(239, 244, 255);
            Font = new Font("Segoe UI", 10F);

            var root = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                Padding = new Padding(24),
                ColumnCount = 1,
                RowCount = 8,
                BackColor = BackColor,
            };
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            root.RowStyles.Add(new RowStyle(SizeType.Absolute, 245F));
            root.RowStyles.Add(new RowStyle(SizeType.Absolute, 102F));
            root.RowStyles.Add(new RowStyle(SizeType.Percent, 100F));
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            Controls.Add(root);

            var title = new Label
            {
                Text = "Speed Test",
                AutoSize = true,
                Font = new Font("Segoe UI Semibold", 22F, FontStyle.Bold),
                ForeColor = Color.FromArgb(86, 240, 218),
                Margin = new Padding(0, 0, 0, 8),
            };
            root.Controls.Add(title, 0, 0);

            var networkInfo = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                Height = 52,
                ColumnCount = 2,
                RowCount = 1,
                Margin = new Padding(0, 0, 0, 8),
                BackColor = BackColor,
            };
            networkInfo.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 60F));
            networkInfo.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 40F));
            _networkIdentity = new Label
            {
                Text = "ISP / PROVIDER: Detecting…\r\nPUBLIC IP: Detecting…",
                Dock = DockStyle.Fill,
                AutoEllipsis = true,
                ForeColor = Color.FromArgb(203, 216, 236),
                TextAlign = ContentAlignment.MiddleLeft,
                Font = new Font("Segoe UI", 9F, FontStyle.Bold),
                Margin = new Padding(0),
            };
            _serverIdentity = new Label
            {
                Text = "TEST SERVER\r\nCloudflare · speed.cloudflare.com (automatic routing)",
                Dock = DockStyle.Fill,
                AutoEllipsis = true,
                ForeColor = Color.FromArgb(203, 216, 236),
                TextAlign = ContentAlignment.MiddleRight,
                Font = new Font("Segoe UI", 9F, FontStyle.Bold),
                Margin = new Padding(0),
            };
            networkInfo.Controls.Add(_networkIdentity, 0, 0);
            networkInfo.Controls.Add(_serverIdentity, 1, 0);
            root.Controls.Add(networkInfo, 0, 1);

            _status = new Label
            {
                Text = "Looking up your network before testing…",
                AutoSize = true,
                ForeColor = Color.FromArgb(185, 198, 219),
                Margin = new Padding(0, 0, 0, 18),
            };
            root.Controls.Add(_status, 0, 2);

            _gauge = new SpeedGauge
            {
                Dock = DockStyle.Fill,
                Margin = new Padding(0, 0, 0, 12),
                BackColor = Color.FromArgb(18, 25, 42),
            };
            root.Controls.Add(_gauge, 0, 3);

            var qualityPanel = new TableLayoutPanel
            {
                Dock = DockStyle.Fill,
                ColumnCount = 3,
                RowCount = 1,
                Margin = new Padding(0, 0, 0, 12),
                BackColor = BackColor,
            };
            qualityPanel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 33.333F));
            qualityPanel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 33.333F));
            qualityPanel.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 33.334F));
            _webQuality = new QualityIndicator("WEB BROWSING");
            _gamingQuality = new QualityIndicator("GAMING");
            _streamingQuality = new QualityIndicator("VIDEO STREAMING");
            qualityPanel.Controls.Add(_webQuality, 0, 0);
            qualityPanel.Controls.Add(_gamingQuality, 1, 0);
            qualityPanel.Controls.Add(_streamingQuality, 2, 0);
            root.Controls.Add(qualityPanel, 0, 4);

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
            root.Controls.Add(metrics, 0, 5);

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
            root.Controls.Add(buttons, 0, 6);

            var disclaimer = new Label
            {
                AutoSize = true,
                MaximumSize = new Size(980, 0),
                ForeColor = Color.FromArgb(160, 177, 205),
                Text = "Public IP and network-provider details are requested from Cloudflare for this lookup. " +
                    "Browsing, gaming, and streaming indicators are estimates, not guarantees. Measurements vary " +
                    "with your device, Wi-Fi/mobile network, VPN, and route. " +
                    "HTTP probe loss is not a measurement of IP packet loss. The edge code is an approximate " +
                    "Cloudflare point of presence, not a guaranteed physical server location. Test traffic is sent " +
                    "to speed.cloudflare.com; avoid running on a metered connection.",
            };
            root.Controls.Add(disclaimer, 0, 7);
            Shown += LoadNetworkIdentity;
        }

        private async void LoadNetworkIdentity(object sender, EventArgs e)
        {
            _start.Enabled = false;
            try
            {
                var identity = await SpeedTest.DetectIdentity();
                _networkIdentity.Text = "ISP / PROVIDER: " + identity.Provider +
                    "\r\nPUBLIC IP: " + identity.PublicIp;
                SetStatus("Network details detected (" + identity.Location +
                    "). Internet access is required to run a test.");
            }
            catch (Exception error)
            {
                _networkIdentity.Text = "ISP / PROVIDER: unavailable\r\nPUBLIC IP: unavailable";
                SetStatus("Network lookup unavailable: " + error.Message + " You can still try a speed test.");
            }
            finally
            {
                if (!IsDisposed)
                {
                    _start.Enabled = true;
                }
            }
        }

        private async void StartTest(object sender, EventArgs e)
        {
            _cancellation = new CancellationTokenSource();
            _start.Enabled = false;
            _cancel.Enabled = true;
            ClearValues();
            _gauge.SetPhase("PREPARING");
            _gauge.SetSpeed(0);
            _webQuality.SetMetric(null, "Measuring loaded response…");
            _gamingQuality.SetMetric(null, "Measuring latency…");
            _streamingQuality.SetMetric(null, "Measuring bandwidth…");

            try
            {
                var result = await Task.Run(
                    () => SpeedTest.Run(_cancellation.Token, SetStatus, UpdateLiveSpeed, UpdateGamingQuality, UpdateWebQuality));
                _values[0].Text = FormatSpeed(result.DownloadMbps);
                _values[1].Text = FormatSpeed(result.UploadMbps);
                _values[2].Text = FormatMilliseconds(result.IdleLatencyMs);
                _values[3].Text = FormatMilliseconds(result.JitterMs);
                _values[4].Text = result.HttpProbeLossPercent.HasValue
                    ? result.HttpProbeLossPercent.Value.ToString("0.#") + "% (HTTP)"
                    : "Unavailable";
                _values[5].Text = result.Edge;
                UpdateGamingQuality(result.IdleLatencyMs, result.JitterMs);
                UpdateWebQuality(result.DownloadLoadedLatencyMs);
                UpdateStreamingQuality(result.DownloadMbps);
                _gauge.SetPhase("COMPLETE");
                _gauge.SetSpeed(result.DownloadMbps);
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

    internal sealed class SpeedGauge : Control
    {
        private readonly System.Windows.Forms.Timer _animation;
        private double _targetSpeed;
        private double _displaySpeed;
        private string _phase = "READY";

        public SpeedGauge()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.UserPaint, true);
            _animation = new System.Windows.Forms.Timer { Interval = 30 };
            _animation.Tick += (sender, args) =>
            {
                var difference = _targetSpeed - _displaySpeed;
                _displaySpeed += Math.Abs(difference) < 0.1 ? difference : difference * 0.16;
                Invalidate();
            };
            _animation.Start();
        }

        public void SetPhase(string phase)
        {
            _phase = phase;
            Invalidate();
        }

        public void SetSpeed(double speed)
        {
            _targetSpeed = Math.Max(0, speed);
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            var centerX = Width / 2f;
            var centerY = Height * 0.91f;
            var radius = Math.Min(Width * 0.43f, Height * 0.76f);
            var arc = new RectangleF(centerX - radius, centerY - radius, radius * 2, radius * 2);
            var ratio = Math.Min(1d, _displaySpeed / 1000d);
            var sweep = (float)(180 * ratio);
            var accent = Color.FromArgb(86, 240, 218);
            using (var track = new Pen(Color.FromArgb(54, 73, 98), 13F))
            using (var active = new Pen(accent, 13F))
            using (var needle = new Pen(accent, 3F))
            using (var majorTick = new Pen(Color.FromArgb(203, 216, 236), 2F))
            using (var minorTick = new Pen(Color.FromArgb(110, 130, 158), 1F))
            using (var hub = new SolidBrush(accent))
            using (var headingFont = new Font("Segoe UI", 10F, FontStyle.Bold))
            using (var valueFont = new Font("Segoe UI Semibold", 27F, FontStyle.Bold))
            using (var scaleFont = new Font("Segoe UI", 8F))
            using (var mutedFont = new Font("Segoe UI", 9F))
            using (var textBrush = new SolidBrush(Color.FromArgb(239, 244, 255)))
            using (var mutedBrush = new SolidBrush(Color.FromArgb(160, 177, 205)))
            {
                track.StartCap = LineCap.Round;
                track.EndCap = LineCap.Round;
                active.StartCap = LineCap.Round;
                active.EndCap = LineCap.Round;
                e.Graphics.DrawArc(track, arc, 180, 180);
                if (sweep > 0.5F)
                {
                    e.Graphics.DrawArc(active, arc, 180, sweep);
                }

                for (var mark = 0; mark <= 1000; mark += 100)
                {
                    var markRatio = mark / 1000d;
                    var markAngle = Math.PI * (1 + markRatio);
                    var isMajor = mark % 200 == 0;
                    var innerRadius = radius - (isMajor ? 10 : 6);
                    var outerRadius = radius + (isMajor ? 8 : 4);
                    var innerX = centerX + (float)Math.Cos(markAngle) * innerRadius;
                    var innerY = centerY + (float)Math.Sin(markAngle) * innerRadius;
                    var outerX = centerX + (float)Math.Cos(markAngle) * outerRadius;
                    var outerY = centerY + (float)Math.Sin(markAngle) * outerRadius;
                    e.Graphics.DrawLine(isMajor ? majorTick : minorTick, innerX, innerY, outerX, outerY);

                    if (isMajor)
                    {
                        var label = mark.ToString();
                        var labelSize = e.Graphics.MeasureString(label, scaleFont);
                        var labelRadius = radius - 29;
                        var labelX = centerX + (float)Math.Cos(markAngle) * labelRadius;
                        var labelY = centerY + (float)Math.Sin(markAngle) * labelRadius;
                        e.Graphics.DrawString(label, scaleFont, mutedBrush,
                            labelX - labelSize.Width / 2, labelY - labelSize.Height / 2);
                    }
                }

                var angle = Math.PI * (1 + ratio);
                var needleLength = radius * 0.78f;
                var needleX = centerX + (float)Math.Cos(angle) * needleLength;
                var needleY = centerY + (float)Math.Sin(angle) * needleLength;
                e.Graphics.DrawLine(needle, centerX, centerY, needleX, needleY);
                e.Graphics.FillEllipse(hub, centerX - 7, centerY - 7, 14, 14);

                var heading = _phase + "  ·  LIVE BANDWIDTH";
                var headingSize = e.Graphics.MeasureString(heading, headingFont);
                e.Graphics.DrawString(heading, headingFont, mutedBrush,
                    centerX - headingSize.Width / 2, Height * 0.1f);
                var value = _displaySpeed.ToString("0.##") + " Mbps";
                var valueSize = e.Graphics.MeasureString(value, valueFont);
                e.Graphics.DrawString(value, valueFont, textBrush,
                    centerX - valueSize.Width / 2, Height * 0.48f);
                var hint = "Linear scale: 0-1000 Mbps · speed.cloudflare.com";
                var hintSize = e.Graphics.MeasureString(hint, mutedFont);
                e.Graphics.DrawString(hint, mutedFont, mutedBrush,
                    centerX - hintSize.Width / 2, Height * 0.72f);
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _animation.Dispose();
            }
            base.Dispose(disposing);
        }
    }

    internal sealed class QualityIndicator : Control
    {
        private readonly string _title;
        private double? _score;
        private string _metric = "Waiting for test";

        public QualityIndicator(string title)
        {
            _title = title;
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer |
                ControlStyles.UserPaint, true);
            BackColor = Color.FromArgb(25, 34, 54);
            Margin = new Padding(0, 0, 12, 0);
        }

        public void SetMetric(double? score, string metric)
        {
            _score = score;
            _metric = metric;
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            using (var titleFont = new Font("Segoe UI", 8.5F, FontStyle.Bold))
            using (var metricFont = new Font("Segoe UI", 8.5F))
            using (var titleBrush = new SolidBrush(Color.FromArgb(160, 177, 205)))
            using (var metricBrush = new SolidBrush(Color.FromArgb(239, 244, 255)))
            using (var trackBrush = new SolidBrush(Color.FromArgb(54, 73, 98)))
            using (var fillBrush = new SolidBrush(GetScoreColor(_score)))
            {
                e.Graphics.DrawString(_title, titleFont, titleBrush, 12, 8);
                var value = _score.HasValue
                    ? _score.Value.ToString("0") + "%  " + _metric
                    : _metric;
                TextRenderer.DrawText(e.Graphics, value, metricFont,
                    new Rectangle(12, 28, Math.Max(0, Width - 24), 22),
                    Color.FromArgb(239, 244, 255),
                    TextFormatFlags.EndEllipsis | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
                var bar = new Rectangle(12, Height - 20, Math.Max(0, Width - 24), 8);
                e.Graphics.FillRectangle(trackBrush, bar);
                if (_score.HasValue && bar.Width > 0)
                {
                    var fill = new Rectangle(bar.X, bar.Y,
                        (int)(bar.Width * Math.Max(0, Math.Min(100, _score.Value)) / 100), bar.Height);
                    e.Graphics.FillRectangle(fillBrush, fill);
                }
            }
        }

        private static Color GetScoreColor(double? score)
        {
            if (!score.HasValue)
            {
                return Color.FromArgb(86, 240, 218);
            }
            if (score.Value >= 70)
            {
                return Color.FromArgb(86, 240, 218);
            }
            return score.Value >= 40
                ? Color.FromArgb(255, 190, 85)
                : Color.FromArgb(255, 112, 112);
        }
    }

    internal sealed class NetworkIdentity
    {
        public string PublicIp;
        public string Provider;
        public string Location;
    }

    [DataContract]
    internal sealed class CloudflareMetadata
    {
        [DataMember(Name = "clientIp")]
        public string ClientIp { get; set; }

        [DataMember(Name = "asOrganization")]
        public string AsOrganization { get; set; }

        [DataMember(Name = "asn")]
        public int Asn { get; set; }

        [DataMember(Name = "region")]
        public string Region { get; set; }

        [DataMember(Name = "country")]
        public string Country { get; set; }
    }

    internal sealed class SpeedTestResult
    {
        public double DownloadMbps;
        public double UploadMbps;
        public double? IdleLatencyMs;
        public double? JitterMs;
        public double? DownloadLoadedLatencyMs;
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
        private const string MetadataEndpoint = "https://speed.cloudflare.com/meta";
        private static readonly object MetadataLock = new object();
        private static string _edge = "Not exposed";

        public static Task<NetworkIdentity> DetectIdentity()
        {
            return Task.Run(() =>
            {
                ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12;
                var request = CreateRequest(MetadataEndpoint);
                request.Timeout = 8000;
                request.ReadWriteTimeout = 8000;
                using (var response = (HttpWebResponse)request.GetResponse())
                {
                    EnsureSuccess(response);
                    var serializer = new DataContractJsonSerializer(typeof(CloudflareMetadata));
                    var metadata = (CloudflareMetadata)serializer.ReadObject(response.GetResponseStream());
                    if (metadata == null || String.IsNullOrWhiteSpace(metadata.ClientIp))
                    {
                        throw new InvalidOperationException("Cloudflare did not return a public IP address.");
                    }

                    var provider = String.IsNullOrWhiteSpace(metadata.AsOrganization)
                        ? "Not provided"
                        : metadata.AsOrganization;
                    if (metadata.Asn > 0)
                    {
                        provider += " (AS" + metadata.Asn + ")";
                    }
                    var location = String.Join(", ", new[] { metadata.Region, metadata.Country }
                        .Where(value => !String.IsNullOrWhiteSpace(value)));
                    return new NetworkIdentity
                    {
                        PublicIp = metadata.ClientIp,
                        Provider = provider,
                        Location = String.IsNullOrWhiteSpace(location) ? "Not provided" : location,
                    };
                }
            });
        }

        public static async Task<SpeedTestResult> Run(
            CancellationToken token,
            Action<string> status,
            Action<string, double> liveSpeed,
            Action<double?, double?> gamingQuality,
            Action<double?> webQuality)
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
            var idleLatency = Median(idle.Values);
            var idleJitter = idle.Values.Count > 1
                ? Median(idle.Values.Skip(1).Select((value, index) => Math.Abs(value - idle.Values[index])).ToList())
                : (double?)null;
            gamingQuality(idleLatency, idleJitter);

            var downloadTask = RunPhase(token, DownloadWorker, 3, "Download", liveSpeed);
            var downloadPingsTask = MeasureSamplesDuring(token, status, "Download", webQuality);
            status("Measuring download for 10 seconds…");
            await Task.WhenAll(downloadTask, downloadPingsTask);
            var downloadBytes = downloadTask.Result;
            var downloadLoadedLatency = downloadPingsTask.Result.Values.Count > 0
                ? (double?)Median(downloadPingsTask.Result.Values)
                : null;
            webQuality(downloadLoadedLatency);

            var uploadTask = RunPhase(token, UploadWorker, 2, "Upload", liveSpeed);
            var uploadPingsTask = MeasureSamplesDuring(token, status, "Upload");
            status("Measuring upload for 10 seconds…");
            await Task.WhenAll(uploadTask, uploadPingsTask);
            var uploadBytes = uploadTask.Result;

            token.ThrowIfCancellationRequested();
            var allProbes = idle.Total + downloadPingsTask.Result.Total + uploadPingsTask.Result.Total;
            var failedProbes = idle.Failed + downloadPingsTask.Result.Failed + uploadPingsTask.Result.Failed;
            var elapsedSeconds = PhaseSeconds;
            return new SpeedTestResult
            {
                DownloadMbps = downloadBytes * 8d / elapsedSeconds / 1000000d,
                UploadMbps = uploadBytes * 8d / elapsedSeconds / 1000000d,
                IdleLatencyMs = idleLatency,
                JitterMs = idleJitter,
                DownloadLoadedLatencyMs = downloadLoadedLatency,
                HttpProbeLossPercent = allProbes > 0
                    ? failedProbes * 100d / allProbes
                    : (double?)null,
                Edge = _edge,
            };
        }

        private static async Task<long> RunPhase(
            CancellationToken userToken,
            Func<CancellationToken, Action<long>, long> worker,
            int workerCount,
            string phaseName,
            Action<string, double> liveSpeed)
        {
            using (var phase = CancellationTokenSource.CreateLinkedTokenSource(userToken))
            {
                long measuredBytes = 0;
                var workers = new Task<long>[workerCount];
                for (var index = 0; index < workers.Length; index++)
                {
                    workers[index] = Task.Factory.StartNew(
                        () => worker(phase.Token, bytes => Interlocked.Add(ref measuredBytes, bytes)),
                        phase.Token,
                        TaskCreationOptions.LongRunning,
                        TaskScheduler.Default);
                }

                var timer = Stopwatch.StartNew();
                var previousTime = timer.ElapsedMilliseconds;
                var previousBytes = 0L;
                while (timer.Elapsed.TotalSeconds < PhaseSeconds && !userToken.IsCancellationRequested)
                {
                    try
                    {
                        await Task.Delay(250, userToken);
                    }
                    catch (OperationCanceledException)
                    {
                        break;
                    }

                    var currentTime = timer.ElapsedMilliseconds;
                    var currentBytes = Interlocked.Read(ref measuredBytes);
                    var elapsedMilliseconds = currentTime - previousTime;
                    if (elapsedMilliseconds > 0)
                    {
                        var speed = (currentBytes - previousBytes) * 8d * 1000d /
                            elapsedMilliseconds / 1000000d;
                        liveSpeed(phaseName, speed);
                    }
                    previousTime = currentTime;
                    previousBytes = currentBytes;
                }

                phase.Cancel();
                var results = await Task.WhenAll(workers);
                userToken.ThrowIfCancellationRequested();
                return results.Sum();
            }
        }

        private static long DownloadWorker(CancellationToken token, Action<long> reportBytes)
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
                                    reportBytes(read);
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

        private static long UploadWorker(CancellationToken token, Action<long> reportBytes)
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
                            reportBytes(data.Length);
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
            string phase,
            Action<double?> sample = null)
        {
            return await MeasureSamples(token, 5, status, phase + " loaded latency", PhaseSeconds, sample);
        }

        private static async Task<ProbeSet> MeasureSamples(
            CancellationToken token,
            int count,
            Action<string> status,
            string label,
            int spacingSeconds = 0,
            Action<double?> sample = null)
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
                    var value = (double?)await Task.Run(() => MeasureProbe(token), token);
                    if (sample != null)
                    {
                        sample(value);
                    }
                    return value;
                }
                catch (WebException)
                {
                    token.ThrowIfCancellationRequested();
                    if (sample != null)
                    {
                        sample(null);
                    }
                    return null;
                }
                catch (IOException)
                {
                    token.ThrowIfCancellationRequested();
                    if (sample != null)
                    {
                        sample(null);
                    }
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
