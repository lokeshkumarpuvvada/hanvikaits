const assert = require('node:assert/strict');
const { once } = require('node:events');
const test = require('node:test');
const createApp = require('../src/app');

async function startApp(t) {
    const server = createApp().listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
        server.closeAllConnections();
    }));
    return `http://127.0.0.1:${server.address().port}`;
}

test('tools page renders navigation, tool categories, and local assets', async (t) => {
    const baseUrl = await startApp(t);
    const response = await fetch(`${baseUrl}/tools`);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /text\/html/);
    assert.match(response.headers.get('content-security-policy'), /https:\/\/cloudflare-dns\.com/);
    assert.match(response.headers.get('content-security-policy'), /https:\/\/api4\.ipify\.org/);
    assert.doesNotMatch(response.headers.get('content-security-policy'), /https:\/\/api64\.ipify\.org/);
    const html = await response.text();
    assert.match(html, /Useful tools<\/a>/);
    assert.match(html, /data-tool-category="network"/);
    assert.match(html, /data-tool-category="security"/);
    assert.match(html, /data-tool-category="utility"/);
    assert.match(html, /data-tools-theme-toggle/);
    assert.match(html, /data-tools-config=/);
    assert.match(html, /Desktop Website \(legacy\)/);
    assert.match(html, /hanvikaits\/releases\/latest/);
    assert.match(html, /Gets the public IPv4 from api4\.ipify\.org/);
    assert.match(html, /api4\.ipify\.org/);
    assert.doesNotMatch(html, /ISP lookup uses ipwho\.is/);
    assert.doesNotMatch(html, /api64\.ipify\.org/);
    assert.match(html, /Subnet Calculator/);
    assert.match(html, /Common Port Reference/);
    assert.match(html, /LibreSpeed/);
    assert.match(html, /NetBox/);
    assert.match(html, /Gatus/);
    assert.match(html, /LibreHardwareMonitor/);
    assert.match(html, /BSD-3-Clause/);
    assert.match(html, /Download note:/);
    assert.match(html, /does not redistribute third-party binaries/);
    assert.match(html, /Official releases/);
    assert.match(html, /\/js\/tools\.js\?v=/);
    assert.match(html, /\/css\/tools\.css\?v=/);

    const [script, stylesheet] = await Promise.all([
        fetch(`${baseUrl}/js/tools.js`),
        fetch(`${baseUrl}/css/tools.css`),
    ]);
    assert.equal(script.status, 200);
    assert.equal(stylesheet.status, 200);
    const scriptText = await script.text();
    const stylesheetText = await stylesheet.text();
    assert.match(scriptText, /tool-card-details/);
    assert.match(scriptText, /escapeHtml/);
    assert.doesNotMatch(scriptText, /title: 'Port Scanner'/);
    assert.match(scriptText, /speed-test-gauge/);
    assert.doesNotMatch(scriptText, /Cloudflare · speed\.cloudflare\.com \(automatic routing\)|TEST SERVER|speedtest-server/);
    assert.doesNotMatch(scriptText, /ISP \/ PROVIDER|Rate limited|loadSpeedTestNetworkDetails/);
    assert.doesNotMatch(scriptText, /Arrange sections|Drag sections|data-speed-layout|speedTestLayoutStorageKey|initSpeedTestLayoutEditor/);
    assert.ok(scriptText.indexOf('<div class="speed-test-visuals">') < scriptText.indexOf('<button class="tool-action speed-test-go"'));
    assert.match(scriptText, /https:\/\/ipwho\.is\//);
    assert.match(scriptText, /class="speed-test-public-ip"[\s\S]*?<span>PUBLIC IPv4<\/span>[\s\S]*?id="speedtest-public-ip"[\s\S]*?id="speedtest-isp"[\s\S]*?id="speedtest-location"/);
    assert.match(scriptText, /https:\/\/api4\.ipify\.org\?format=json/);
    assert.match(scriptText, /async function fetchPublicIpv4\(\)/);
    assert.match(scriptText, /async function lookupMyIpDetails\(\)/);
    assert.match(scriptText, /case 'ip': \{\s+const details = await lookupMyIpDetails\(\)/);
    assert.match(scriptText, /Location lookup was rate-limited/);
    assert.match(scriptText, /const details = await lookupMyIpDetails\(\)/);
    assert.match(scriptText, /details\.city/);
    assert.match(scriptText, /details\.region/);
    assert.match(scriptText, /details\.country/);
    assert.match(scriptText, /window\.addEventListener\('online', refreshSpeedTestNetworkDetailsIfOpen\)/);
    assert.match(scriptText, /navigator\.connection\?\.addEventListener\('change', refreshSpeedTestNetworkDetailsIfOpen\)/);
    assert.match(scriptText, /document\.addEventListener\('visibilitychange'/);
    assert.match(scriptText, /const networkDetails = await refreshSpeedTestNetworkDetails\(\)/);
    assert.ok(scriptText.indexOf('const networkDetails = await refreshSpeedTestNetworkDetails()') < scriptText.indexOf('const phaseDurationMs = 10_000'));
    assert.match(scriptText, /networkDetails\.isp/);
    assert.match(scriptText, /Test traffic will use this IP\./);
    assert.doesNotMatch(scriptText, /Not rated|speedtest-rating|rateConnection/);
    assert.doesNotMatch(scriptText, /api64\.ipify|speedtest-ip|speedtest-edge|speedtest-header-isp|APPROX\. LOCATION|CLOUDFLARE EDGE PoP/);
    assert.match(scriptText, /const roundCount = 3/);
    assert.match(scriptText, /Median of 3 rounds/);
    assert.match(scriptText, /function medianSpeedChartSamples/);
    assert.match(scriptText, /form\.querySelector\('\.speed-test-panel'\)\?\.classList\.toggle\('is-running', loading\)/);
    assert.match(scriptText, /linear 0 to 1000 Mbps scale, marked every 100 Mbps and labeled every 200 Mbps/);
    assert.match(scriptText, /SPEED_GAUGE_PATH_LENGTH = 300/);
    assert.match(scriptText, /const value = index \* 100/);
    assert.match(scriptText, /const major = value % 200 === 0/);
    assert.match(scriptText, /value === SPEED_GAUGE_MAX_MBPS \? '1k'/);
    assert.match(scriptText, /speedtest-gauge-needle/);
    assert.match(scriptText, /Math\.min\(1, speedMbps \/ SPEED_GAUGE_MAX_MBPS\)/);
    assert.doesNotMatch(scriptText, /Math\.log10\(speedMbps/);
    assert.match(scriptText, /finally \{\s+if \(tool\.id === 'speed'\) \{\s+const needle = form\.querySelector\('#speedtest-gauge-needle'\);\s+if \(needle\) needle\.setAttribute\('transform', 'rotate\(0 120 125\)'\);/);
    assert.match(scriptText, /speed-test-chart/);
    assert.match(scriptText, /renderSpeedTestChart/);
    assert.match(scriptText, /recordSpeedChartSample/);
    assert.match(scriptText, /speedtest-probe-loss/);
    assert.match(scriptText, /HTTP only, not IP packet loss/);
    assert.match(scriptText, /https:\/\/speed\.cloudflare\.com\/__down/);
    assert.doesNotMatch(scriptText, /cf-meta-ip|cf-ray/);
    assert.match(scriptText, /adaptiveTransferBytes/);
    assert.match(scriptText, /measureTimedDownload\(phaseDurationMs/);
    assert.match(scriptText, /measureTimedUpload\(phaseDurationMs/);
    assert.match(scriptText, /downloadLatency/);
    assert.match(scriptText, /uploadLatency/);
    assert.match(scriptText, /median\(roundResults\.map\(\(result\) => result\.downloadSpeed\)\)/);
    assert.match(scriptText, /median\(roundResults\.map\(\(result\) => result\.uploadSpeed\)\)/);
    assert.doesNotMatch(scriptText, /class="speed-test-options"|name="lookupIsp"|planDownload|planUpload|data-speedtest-copy|10s each way|Server and privacy details/);
    assert.doesNotMatch(scriptText, /<span>CONNECTION RATING<\/span>/);
    assert.doesNotMatch(scriptText, /speedtest-rating-note/);
    assert.doesNotMatch(scriptText, /speedtest\.net\/api\/js\/servers/);
    assert.doesNotMatch(scriptText, /healthz\?test=/);
    assert.match(stylesheetText, /@media \(max-width: 600px\)/);
    assert.match(stylesheetText, /@media \(max-width: 600px\) and \(max-height: 650px\)/);
    assert.match(stylesheetText, /\.tool-dialog-content--speed\s*\{[^}]*overflow-y: auto;/s);
    assert.doesNotMatch(stylesheetText, /\.tool-dialog-content--speed\s*\{[^}]*overflow: hidden;/s);
    assert.match(stylesheetText, /\.speed-test-panel\s*\{[^}]*justify-content: flex-start;/s);
    assert.match(stylesheetText, /\.speed-test-panel\s*\{[^}]*gap: \.65rem;[^}]*padding: clamp\(\.75rem, 2vw, 1\.1rem\);/s);
    assert.match(stylesheetText, /\.speed-test-panel\s*\{[^}]*width: 100%;[^}]*min-width: 0;/s);
    assert.match(stylesheetText, /\.tool-dialog-content--speed\s*\{[^}]*padding: clamp\(\.65rem, 2vw, 1\.25rem\);/s);
    assert.match(stylesheetText, /\.speed-test-gauge\s*\{[^}]*border: 1px solid var\(--tools-border\);[^}]*border-radius: 16px;/s);
    assert.match(stylesheetText, /\.speed-test-public-ip\s*\{/);
    assert.doesNotMatch(stylesheetText, /speed-test-rating/);
    assert.match(stylesheetText, /\.speed-test-primary-metrics\s*\{[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/s);
    assert.match(stylesheetText, /\.speed-test-go\s*\{[^}]*position: absolute;/s);
    assert.match(stylesheetText, /@keyframes speed-test-ready-pulse/);
    assert.match(stylesheetText, /@media \(prefers-reduced-motion: reduce\)/);
    assert.doesNotMatch(stylesheetText, /\.speed-test-chart\s*\{[^}]*display:\s*none;/s);
    assert.match(stylesheetText, /@media \(max-width: 600px\)[\s\S]*?\.speed-test-chart\s*\{\s*min-height: 132px;/);
    assert.match(stylesheetText, /grid-column: 1 \/ -1;\s+grid-row: 1;\s+white-space: nowrap;\s+line-height: 1\.15;/);
    assert.match(stylesheetText, /grid-template-rows: auto auto;\s+row-gap: \.15rem;/);
    assert.match(stylesheetText, /@media \(min-width: 601px\) and \(max-width: 760px\)[\s\S]*?\.speed-test-visuals\s*\{\s*grid-template-columns: minmax\(0, \.92fr\) minmax\(0, 1\.08fr\);/);
    assert.match(stylesheetText, /\.tool-dialog-content--speed\s*\{[^}]*justify-content: flex-start;/);
    assert.match(stylesheetText, /\.tool-dialog-content--speed form\s*\{[^}]*flex-direction: column;[^}]*align-items: stretch;/);
    assert.match(stylesheetText, /\.speed-test-go\s*\{[^}]*top: 92%;/);
    assert.match(stylesheetText, /\.speed-test-secondary-metrics\s*\{[^}]*margin-top: 2rem;/);
    assert.match(stylesheetText, /\.speed-test-secondary-metrics\s*\{[^}]*grid-template-columns: repeat\(5, minmax\(0, 1fr\)\);/);
    assert.match(stylesheetText, /@media \(max-width: 600px\)[\s\S]*?\.speed-test-secondary-metrics\s*\{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/);
    assert.doesNotMatch(stylesheetText, /speed-test-layout|is-layout-editing/);
    assert.match(stylesheetText, /@media \(max-height: 550px\)[\s\S]*?\.speed-test-panel\s*\{[^}]*flex: 0 0 auto;[^}]*overflow: visible;/);
    assert.match(stylesheetText, /@media \(max-width: 760px\) and \(max-height: 420px\)[\s\S]*?\.speed-test-visuals\s*\{[^}]*max-height: 105px;/);
    assert.match(stylesheetText, /@media \(max-width: 760px\) and \(max-height: 420px\)[\s\S]*?\.speed-test-secondary-metrics\s*\{[^}]*margin-top: \.35rem;/);
    assert.match(stylesheetText, /\.speed-test-visuals/);
    assert.match(stylesheetText, /\.speed-test-chart-line--download/);
});

test('hash API returns supported digests and rejects oversized input', async (t) => {
    const baseUrl = await startApp(t);
    const response = await fetch(`${baseUrl}/api/tools/hash`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'Hanvika ✓' }),
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
        md5: '72d85fce4b19da07f7d1151b511b25ad',
        sha256: '272d6c29b8e4d823f8f3abd65a2473452406168b2820376df73028566ed17d51',
        sha512: 'ce431186ec810d791de958694e59925c71d76797f924fb17261a5a3fbeada69b0200cac33e358e7f2f437a321a5a544f3e10630c1cffe7f3dee35bf98663fcdd',
    });

    const invalid = await fetch(`${baseUrl}/api/tools/hash`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: 'x'.repeat(8193) }),
    });
    assert.equal(invalid.status, 400);

    const malformed = await fetch(`${baseUrl}/api/tools/hash`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{',
    });
    assert.equal(malformed.status, 400);
    assert.deepEqual(await malformed.json(), { error: 'Invalid JSON request body.' });
});
