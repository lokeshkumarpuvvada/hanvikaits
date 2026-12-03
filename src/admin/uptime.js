const dns = require('node:dns/promises');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const { getPool } = require('./database');

const MIN_INTERVAL_MINUTES = 5;
const MAX_INTERVAL_MINUTES = 1440;
const MAX_UPTIME_TARGETS = 25;
const CHECK_INTERVAL_MILLISECONDS = 60_000;
const REQUEST_TIMEOUT_MILLISECONDS = 8000;
const CHECK_BATCH_SIZE = 5;
const activeChecks = new Set();

function uptimeError(message, status = 400) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function ipv4Number(address) {
    const octets = address.split('.').map(Number);
    if (octets.length !== 4 || octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) {
        return null;
    }
    return ((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0;
}

function isPublicAddress(address) {
    const family = net.isIP(address);
    if (family === 4) {
        const value = ipv4Number(address);
        const blockedRanges = [
            [0x00000000, 8],
            [0x0a000000, 8],
            [0x64400000, 10],
            [0x7f000000, 8],
            [0xa9fe0000, 16],
            [0xac100000, 12],
            [0xc0000000, 24],
            [0xc0000200, 24],
            [0xc0586300, 24],
            [0xc0a80000, 16],
            [0xc6120000, 15],
            [0xc6336400, 24],
            [0xcb007100, 24],
            [0xe0000000, 4],
            [0xf0000000, 4],
        ];
        return !blockedRanges.some(([network, bits]) => {
            const mask = (0xffffffff << (32 - bits)) >>> 0;
            return (value & mask) >>> 0 === (network & mask) >>> 0;
        });
    }

    if (family === 6) {
        const firstHextet = Number.parseInt(address.split(':')[0] || '0', 16);
        return firstHextet >= 0x2000 && firstHextet <= 0x3fff;
    }

    return false;
}

function normalizeUptimeTarget(value) {
    if (typeof value !== 'string' || value.trim().length === 0 || value.length > 2048) {
        throw uptimeError('Enter a website URL up to 2048 characters long.');
    }

    let url;
    try {
        url = new URL(value.trim());
    } catch {
        throw uptimeError('Enter a valid public HTTP or HTTPS website URL.');
    }

    const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    if (!['http:', 'https:'].includes(url.protocol)
        || !hostname
        || url.username
        || url.password
        || url.search
        || url.hash
        || hostname === 'localhost'
        || hostname.endsWith('.localhost')
        || hostname.endsWith('.local')
        || hostname.endsWith('.internal')
        || hostname.endsWith('.test')
        || hostname.endsWith('.invalid')
        || hostname.endsWith('.example')
        || (net.isIP(hostname) && !isPublicAddress(hostname))) {
        throw uptimeError('Use a public HTTP or HTTPS URL without credentials, query strings, or fragments.');
    }

    return url;
}

function normalizeIntervalMinutes(value) {
    if (!Number.isInteger(value) || value < MIN_INTERVAL_MINUTES || value > MAX_INTERVAL_MINUTES) {
        throw uptimeError(`Check interval must be between ${MIN_INTERVAL_MINUTES} minutes and 24 hours.`);
    }
    return value;
}

async function requestWebsite(url, address, timeoutMilliseconds) {
    const transport = url.protocol === 'https:' ? https : http;
    return new Promise((resolve, reject) => {
        const request = transport.request(url, {
            method: 'GET',
            headers: {
                Accept: '*/*',
                'User-Agent': 'HanvikaUptimeMonitor/1.0',
            },
            agent: false,
            lookup: (_hostname, options, callback) => {
                if (options.all) {
                    callback(null, [address]);
                } else {
                    callback(null, address.address, address.family);
                }
            },
        }, (response) => {
            const statusCode = response.statusCode || 0;
            response.destroy();
            resolve(statusCode);
        });

        request.setTimeout(timeoutMilliseconds, () => {
            request.destroy(new Error('Website request timed out.'));
        });
        request.once('error', reject);
        request.end();
    });
}

async function checkWebsite(value, {
    lookup = dns.lookup,
    requester = requestWebsite,
    now = Date.now,
} = {}) {
    const url = normalizeUptimeTarget(value);
    const startedAt = now();
    const finish = (status, httpStatus = null) => ({
        status,
        httpStatus: Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599 ? httpStatus : null,
        responseTimeMs: Math.max(0, now() - startedAt),
    });

    let addresses;
    try {
        if (net.isIP(url.hostname.replace(/^\[|\]$/g, ''))) {
            const address = url.hostname.replace(/^\[|\]$/g, '');
            addresses = [{ address, family: net.isIP(address) }];
        } else {
            addresses = await lookup(url.hostname, { all: true, verbatim: true });
        }
    } catch {
        return finish('offline');
    }

    if (!Array.isArray(addresses)
        || addresses.length === 0
        || addresses.some(({ address }) => typeof address !== 'string' || !isPublicAddress(address))) {
        return finish('offline');
    }

    const address = addresses.find((item) => item.family === 4) || addresses[0];
    try {
        const httpStatus = await requester(url, address, REQUEST_TIMEOUT_MILLISECONDS);
        return finish(httpStatus >= 200 && httpStatus < 400 ? 'online' : 'offline', httpStatus);
    } catch {
        return finish('offline');
    }
}

async function checkAndSaveUptimeTarget(pool, target, {
    checker = checkWebsite,
    skipIfActive = false,
} = {}) {
    const id = String(target.id);
    if (activeChecks.has(id)) {
        if (skipIfActive) return null;
        throw uptimeError('A website check is already running.', 409);
    }

    activeChecks.add(id);
    try {
        const result = await checker(target.url);
        const updated = await pool.query(
            `UPDATE uptime_targets
             SET last_status = $1, last_http_status = $2, last_response_ms = $3, last_checked_at = NOW()
             WHERE id = $4
             RETURNING id, url, interval_minutes AS "intervalMinutes",
                       last_status AS "lastStatus", last_http_status AS "lastHttpStatus",
                       last_response_ms AS "lastResponseMs", last_checked_at AS "lastCheckedAt"`,
            [result.status, result.httpStatus, result.responseTimeMs, id],
        );
        return updated.rows[0] || null;
    } finally {
        activeChecks.delete(id);
    }
}

async function runDueUptimeChecks(pool = getPool(), runCheck = checkAndSaveUptimeTarget) {
    const result = await pool.query(
        `SELECT id, url
         FROM uptime_targets
         WHERE last_checked_at IS NULL
            OR last_checked_at <= NOW() - (interval_minutes * INTERVAL '1 minute')
         ORDER BY last_checked_at ASC NULLS FIRST, created_at ASC
         LIMIT $1`,
        [MAX_UPTIME_TARGETS],
    );

    let checked = 0;
    for (let offset = 0; offset < result.rows.length; offset += CHECK_BATCH_SIZE) {
        const batch = result.rows.slice(offset, offset + CHECK_BATCH_SIZE);
        const outcomes = await Promise.allSettled(batch.map((target) => (
            runCheck(pool, target, { skipIfActive: true })
        )));
        outcomes.forEach((outcome, index) => {
            if (outcome.status === 'fulfilled' && outcome.value) {
                checked += 1;
            } else if (outcome.status === 'rejected') {
                console.error(`Scheduled uptime check failed for target ${batch[index].id}:`, outcome.reason);
            }
        });
    }

    return checked;
}

function startUptimeScheduler() {
    let checking = false;
    const run = async () => {
        if (checking) return;
        checking = true;
        try {
            const checked = await runDueUptimeChecks();
            if (checked > 0) console.log(`Uptime monitor checked ${checked} website(s).`);
        } catch (error) {
            console.error('Scheduled uptime check query failed:', error);
        } finally {
            checking = false;
        }
    };

    const timer = setInterval(run, CHECK_INTERVAL_MILLISECONDS);
    timer.unref();
    void run();
    return () => clearInterval(timer);
}

module.exports = {
    MAX_INTERVAL_MINUTES,
    MAX_UPTIME_TARGETS,
    MIN_INTERVAL_MINUTES,
    checkAndSaveUptimeTarget,
    checkWebsite,
    isPublicAddress,
    normalizeIntervalMinutes,
    normalizeUptimeTarget,
    requestWebsite,
    runDueUptimeChecks,
    startUptimeScheduler,
};
