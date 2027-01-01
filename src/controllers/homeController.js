const siteData = require('../data/siteData');
const marketingPages = require('../data/marketingPages');
const { getPool } = require('../admin/database');
const {
    sanitizeHomeSectionOrder,
    sanitizeHomeSectionVisibility,
    sanitizeToolsPage,
} = require('../admin/content');
const {
    getCustomDomain,
    sanitizePage,
    sanitizeTheme,
    themeFontPresets,
} = require('../admin/pages');

const sectionPages = {
    services: { path: '/services', title: 'Services' },
    freelancing: { path: '/freelancing', title: 'Freelancing' },
    estimator: { path: '/estimator', title: 'Cost Estimator' },
    contact: { path: '/contact', title: 'Contact' },
};

async function loadSiteData() {
    if (!process.env.DATABASE_URL) {
        if (process.env.NODE_ENV === 'production') {
            const error = new Error('DATABASE_URL is required; refusing to render fallback website content.');
            error.status = 503;
            throw error;
        }
        return siteData;
    }

    const result = await getPool().query(
        'SELECT payload FROM site_content WHERE id = $1',
        ['main'],
    );
    return result.rows[0]
        ? {
            ...siteData,
            ...result.rows[0].payload,
            theme: sanitizeTheme(result.rows[0].payload.theme || siteData.theme),
            freelancing: result.rows[0].payload.freelancing || siteData.freelancing,
            homeSectionOrder: sanitizeHomeSectionOrder(
                result.rows[0].payload.homeSectionOrder || siteData.homeSectionOrder,
            ),
            homeSectionVisibility: sanitizeHomeSectionVisibility(
                result.rows[0].payload.homeSectionVisibility,
            ),
            toolsPage: sanitizeToolsPage(result.rows[0].payload.toolsPage),
        }
        : siteData;
}

async function loadNavigationPages() {
    if (!process.env.DATABASE_URL) return [];
    const result = await getPool().query(
        `SELECT slug, nav_label AS "navLabel"
         FROM site_pages
         WHERE status = 'published' AND page_type = 'main' AND nav_label <> ''
         ORDER BY created_at ASC
         LIMIT 10`,
    );
    return result.rows;
}

function showHome(req, res, next) {
    Promise.all([loadSiteData(), loadNavigationPages()])
        .then(([content, pages]) => {
            if (!content.homeSectionVisibility.home) {
                return res.status(404).render('404', {
                    site: content.site,
                    pageTitle: 'Page not found | Hanvika IT Solutions',
                });
            }

            return res.render('home', {
                ...content,
                pages,
                navigationServices: content.homeSectionVisibility.services ? content.services : [],
                footerServices: content.homeSectionVisibility.services ? content.services : [],
                isCustomPage: false,
                showSection: 'home',
                currentSection: 'home',
                canonicalUrl: `${content.site.baseUrl}/`,
                pageTitle: `${content.site.name} | IT Infrastructure & Support in Guntur`,
                currentYear: new Date().getFullYear(),
            });
        })
        .catch(next);
}

function showSectionPage(section) {
    const sectionPage = sectionPages[section];
    if (!sectionPage) {
        throw new Error(`Unknown website section "${section}".`);
    }

    return async (req, res, next) => {
        try {
            const [content, pages] = await Promise.all([loadSiteData(), loadNavigationPages()]);
            if (!content.homeSectionVisibility[section]) {
                return res.status(404).render('404', {
                    site: content.site,
                    pageTitle: 'Page not found | Hanvika IT Solutions',
                });
            }

            return res.render('home', {
                ...content,
                pages,
                navigationServices: content.homeSectionVisibility.services ? content.services : [],
                footerServices: content.homeSectionVisibility.services ? content.services : [],
                isCustomPage: false,
                showSection: section,
                currentSection: section,
                canonicalUrl: `${content.site.baseUrl}${sectionPage.path}`,
                pageTitle: `${sectionPage.title} | ${content.site.name}`,
                currentYear: new Date().getFullYear(),
            });
        } catch (error) {
            return next(error);
        }
    };
}

function showMarketingPage(slug) {
    const page = marketingPages[slug];
    if (!page) {
        throw new Error(`Unknown marketing page "${slug}".`);
    }

    return async (req, res, next) => {
        try {
            const [content, pages] = await Promise.all([loadSiteData(), loadNavigationPages()]);
            return res.render('marketing-page', {
                ...content,
                page,
                pages,
                navigationServices: content.homeSectionVisibility.services ? content.services : [],
                footerServices: content.homeSectionVisibility.services ? content.services : [],
                currentSection: slug,
                canonicalUrl: `${content.site.baseUrl}/${slug}`,
                pageTitle: `${page.title} | ${content.site.name}`,
                pageDescription: page.description,
                currentYear: new Date().getFullYear(),
            });
        } catch (error) {
            return next(error);
        }
    };
}

async function showTools(req, res) {
    const [content, pages] = await Promise.all([loadSiteData(), loadNavigationPages()]);
    return res.render('tools', {
        ...content,
        pages,
        navigationServices: content.homeSectionVisibility.services ? content.services : [],
        footerServices: content.homeSectionVisibility.services ? content.services : [],
        isCustomPage: false,
        currentSection: 'tools',
        canonicalUrl: `${content.site.baseUrl}/tools`,
        pageTitle: `Useful tools | ${content.site.name}`,
        pageDescription: 'Free, browser-friendly network and everyday tools from Hanvika IT Solutions.',
        currentYear: new Date().getFullYear(),
    });
}

async function showCustomPage(req, res, next, subdomain = null) {
    if (!process.env.DATABASE_URL) {
        return res.status(404).render('404', {
            site: siteData.site,
            pageTitle: 'Page not found | Hanvika IT Solutions',
        });
    }

    try {
        const pool = getPool();
        const pageResultQuery = subdomain
            ? `SELECT slug, subdomain, title, nav_label AS "navLabel", blocks,
                      page_type AS "pageType", page_layout AS layout
               FROM site_pages WHERE subdomain = $1 AND status = 'published'`
            : `SELECT slug, subdomain, title, nav_label AS "navLabel", blocks,
                      page_type AS "pageType", page_layout AS layout
               FROM site_pages WHERE slug = $1 AND status = 'published'`;
        const [pageResult, content, pages] = await Promise.all([
            pool.query(pageResultQuery, [subdomain || req.params.slug]),
            loadSiteData(),
            loadNavigationPages(),
        ]);
        if (!pageResult.rows[0]) {
            return res.status(404).render('404', {
                site: siteData.site,
                pageTitle: 'Page not found | Hanvika IT Solutions',
            });
        }

        const page = sanitizePage({ ...pageResult.rows[0], status: 'published' });
        const headingIds = {};
        const navigationLinks = [];
        page.blocks.forEach((block, index) => {
            if (block.type !== 'heading') return;
            const headingSlug = block.text.toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-|-$/g, '')
                .slice(0, 60);
            const id = `section-${index + 1}${headingSlug ? `-${headingSlug}` : ''}`;
            headingIds[index] = id;
            navigationLinks.push({ id, label: block.text });
        });
        page.headingIds = headingIds;
        page.navigationLinks = navigationLinks;
        const customDomain = getCustomDomain();
        const canonicalUrl = page.subdomain && customDomain
            ? `https://${page.subdomain}.${customDomain}/`
            : `${content.site.baseUrl}/pages/${page.slug}`;
        const pageSite = page.pageType === 'standalone'
            ? {
                ...content.site,
                name: page.layout.brandName,
                description: page.layout.tagline || page.title,
            }
            : content.site;
        return res.render('page', {
            ...content,
            site: pageSite,
            page,
            pages,
            navigationServices: page.pageType === 'standalone' || !content.homeSectionVisibility.services
                ? []
                : content.services,
            footerServices: page.pageType === 'standalone' || !content.homeSectionVisibility.services
                ? []
                : content.services,
            isCustomPage: true,
            currentSection: null,
            canonicalUrl,
            pageTitle: page.pageType === 'standalone'
                ? (page.layout.brandName === page.title
                    ? page.title
                    : `${page.title} | ${page.layout.brandName}`)
                : `${page.title} | ${content.site.name}`,
            currentYear: new Date().getFullYear(),
        });
    } catch (error) {
        return next(error);
    }
}

async function showThemeCss(req, res, next) {
    try {
        const content = await loadSiteData();
        const theme = sanitizeTheme(content.theme || siteData.theme);
        const fontPreset = themeFontPresets[theme.fontPreset];
        const orderRules = sanitizeHomeSectionOrder(content.homeSectionOrder)
            .map((section, index) => `[data-home-section="${section}"]{order:${index}}`)
            .join('');
        res.type('text/css');
        res.setHeader('Cache-Control', 'no-store');
        return res.send(`:root{--font-body:${fontPreset.body};--font-display:${fontPreset.display};--bg:${theme.background};--panel:${theme.surface};--text:${theme.text};--cyan:${theme.accent};--blue:${theme.accent};--green:${theme.accent};--magenta:${theme.accent}}${orderRules}`);
    } catch (error) {
        return next(error);
    }
}

async function showHealth(req, res) {
    if (!process.env.DATABASE_URL) {
        return res.status(503).json({
            status: 'unavailable',
            database: 'not_configured',
        });
    }
    try {
        await getPool().query('SELECT 1');
        return res.status(200).json({ status: 'ok', database: 'connected' });
    } catch (error) {
        return res.status(503).json({
            status: 'unavailable',
            database: 'unreachable',
        });
    }
}

module.exports = {
    showCustomPage,
    showHealth,
    showHome,
    showMarketingPage,
    showSectionPage,
    showThemeCss,
    showTools,
};
