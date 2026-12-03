const { isIP } = require('node:net');
const { setTimeout: delay } = require('node:timers/promises');

const defaultUrl = 'https://hanvikaits.onrender.com/healthz';
const timeoutMilliseconds = 150_000;
const attempts = 2;

function getUptimeUrl(value = process.env.UPTIME_URL) {
    let url;
    try {
        url = new URL(value || defaultUrl);
    } catch {
        throw new Error('UPTIME_URL must be a valid public HTTPS /healthz URL.');
    }

    if (url.protocol !== 'https:'
        || url.username
        || url.password
        || url.pathname !== '/healthz'
        || url.search
        || url.hash
        || isIP(url.hostname)
        || !url.hostname.includes('.')
        || url.hostname === 'localhost'
        || url.hostname.endsWith('.localhost')
        || url.hostname.endsWith('.local')) {
        throw new Error('UPTIME_URL must be a public HTTPS /healthz URL without credentials or query values.');
    }

    return url;
}

async function ping(url, fetchImplementation = fetch) {
    let response;
    try {
        response = await fetchImplementation(url, {
            headers: { Accept: 'application/json' },
            redirect: 'error',
            signal: AbortSignal.timeout(timeoutMilliseconds),
        });
    } catch (error) {
        if (error.name === 'TimeoutError' || error.name === 'AbortError') {
            throw new Error('Health check timed out.');
        }
        throw new Error('Health endpoint could not be reached.');
    }

    if (!response.ok) {
        throw new Error(`Health endpoint returned HTTP ${response.status}.`);
    }

    let body;
    try {
        body = await response.json();
    } catch {
        throw new Error('Health endpoint returned invalid JSON.');
    }
    if (!body || typeof body !== 'object' || body.status !== 'ok') {
        throw new Error('Health endpoint returned an unexpected status.');
    }
}

async function run() {
    const url = getUptimeUrl();
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
        const startedAt = Date.now();
        try {
            await ping(url);
            console.log(`Website health check passed in ${Date.now() - startedAt}ms.`);
            return;
        } catch (error) {
            console.error(`Health check attempt ${attempt} failed: ${error.message}`);
            if (attempt === attempts) throw error;
            await delay(15_000);
        }
    }
}

if (require.main === module) {
    run().catch((error) => {
        console.error(error.message);
        process.exitCode = 1;
    });
}

module.exports = { getUptimeUrl, ping };
