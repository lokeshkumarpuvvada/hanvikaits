const express = require('express');
const crypto = require('node:crypto');
const { rateLimit } = require('express-rate-limit');
const { asyncHandler } = require('../admin/middleware');
const { getPool } = require('../admin/database');
const { getPageSubdomain } = require('../admin/pages');
const adminRoutes = require('../admin/routes');
const marketingPages = require('../data/marketingPages');
const {
    showCustomPage,
    showHealth,
    showHome,
    showMarketingPage,
    showSectionPage,
    showThemeCss,
    showTools,
} = require('../controllers/homeController');

const router = express.Router();
const toolHashLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: 'Too many hash requests. Please wait a minute and try again.' },
});

async function recordPageView(path) {
    if (!process.env.DATABASE_URL) return;
    try {
        await getPool().query('INSERT INTO page_views (path) VALUES ($1)', [path]);
    } catch (error) {
        console.error('Page-view analytics could not be recorded:', error);
    }
}

router.get('/', asyncHandler(async (req, res, next) => {
    const subdomain = getPageSubdomain(req.hostname);
    if (subdomain) {
        return showCustomPage(req, res, next, subdomain);
    }
    await recordPageView('/');
    return showHome(req, res, next);
}));
Object.keys(marketingPages).forEach((slug) => {
    const showPage = showMarketingPage(slug);
    router.get(`/${slug}`, asyncHandler(async (req, res, next) => {
        await recordPageView(`/${slug}`);
        return showPage(req, res, next);
    }));
});
router.get('/services', asyncHandler(async (req, res, next) => {
    await recordPageView('/services');
    return showSectionPage('services')(req, res, next);
}));
router.get('/freelancing', asyncHandler(async (req, res, next) => {
    await recordPageView('/freelancing');
    return showSectionPage('freelancing')(req, res, next);
}));
router.get('/estimator', asyncHandler(async (req, res, next) => {
    await recordPageView('/estimator');
    return showSectionPage('estimator')(req, res, next);
}));
router.get('/contact', asyncHandler(async (req, res, next) => {
    await recordPageView('/contact');
    return showSectionPage('contact')(req, res, next);
}));
router.get('/healthz', showHealth);
router.get('/tools', asyncHandler(showTools));
router.post('/api/tools/hash', express.json({ limit: '16kb' }), toolHashLimiter, (req, res) => {
    const { text } = req.body || {};
    if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > 8192) {
        return res.status(400).json({ error: 'Enter text of up to 8 KB.' });
    }

    return res.json({
        md5: crypto.createHash('md5').update(text, 'utf8').digest('hex'),
        sha256: crypto.createHash('sha256').update(text, 'utf8').digest('hex'),
        sha512: crypto.createHash('sha512').update(text, 'utf8').digest('hex'),
    });
});
router.get('/site-theme.css', asyncHandler(showThemeCss));
router.get('/pages/:slug', asyncHandler(showCustomPage));
router.use('/api/admin', adminRoutes);

module.exports = router;
