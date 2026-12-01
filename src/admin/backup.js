const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const sslModes = new Set(['disable', 'allow', 'prefer', 'require', 'verify-ca', 'verify-full']);
const channelBindingModes = new Set(['disable', 'prefer', 'require']);
const dumpArgs = ['--format=plain', '--no-owner', '--no-acl', '--no-password'];

async function buildPgDumpConfig() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
        const error = new Error('DATABASE_URL is required to create a database backup.');
        error.status = 503;
        throw error;
    }

    let databaseUrl;
    try {
        databaseUrl = new URL(connectionString);
        if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol)
            || !databaseUrl.hostname
            || !databaseUrl.username
            || !databaseUrl.password
            || databaseUrl.pathname.length < 2) {
            throw new Error('Invalid PostgreSQL connection URL.');
        }
    } catch {
        const error = new Error('DATABASE_URL must be a complete PostgreSQL connection string.');
        error.status = 503;
        throw error;
    }

    let username;
    let password;
    let database;
    try {
        username = decodeURIComponent(databaseUrl.username);
        password = decodeURIComponent(databaseUrl.password);
        database = decodeURIComponent(databaseUrl.pathname.slice(1));
    } catch {
        const error = new Error('DATABASE_URL contains invalid encoded connection values.');
        error.status = 503;
        throw error;
    }

    const env = { ...process.env };
    for (const key of Object.keys(env)) {
        if (key.startsWith('PG')) delete env[key];
    }
    delete env.DATABASE_URL;
    delete env.DATABASE_SSL;
    delete env.DATABASE_SSL_CA;

    Object.assign(env, {
        PGHOST: databaseUrl.hostname.replace(/^\[|\]$/g, ''),
        PGPORT: databaseUrl.port || '5432',
        PGDATABASE: database,
        PGUSER: username,
        PGPASSWORD: password,
        PGCONNECT_TIMEOUT: '10',
    });

    let temporaryDirectory;
    const cleanup = async () => {
        if (!temporaryDirectory) return;
        const directory = temporaryDirectory;
        temporaryDirectory = undefined;
        await fs.rm(directory, { recursive: true, force: true });
    };

    const connectionSslMode = databaseUrl.searchParams.get('sslmode');
    const sslEnabled = process.env.DATABASE_SSL === 'true' || Boolean(process.env.DATABASE_SSL_CA);
    if (sslEnabled) {
        env.PGSSLMODE = 'verify-full';
    } else if (connectionSslMode) {
        if (!sslModes.has(connectionSslMode)) {
            const error = new Error('DATABASE_URL contains an unsupported PostgreSQL SSL mode.');
            error.status = 503;
            throw error;
        }
        env.PGSSLMODE = connectionSslMode;
    }

    const channelBinding = databaseUrl.searchParams.get('channel_binding');
    if (channelBinding) {
        if (!channelBindingModes.has(channelBinding)) {
            const error = new Error('DATABASE_URL contains an unsupported PostgreSQL channel binding mode.');
            error.status = 503;
            throw error;
        }
        env.PGCHANNELBINDING = channelBinding;
    }

    if (process.env.DATABASE_SSL_CA) {
        try {
            temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'hanvika-pg-ca-'));
            const certificatePath = path.join(temporaryDirectory, 'root.crt');
            await fs.writeFile(certificatePath, process.env.DATABASE_SSL_CA, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
            env.PGSSLROOTCERT = certificatePath;
        } catch (error) {
            await cleanup();
            throw error;
        }
    }

    return {
        args: dumpArgs,
        cleanup,
        env,
    };
}

async function startPgDump() {
    const config = await buildPgDumpConfig();
    try {
        const child = spawn('pg_dump', config.args, {
            env: config.env,
            stdio: ['ignore', 'pipe', 'ignore'],
        });
        return { child, cleanup: config.cleanup };
    } catch (error) {
        await config.cleanup();
        throw error;
    }
}

function streamPgDump(child, response) {
    return new Promise((resolve, reject) => {
        let clientDisconnected = false;
        let settled = false;

        const finish = (error) => {
            if (settled) return;
            settled = true;
            if (error) reject(error);
            else resolve();
        };

        const failDump = () => {
            const error = new Error('Database backup failed. Check pg_dump availability and database version compatibility.');
            error.status = 502;
            child.kill('SIGTERM');
            if (response.headersSent) response.destroy();
            finish(clientDisconnected ? null : error);
        };

        child.stdout.pipe(response, { end: false });
        child.once('error', failDump);
        child.stdout.once('error', failDump);
        child.once('close', (code) => {
            if (clientDisconnected) {
                finish();
                return;
            }
            if (code !== 0) {
                failDump();
                return;
            }
            response.end();
            finish();
        });
        response.once('error', () => {
            clientDisconnected = true;
            child.kill('SIGTERM');
            finish();
        });
        response.once('close', () => {
            if (!response.writableEnded) {
                clientDisconnected = true;
                child.kill('SIGTERM');
            }
        });
    });
}

module.exports = {
    buildPgDumpConfig,
    startPgDump,
    streamPgDump,
};
