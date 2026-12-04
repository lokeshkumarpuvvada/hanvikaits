const express = require('express');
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
} = require('../controllers/homeController');

const router = express.Router();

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
router.get('/site-theme.css', asyncHandler(showThemeCss));
router.get('/pages/:slug', asyncHandler(showCustomPage));
router.use('/api/admin', adminRoutes);

module.exports = router;
