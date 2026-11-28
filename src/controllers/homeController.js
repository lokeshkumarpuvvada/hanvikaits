const siteData = require('../data/siteData');

function showHome(req, res) {
    res.render('home', {
        ...siteData,
        pageTitle: `${siteData.site.name} | IT Infrastructure & Support in Guntur`,
        currentYear: new Date().getFullYear(),
    });
}

function showHealth(req, res) {
    res.status(200).json({ status: 'ok' });
}

module.exports = {
    showHealth,
    showHome,
};
