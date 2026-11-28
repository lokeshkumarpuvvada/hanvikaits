const { createHash } = require('node:crypto');
const compression = require('compression');
const express = require('express');
const fs = require('node:fs');
const helmet = require('helmet');
const path = require('path');
const siteData = require('./data/siteData');
const routes = require('./routes');

function createApp() {
    const app = express();
    const publicDirectory = path.join(__dirname, '..', 'public');

    app.disable('x-powered-by');
    app.set('trust proxy', 1);
    app.set('view engine', 'ejs');
    app.set('views', path.join(__dirname, '..', 'views'));
    app.locals.assetsVersion = createHash('sha256')
        .update(fs.readFileSync(path.join(publicDirectory, 'css', 'site.css')))
        .update(fs.readFileSync(path.join(publicDirectory, 'js', 'site.js')))
        .digest('hex')
        .slice(0, 12);

    app.use(helmet({
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'"],
                styleSrc: ["'self'"],
                imgSrc: ["'self'", 'data:'],
                fontSrc: ["'self'", 'data:'],
                connectSrc: ["'self'"],
                frameSrc: ["'self'"],
                objectSrc: ["'none'"],
                baseUri: ["'self'"],
                formAction: ["'self'"],
                upgradeInsecureRequests: [],
            },
        },
        crossOriginEmbedderPolicy: false,
    }));

    app.use(compression());
    app.use(express.static(publicDirectory, {
        maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0,
        etag: true,
    }));
    app.use(routes);

    app.use((req, res) => {
        res.status(404).render('404', {
            site: siteData.site,
            pageTitle: 'Page not found | Hanvika IT Solutions',
        });
    });

    app.use((error, req, res, next) => {
        console.error('Request failed:', error);

        if (res.headersSent) {
            return next(error);
        }

        res.status(500).render('500', {
            site: siteData.site,
            pageTitle: 'Server error | Hanvika IT Solutions',
        });
    });

    return app;
}

module.exports = createApp;
