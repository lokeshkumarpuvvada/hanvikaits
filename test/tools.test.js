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
    const html = await response.text();
    assert.match(html, /Useful tools<\/a>/);
    assert.match(html, /data-tool-category="network"/);
    assert.match(html, /data-tool-category="security"/);
    assert.match(html, /data-tool-category="utility"/);
    assert.match(html, /data-tools-theme-toggle/);
    assert.match(html, /data-tools-config=/);
    assert.match(html, /Desktop Website \(legacy\)/);
    assert.match(html, /hanvikaits\/releases\/latest/);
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
    assert.match(scriptText, /planDownload/);
    assert.match(scriptText, /speed-test-gauge/);
    assert.match(scriptText, /logarithmic ticks at 0, 5, 10, 20, 30, 50, 100, 250, 500, 750, and 1000 Mbps/);
    assert.match(scriptText, /SPEED_GAUGE_PATH_LENGTH = 300/);
    assert.match(scriptText, /value: 5, label: '5'/);
    assert.match(scriptText, /value: 10, label: '10'/);
    assert.match(scriptText, /value: 20, label: '20'/);
    assert.match(scriptText, /value: 30, label: '30'/);
    assert.match(scriptText, /value: 50, label: '50'/);
    assert.match(scriptText, /value: 100, label: '100'/);
    assert.match(scriptText, /value: 250, label: '250'/);
    assert.match(scriptText, /value: 500, label: '500'/);
    assert.match(scriptText, /value: 750, label: '750'/);
    assert.match(scriptText, /label: '1k'/);
    assert.match(scriptText, /speedtest-gauge-needle/);
    assert.match(scriptText, /Math\.log10\(speedMbps \+ 1\) \/ Math\.log10\(SPEED_GAUGE_MAX_MBPS \+ 1\)/);
    assert.match(scriptText, /finally \{\s+if \(tool\.id === 'speed'\) \{\s+const needle = form\.querySelector\('#speedtest-gauge-needle'\);\s+if \(needle\) needle\.setAttribute\('transform', 'rotate\(0 120 125\)'\);/);
    assert.match(scriptText, /speed-test-chart/);
    assert.match(scriptText, /renderSpeedTestChart/);
    assert.match(scriptText, /recordSpeedChartSample/);
    assert.match(scriptText, /speedtest-probe-loss/);
    assert.match(scriptText, /this is not IP packet loss/);
    assert.match(scriptText, /Test server.*Cloudflare edge · automatic routing/);
    assert.match(scriptText, /cf-meta-ip/);
    assert.match(scriptText, /adaptiveTransferBytes/);
    assert.match(scriptText, /measureTimedDownload\(phaseDurationMs/);
    assert.match(scriptText, /measureTimedUpload\(phaseDurationMs/);
    assert.match(scriptText, /Average download: \$\{downloadSpeed\.toFixed\(2\)\} Mbps \(\$\{downloadTest\.seconds\.toFixed\(1\)\}-second timed test\)/);
    assert.match(scriptText, /Peak sampled download/);
    assert.match(scriptText, /Peak sampled upload/);
    assert.match(scriptText, /Idle ping: \$\{ping\.toFixed\(0\)\} ms \(median of 5 samples\)/);
    assert.match(scriptText, /downloadLatency/);
    assert.match(scriptText, /uploadLatency/);
    assert.match(scriptText, /rateConnection/);
    assert.match(scriptText, /Connection rating: \$\{rating\.label\}/);
    assert.match(scriptText, /10s each way/);
    assert.match(scriptText, /data-speedtest-copy/);
    assert.match(scriptText, /hanvikaits\/releases\/latest/);
    assert.match(scriptText, /Desktop Website \(legacy\)/);
    assert.match(scriptText, /Server selection: Cloudflare routes automatically/);
    assert.doesNotMatch(scriptText, /speedtest\.net\/api\/js\/servers/);
    assert.doesNotMatch(scriptText, /healthz\?test=/);
    assert.match(stylesheetText, /@media \(max-width: 600px\)/);
    assert.match(stylesheetText, /@media \(max-width: 600px\) and \(max-height: 650px\)/);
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
