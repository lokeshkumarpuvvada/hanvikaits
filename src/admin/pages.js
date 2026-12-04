function invalid(message) {
    const error = new Error(message);
    error.status = 400;
    return error;
}

function text(value, label, maximumLength, allowEmpty) {
    if (typeof value !== 'string'
        || (!allowEmpty && value.trim().length === 0)
        || value.length > maximumLength) {
        throw invalid(`${label} must be ${allowEmpty ? 'a string' : 'a non-empty string'} under ${maximumLength} characters.`);
    }
    return value.trim();
}

const reservedSubdomains = new Set(['admin', 'api', 'mail', 'www']);
const pageTypes = new Set(['main', 'standalone']);
const headerTemplates = new Set(['minimal', 'navigation', 'centered']);
const footerTemplates = new Set(['minimal', 'contact', 'links']);
const themeFontPresets = Object.freeze({
    modern: {
        body: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        display: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    },
    editorial: {
        body: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        display: 'Georgia, "Times New Roman", serif',
    },
    technical: {
        body: '"Segoe UI", ui-sans-serif, system-ui, sans-serif',
        display: 'Consolas, "Liberation Mono", monospace',
    },
});

function isSafePageUrl(url) {
    const isInternal = url.startsWith('/')
        && !url.startsWith('//')
        && !url.includes('\\')
        && !/[\u0000-\u001f\u007f]/.test(url);
    if (isInternal) return true;

    try {
        const parsed = new URL(url);
        return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
    } catch {
        return false;
    }
}

function getCustomDomain() {
    const configuredDomain = process.env.CUSTOM_DOMAIN;
    if (!configuredDomain) return null;

    const domain = configuredDomain.trim().toLowerCase();
    const validDomain = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))+$/;
    if (!validDomain.test(domain) || domain === 'onrender.com' || domain.endsWith('.onrender.com')) {
        const error = new Error('CUSTOM_DOMAIN must be a custom root domain without a scheme, path, or wildcard.');
        error.status = 503;
        throw error;
    }

    return domain;
}

function getPageSubdomain(hostname, customDomain = getCustomDomain()) {
    if (!customDomain || typeof hostname !== 'string') return null;

    const host = hostname.toLowerCase().replace(/\.$/, '');
    const suffix = `.${customDomain}`;
    if (!host.endsWith(suffix)) return null;

    const subdomain = host.slice(0, -suffix.length);
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(subdomain)
        || reservedSubdomains.has(subdomain)) {
        return null;
    }

    return subdomain;
}

function sanitizePageLayout(input, title) {
    if (input !== undefined && input !== null
        && (typeof input !== 'object' || Array.isArray(input))) {
        throw invalid('Page header and footer settings must be a JSON object.');
    }
    const source = input || {};
    const headerTemplate = source.headerTemplate === undefined ? 'minimal' : source.headerTemplate;
    const footerTemplate = source.footerTemplate === undefined ? 'minimal' : source.footerTemplate;
    if (!headerTemplates.has(headerTemplate)) {
        throw invalid('Choose a supported standalone page header template.');
    }
    if (!footerTemplates.has(footerTemplate)) {
        throw invalid('Choose a supported standalone page footer template.');
    }

    const layout = {
        headerTemplate,
        footerTemplate,
        brandName: source.brandName === undefined || source.brandName === ''
            ? title
            : text(source.brandName, 'Page brand name', 120),
        tagline: source.tagline === undefined
            ? ''
            : text(source.tagline, 'Header tagline', 160, true),
        footerText: source.footerText === undefined
            ? ''
            : text(source.footerText, 'Footer text', 500, true),
        footerLinkText: source.footerLinkText === undefined
            ? ''
            : text(source.footerLinkText, 'Footer link text', 120, true),
        footerLinkUrl: source.footerLinkUrl === undefined
            ? ''
            : text(source.footerLinkUrl, 'Footer link URL', 2048, true),
    };

    if (Boolean(layout.footerLinkText) !== Boolean(layout.footerLinkUrl)) {
        throw invalid('Footer link text and URL must both be provided.');
    }
    if (layout.footerLinkUrl && !isSafePageUrl(layout.footerLinkUrl)) {
        throw invalid('Footer link must use a site path or HTTPS URL.');
    }
    if (Buffer.byteLength(JSON.stringify(layout), 'utf8') > 12000) {
        throw invalid('Page header and footer settings are too large.');
    }
    return layout;
}

function sanitizePage(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw invalid('Page must be a JSON object.');
    }

    const title = text(input.title, 'Page title', 120);
    const pageType = input.pageType === undefined ? 'main' : input.pageType;
    if (!pageTypes.has(pageType)) {
        throw invalid('Page type must be main or standalone.');
    }
    const layout = sanitizePageLayout(input.layout, title);
    const slug = text(input.slug, 'Page URL', 80).toLowerCase();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
        throw invalid('Page URL must use lowercase letters, numbers, and single hyphens.');
    }
    const subdomain = input.subdomain === undefined || input.subdomain === null || input.subdomain === ''
        ? null
        : text(input.subdomain, 'Page subdomain', 63).toLowerCase();
    if (subdomain !== null
        && (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(subdomain)
            || reservedSubdomains.has(subdomain))) {
        throw invalid('Page subdomain must be one DNS label and cannot be a reserved host.');
    }
    if (input.status !== undefined && !['draft', 'published'].includes(input.status)) {
        throw invalid('Page status must be draft or published.');
    }

    if (!Array.isArray(input.blocks) || input.blocks.length < 1 || input.blocks.length > 30) {
        throw invalid('A page must contain between 1 and 30 content blocks.');
    }

    const blocks = input.blocks.map((block, index) => {
        if (!block || typeof block !== 'object' || Array.isArray(block)) {
            throw invalid(`Content block ${index + 1} is invalid.`);
        }

        if (block.type === 'heading') {
            if (![2, 3].includes(block.level)) {
                throw invalid(`Heading ${index + 1} must use level 2 or 3.`);
            }
            return {
                type: 'heading',
                level: block.level,
                text: text(block.text, `Heading ${index + 1}`, 180),
            };
        }

        if (block.type === 'paragraph') {
            return {
                type: 'paragraph',
                text: text(block.text, `Paragraph ${index + 1}`, 3000),
            };
        }

        if (block.type === 'list') {
            if (!Array.isArray(block.items) || block.items.length < 1 || block.items.length > 30) {
                throw invalid(`List ${index + 1} must contain between 1 and 30 items.`);
            }
            return {
                type: 'list',
                items: block.items.map((item, itemIndex) => (
                    text(item, `List ${index + 1}, item ${itemIndex + 1}`, 300)
                )),
            };
        }

        if (block.type === 'link') {
            const label = text(block.text, `Link ${index + 1} label`, 120);
            const url = text(block.url, `Link ${index + 1} URL`, 2048);
            if (!isSafePageUrl(url)) {
                throw invalid(`Link ${index + 1} must use a site path or HTTPS URL.`);
            }
            return { type: 'link', text: label, url };
        }

        throw invalid(`Content block ${index + 1} has an unsupported type.`);
    });
    if (Buffer.byteLength(JSON.stringify(blocks), 'utf8') > 80000) {
        throw invalid('Page content is too large.');
    }

    return {
        title,
        slug,
        subdomain,
        pageType,
        layout,
        navLabel: text(input.navLabel, 'Navigation label', 50, true),
        blocks,
        status: input.status || 'draft',
    };
}

function sanitizeTheme(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw invalid('Theme colors are required.');
    }

    const theme = {};
    for (const key of ['background', 'surface', 'text', 'accent']) {
        const value = input[key];
        if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) {
            throw invalid(`Theme ${key} must be a six-digit hex color.`);
        }
        theme[key] = value.toLowerCase();
    }
    const fontPreset = input.fontPreset === undefined ? 'modern' : input.fontPreset;
    if (typeof fontPreset !== 'string'
        || !Object.prototype.hasOwnProperty.call(themeFontPresets, fontPreset)) {
        throw invalid('Choose a supported website font preset.');
    }
    const autoMatch = input.autoMatch === undefined ? false : input.autoMatch;
    if (typeof autoMatch !== 'boolean') {
        throw invalid('Automatic theme matching must be enabled or disabled.');
    }
    return { ...theme, fontPreset, autoMatch };
}

module.exports = {
    getCustomDomain,
    getPageSubdomain,
    sanitizePage,
    sanitizeTheme,
    themeFontPresets,
};
