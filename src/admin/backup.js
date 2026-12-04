const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { rootCertificates } = require('node:tls');
const { createBackupCipher } = require('./backup-crypto');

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

    const rootCertificate = process.env.DATABASE_SSL_CA
        || (['verify-ca', 'verify-full'].includes(env.PGSSLMODE) ? rootCertificates.join('\n') : '');
    if (rootCertificate) {
        try {
            temporaryDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'hanvika-pg-ca-'));
            const certificatePath = path.join(temporaryDirectory, 'root.crt');
            await fs.writeFile(certificatePath, rootCertificate, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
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
    let executable = process.env.PG_DUMP_PATH || 'pg_dump';

    if (!process.env.PG_DUMP_PATH) {
        const candidates = [
            'C:\\Program Files\\PostgreSQL\\18\\bin\\pg_dump.exe',
            'C:\\Program Files\\PostgreSQL\\17\\bin\\pg_dump.exe',
            'C:\\Program Files\\PostgreSQL\\16\\bin\\pg_dump.exe',
            'C:\\Program Files\\PostgreSQL\\15\\bin\\pg_dump.exe',
            'C:\\Program Files\\PostgreSQL\\14\\bin\\pg_dump.exe',
        ];
        for (const candidate of candidates) {
            try {
                await fs.access(candidate);
                executable = candidate;
                break;
            } catch {
                // Try the next installed PostgreSQL client location.
            }
        }
    }

    try {
        const child = spawn(executable, config.args, {
            env: config.env,
            stdio: ['ignore', 'pipe', 'pipe'],
        });
        return { child, cleanup: config.cleanup };
    } catch (error) {
        await config.cleanup();
        throw error;
    }
}

function streamPgDump(child, response, encryption) {
    return new Promise((resolve, reject) => {
        let clientDisconnected = false;
        let settled = false;
        let failureReported = false;
        let dumpSucceeded = false;
        let encryptionEnded = !encryption;
        let stderrSize = 0;
        const stderrChunks = [];
        const maxStderrBytes = 8192;

        const finish = (error) => {
            if (settled) return;
            settled = true;
            if (error) reject(error);
            else resolve();
        };

        const failDump = (processError) => {
            if (failureReported) return;
            failureReported = true;

            const stderr = Buffer.concat(stderrChunks).toString('utf8');
            const error = new Error(getPgDumpFailureMessage(stderr, processError));
            error.status = 502;
            error.publicMessage = error.message;
            child.kill('SIGTERM');
            if (response.headersSent) response.destroy();
            finish(clientDisconnected ? null : error);
        };

        const finishSuccessfulDump = () => {
            if (!dumpSucceeded || !encryptionEnded || settled) return;
            if (clientDisconnected) {
                finish();
                return;
            }
            if (encryption) response.write(encryption.getAuthTag());
            response.end();
            finish();
        };

        if (encryption) {
            response.write(encryption.header);
            encryption.cipher.pipe(response, { end: false });
            encryption.cipher.once('end', () => {
                encryptionEnded = true;
                finishSuccessfulDump();
            });
            encryption.cipher.once('error', failDump);
            child.stdout.pipe(encryption.cipher);
        } else {
            child.stdout.pipe(response, { end: false });
        }
        child.stderr?.on('data', (chunk) => {
            if (stderrSize >= maxStderrBytes) return;
            const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
            const remaining = maxStderrBytes - stderrSize;
            const boundedChunk = buffer.subarray(0, remaining);
            stderrChunks.push(boundedChunk);
            stderrSize += boundedChunk.length;
        });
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
            dumpSucceeded = true;
            finishSuccessfulDump();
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

function getPgDumpFailureMessage(stderr, processError) {
    if (processError?.code === 'ENOENT') {
        return 'Database backup failed: pg_dump is not installed on the server.';
    }

    const output = stderr.toLowerCase();
    if (/server version:.*pg_dump version:.*version mismatch/is.test(output)) {
        return 'Database backup failed: the pg_dump client version is incompatible with the database server.';
    }
    if (/ssl|certificate|root certificate/i.test(output)) {
        return 'Database backup failed: PostgreSQL SSL verification failed. Check the database certificate settings.';
    }
    if (/password authentication failed|no password supplied|sasl authentication failed/i.test(output)) {
        return 'Database backup failed: PostgreSQL rejected the database credentials.';
    }
    if (/permission denied|must be (?:owner|superuser)|insufficient privilege/i.test(output)) {
        return 'Database backup failed: the database user lacks permission to export required data.';
    }
    if (/could not connect|connection refused|connection timed out|could not translate host name|no route to host|timeout expired/i.test(output)) {
        return 'Database backup failed: the Render service could not connect to PostgreSQL.';
    }
    return 'Database backup failed. Check the Render service logs for the PostgreSQL error.';
}

module.exports = {
    buildPgDumpConfig,
    createBackupCipher,
    startPgDump,
    streamPgDump,
};
