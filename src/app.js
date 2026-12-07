const { createHash } = require('node:crypto');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const express = require('express');
const fs = require('node:fs');
const helmet = require('helmet');
const { createProxyMiddleware } = require('http-proxy-middleware');
const path = require('path');
const siteData = require('./data/siteData');
const routes = require('./routes');
const { cors } = require('./admin/middleware');

function createAdminProxy(target) {
    if (!target) {
        return null;
    }

    let parsedTarget;
    try {
        parsedTarget = new URL(target);
    } catch {
        throw new Error('ADMIN_APP_URL must be a valid origin URL.');
    }

    if (parsedTarget.origin !== target
        || (process.env.NODE_ENV === 'production' && parsedTarget.protocol !== 'https:')) {
        throw new Error('ADMIN_APP_URL must be an origin and use HTTPS in production.');
    }

    return createProxyMiddleware({
        target,
        changeOrigin: true,
        pathRewrite: (_path, request) => request.originalUrl,
        on: {
            error: (error, request, response) => {
                console.error('Admin frontend proxy failed:', error);
                if (!response.headersSent) {
                    response.status(502).send('Admin frontend is temporarily unavailable.');
                }
            },
        },
    });
}

function createApp() {
    const app = express();
    const publicDirectory = path.join(__dirname, '..', 'public');
    const adminProxy = createAdminProxy(process.env.ADMIN_APP_URL);

    app.disable('x-powered-by');
    app.set('trust proxy', 1);
    app.set('view engine', 'ejs');
    app.set('views', path.join(__dirname, '..', 'views'));
    app.locals.assetsVersion = createHash('sha256')
        .update(fs.readFileSync(path.join(publicDirectory, 'css', 'site.css')))
        .update(fs.readFileSync(path.join(publicDirectory, 'js', 'site.js')))
        .update(fs.readFileSync(path.join(publicDirectory, 'css', 'tools.css')))
        .update(fs.readFileSync(path.join(publicDirectory, 'js', 'tools.js')))
        .digest('hex')
        .slice(0, 12);

    app.use(helmet({
        contentSecurityPolicy: {
            directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'"],
                styleSrc: ["'self'"],
                imgSrc: ["'self'", 'data:', 'https://api.qrserver.com'],
                fontSrc: ["'self'", 'data:'],
                connectSrc: [
                    "'self'",
                    'https://api.pwnedpasswords.com',
                    'https://api.macvendors.com',
                    'https://api.qrserver.com',
                    'https://cloudflare-dns.com',
                    'https://api4.ipify.org',
                    'https://ipwho.is',
                    'https://is.gd',
                    'https://speed.cloudflare.com',
                ],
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
    app.use('/api/admin', cors, express.json({ limit: '100kb' }), cookieParser());
    app.use('/admin', (req, res, next) => {
        if (!adminProxy) {
            if (process.env.NODE_ENV === 'production') {
                return res.status(503).send('Admin frontend service is not configured.');
            }
            return next();
        }

        res.removeHeader('Content-Security-Policy');
        return adminProxy(req, res, next);
    });
    app.get('/favicon.ico', (req, res) => {
        res.sendFile(path.join(publicDirectory, 'images', 'Logo.gif'));
    });
    app.use(express.static(publicDirectory, {
        maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0,
        etag: true,
    }));
    app.use(routes);

    app.use('/api/admin', (error, req, res, next) => {
        console.error('Admin API request failed:', error);

        if (res.headersSent) {
            return next(error);
        }

        const status = error.code === '23505'
            ? 409
            : Number.isInteger(error.status) && error.status >= 400 && error.status <= 599
            ? error.status
            : 500;
        const message = error.code === '23505'
            ? 'A record with that value already exists.'
            : status >= 500
                ? (status === 503 ? error.message : error.publicMessage || 'Admin API request failed.')
                : error.message;
        return res.status(status).json({ error: message });
    });

    app.use('/api/tools', (error, req, res, next) => {
        if (res.headersSent) {
            return next(error);
        }

        const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599
            ? error.status
            : 500;
        if (status >= 500) {
            console.error('Tools API request failed:', error);
        }
        return res.status(status).json({
            error: status === 400
                ? 'Invalid JSON request body.'
                : status === 413
                    ? 'Request body is too large.'
                    : status === 429
                        ? 'Too many requests. Please wait and try again.'
                        : 'Tool request failed.',
        });
    });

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
