const { Pool } = require('pg');

let pool;

function getPool() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
        const error = new Error('DATABASE_URL is required for admin features. Set it in the repository-root .env.local file.');
        error.status = 503;
        throw error;
    }

    let databaseUrl;
    try {
        databaseUrl = new URL(connectionString);
    } catch {
        const error = new Error('DATABASE_URL must be a complete PostgreSQL connection string copied from your database provider.');
        error.status = 503;
        throw error;
    }

    if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol)
        || !databaseUrl.hostname
        || !databaseUrl.username
        || !databaseUrl.password
        || databaseUrl.pathname.length < 2) {
        const error = new Error('DATABASE_URL is incomplete: include the database username, password, host, and database name from Neon Connect.');
        error.status = 503;
        throw error;
    }

    if (!pool) {
        const options = {
            connectionString,
            max: 10,
            connectionTimeoutMillis: 5000,
            idleTimeoutMillis: 30000,
        };

        if (process.env.DATABASE_SSL === 'true' || process.env.DATABASE_SSL_CA) {
            options.ssl = {
                ...(process.env.DATABASE_SSL_CA ? { ca: process.env.DATABASE_SSL_CA } : {}),
                rejectUnauthorized: true,
            };
        }

        pool = new Pool(options);
        pool.on('error', (error) => {
            console.error('Unexpected PostgreSQL pool error:', error);
        });
    }

    return pool;
}

function closePool() {
    if (!pool) {
        return Promise.resolve();
    }

    const activePool = pool;
    pool = undefined;
    return activePool.end();
}

module.exports = {
    closePool,
    getPool,
};
