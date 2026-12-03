const dns = require('node:dns/promises');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const { sanitizePage } = require('./pages');
const { isPublicAddress, normalizeUptimeTarget } = require('./uptime');

const REQUEST_TIMEOUT_MILLISECONDS = 8000;
const MAX_REFERENCE_BYTES = 1_000_000;
const MAX_REFERENCE_HEADINGS = 5;

function pageImportError(message, status = 400) {
    const error = new Error(message);
    error.status = status;
    return error;
}

function decodeHtmlText(value) {
    const namedEntities = {
        amp: '&',
        apos: "'",
        gt: '>',
        lt: '<',
        nbsp: ' ',
        quot: '"',
    };

    return value
        .replace(/&#x([0-9a-f]{1,6});?/gi, (match, hex) => {
            const codePoint = Number.parseInt(hex, 16);
            return codePoint > 0 && codePoint <= 0x10ffff
                ? String.fromCodePoint(codePoint)
                : ' ';
        })
        .replace(/&#([0-9]{1,7});?/g, (match, decimal) => {
            const codePoint = Number.parseInt(decimal, 10);
            return codePoint > 0 && codePoint <= 0x10ffff
                ? String.fromCodePoint(codePoint)
                : ' ';
        })
        .replace(/&([a-z]+);/gi, (match, name) => namedEntities[name.toLowerCase()] || ' ');
}

function visibleText(value) {
    return decodeHtmlText(value.replace(/<[^>]*>/g, ' '))
        .replace(/\s+/g, ' ')
        .trim();
}

function parseReferenceHtml(value) {
    const markup = value
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<(script|style|noscript|svg|iframe|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
    const titleMatch = markup.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i);
    const title = titleMatch ? visibleText(titleMatch[1]) : '';
    const headings = [];
    const headingPattern = /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]\s*>/gi;
    let headingMatch = headingPattern.exec(markup);

    while (headingMatch && headings.length < MAX_REFERENCE_HEADINGS) {
        const heading = visibleText(headingMatch[1]);
        if (heading.length >= 3 && heading.length <= 120
            && heading.toLowerCase() !== title.toLowerCase()
            && !headings.some((item) => item.toLowerCase() === heading.toLowerCase())) {
            headings.push(heading);
        }
        headingMatch = headingPattern.exec(markup);
    }

    return { title, headings };
}

function requestReferencePage(url, address, timeoutMilliseconds, maxBytes) {
    const transport = url.protocol === 'https:' ? https : http;
    return new Promise((resolve, reject) => {
        const request = transport.request(url, {
            method: 'GET',
            headers: {
                Accept: 'text/html,application/xhtml+xml',
                'User-Agent': 'HanvikaPageBuilder/1.0',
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
            response.once('error', reject);
            const statusCode = response.statusCode || 0;
            if (statusCode < 200 || statusCode >= 300) {
                response.destroy();
                reject(pageImportError(statusCode >= 300 && statusCode < 400
                    ? 'The source website redirected. Enter its final URL instead.'
                    : `The source website returned HTTP ${statusCode}.`, 422));
                return;
            }

            const contentType = String(response.headers['content-type'] || '')
                .split(';')[0]
                .trim()
                .toLowerCase();
            if (!['text/html', 'application/xhtml+xml'].includes(contentType)) {
                response.destroy();
                reject(pageImportError('The source URL must return an HTML page.', 422));
                return;
            }

            const contentLength = Number(response.headers['content-length']);
            if (Number.isFinite(contentLength) && contentLength > maxBytes) {
                response.destroy();
                reject(pageImportError('The source page is larger than 1 MB.', 413));
                return;
            }

            const chunks = [];
            let byteLength = 0;
            response.on('data', (chunk) => {
                byteLength += chunk.length;
                if (byteLength > maxBytes) {
                    response.destroy();
                    reject(pageImportError('The source page is larger than 1 MB.', 413));
                    return;
                }
                chunks.push(chunk);
            });
            response.once('end', () => resolve({
                statusCode,
                contentType,
                body: Buffer.concat(chunks).toString('utf8'),
            }));
        });

        request.setTimeout(timeoutMilliseconds, () => {
            request.destroy(pageImportError('The source website request timed out.', 504));
        });
        request.once('error', reject);
        request.end();
    });
}

async function readPublicReference(value, {
    lookup = dns.lookup,
    requester = requestReferencePage,
} = {}) {
    const url = normalizeUptimeTarget(value);
    if (url.port) {
        throw pageImportError('Use a website on the standard HTTP or HTTPS port.');
    }

    const hostname = url.hostname.replace(/^\[|\]$/g, '');
    let addresses;
    try {
        addresses = net.isIP(hostname)
            ? [{ address: hostname, family: net.isIP(hostname) }]
            : await lookup(hostname, { all: true, verbatim: true });
    } catch {
        throw pageImportError('Could not resolve the public source website.');
    }

    if (!Array.isArray(addresses)
        || addresses.length === 0
        || addresses.some(({ address }) => typeof address !== 'string' || !isPublicAddress(address))) {
        throw pageImportError('The source website must resolve only to public IP addresses.');
    }

    const address = addresses.find((item) => item.family === 4) || addresses[0];
    let response;
    try {
        response = await requester(url, address, REQUEST_TIMEOUT_MILLISECONDS, MAX_REFERENCE_BYTES);
    } catch (error) {
        if (error && Number.isInteger(error.status)) throw error;
        const message = error instanceof Error ? error.message : 'The request failed.';
        throw pageImportError(`Could not read the source website: ${message}`, 422);
    }

    if (response && response.statusCode >= 300 && response.statusCode < 400) {
        throw pageImportError('The source website redirected. Enter its final URL instead.', 422);
    }
    if (!response || response.statusCode < 200 || response.statusCode >= 300) {
        throw pageImportError('The source website did not return a successful page.', 422);
    }
    if (!['text/html', 'application/xhtml+xml'].includes(response.contentType)) {
        throw pageImportError('The source URL must return an HTML page.', 422);
    }
    if (typeof response.body !== 'string' || Buffer.byteLength(response.body, 'utf8') > MAX_REFERENCE_BYTES) {
        throw pageImportError('The source page is larger than 1 MB.', 413);
    }

    const metadata = parseReferenceHtml(response.body);
    if (!metadata.title && metadata.headings.length === 0) {
        throw pageImportError('No page title or section headings were found. Try a public HTML page.');
    }

    return { url, ...metadata };
}

function slugifyPageTitle(title) {
    return title.toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 80)
        .replace(/-+$/g, '');
}

function optionalText(value, label, maximumLength) {
    if (value === undefined || value === null) return '';
    if (typeof value !== 'string') {
        throw pageImportError(`${label} must be text.`);
    }
    if (value.length > maximumLength) {
        throw pageImportError(`${label} must be no more than ${maximumLength} characters.`);
    }
    return value.trim();
}

function buildImportedBlocks(title, headings, pageType = 'main') {
    const team = pageType === 'standalone' ? 'your team' : 'our team';
    const topics = headings
        .filter((heading) => heading.toLowerCase() !== title.toLowerCase())
        .slice(0, MAX_REFERENCE_HEADINGS);
    if (topics.length === 0) topics.push('Getting started');

    const blocks = [
        { type: 'heading', level: 2, text: 'Overview' },
        {
            type: 'paragraph',
            text: `Explore ${title} and the topics visitors may want to know about. Contact ${team} for accurate information tailored to your needs.`,
        },
    ];

    for (const topic of topics) {
        blocks.push(
            { type: 'heading', level: 2, text: topic },
            {
                type: 'paragraph',
                text: `Learn about ${topic} in the context of ${title}. ${team[0].toUpperCase()}${team.slice(1)} can provide details relevant to your requirements.`,
            },
        );
    }

    blocks.push(
        { type: 'heading', level: 2, text: 'Next steps' },
        {
            type: 'paragraph',
            text: `Share your goals and requirements with ${team} to discuss the right next step.`,
        },
    );
    if (pageType !== 'standalone') {
        blocks.push({ type: 'link', text: 'Contact our team', url: '/#contact' });
    }
    return blocks;
}

async function createPageFromReference(input, options) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw pageImportError('Page import details must be a JSON object.');
    }

    const suppliedTitle = optionalText(input.title, 'Page title', 120);
    const suppliedSlug = optionalText(input.slug, 'Page URL', 80);
    const suppliedSubdomain = optionalText(input.subdomain, 'Page subdomain', 63);
    const navLabel = optionalText(input.navLabel, 'Navigation label', 50);
    if (!['main', 'standalone'].includes(input.pageType)) {
        throw pageImportError('Choose whether this page belongs to the main website or is standalone.');
    }
    const reference = await readPublicReference(input.sourceUrl, options);
    const title = suppliedTitle || reference.title || reference.headings[0] || reference.url.hostname;
    const slug = (suppliedSlug || slugifyPageTitle(title) || slugifyPageTitle(reference.url.hostname) || 'imported-page')
        .toLowerCase();
    const subdomain = suppliedSubdomain ? suppliedSubdomain.toLowerCase() : null;

    const page = sanitizePage({
        title,
        slug,
        subdomain,
        pageType: input.pageType,
        layout: input.layout,
        navLabel,
        status: 'published',
        blocks: buildImportedBlocks(title, reference.headings, input.pageType),
    });

    return { page, sourceHostname: reference.url.hostname };
}

module.exports = {
    buildImportedBlocks,
    createPageFromReference,
    parseReferenceHtml,
    readPublicReference,
};
