const siteData = require('../data/siteData');
const { getPool } = require('../admin/database');

async function loadSiteData() {
    if (!process.env.DATABASE_URL) {
        return siteData;
    }

    const result = await getPool().query(
        'SELECT payload FROM site_content WHERE id = $1',
        ['main'],
    );
    return result.rows[0] ? result.rows[0].payload : siteData;
}

function showHome(req, res, next) {
    loadSiteData()
        .then((content) => res.render('home', {
            ...content,
            pageTitle: `${content.site.name} | IT Infrastructure & Support in Guntur`,
            currentYear: new Date().getFullYear(),
        }))
        .catch(next);
}

function showHealth(req, res) {
    res.status(200).json({ status: 'ok' });
}

module.exports = {
    showHealth,
    showHome,
};
