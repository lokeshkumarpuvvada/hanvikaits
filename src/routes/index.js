const express = require('express');
const { asyncHandler } = require('../admin/middleware');
const { getPool } = require('../admin/database');
const adminRoutes = require('../admin/routes');
const {
    showCustomPage,
    showHealth,
    showHome,
    showThemeCss,
} = require('../controllers/homeController');

const router = express.Router();

router.get('/', asyncHandler(async (req, res, next) => {
    if (process.env.DATABASE_URL) {
        try {
            await getPool().query('INSERT INTO page_views (path) VALUES ($1)', ['/']);
        } catch (error) {
            console.error('Page-view analytics could not be recorded:', error);
        }
    }
    showHome(req, res, next);
}));
router.get('/healthz', showHealth);
router.get('/site-theme.css', asyncHandler(showThemeCss));
router.get('/pages/:slug', asyncHandler(showCustomPage));
router.use('/api/admin', adminRoutes);

module.exports = router;
