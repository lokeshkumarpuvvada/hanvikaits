const assert = require('node:assert/strict');
const test = require('node:test');
const { getUptimeUrl, ping } = require('../scripts/uptime-ping');

test('uptime target defaults to the Render health endpoint and accepts custom HTTPS health URLs', () => {
    assert.equal(getUptimeUrl().href, 'https://hanvikaits.onrender.com/healthz');
    assert.equal(getUptimeUrl('https://status.example.com/healthz').href, 'https://status.example.com/healthz');
});

test('uptime target rejects non-public or non-health URLs', () => {
    for (const value of [
        'http://example.com/healthz',
        'https://user:password@example.com/healthz',
        'https://127.0.0.1/healthz',
        'https://example.com/',
        'https://example.com/healthz?token=secret',
    ]) {
        assert.throws(() => getUptimeUrl(value), /public HTTPS \/healthz URL/i);
    }
});

test('uptime ping only passes for a successful health response', async () => {
    const url = getUptimeUrl();
    let requestOptions;
    await ping(url, async (_url, options) => {
        requestOptions = options;
        return new Response(JSON.stringify({ status: 'ok' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
        });
    });
    assert.equal(requestOptions.redirect, 'error');
    await assert.rejects(
        ping(url, async () => new Response('unavailable', { status: 503 })),
        /HTTP 503/,
    );
    await assert.rejects(
        ping(url, async () => new Response(JSON.stringify({ status: 'warming' }), { status: 200 })),
        /unexpected status/,
    );
});
