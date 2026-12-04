const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');
const { Writable } = require('node:stream');
const test = require('node:test');
const createApp = require('../src/app');
const { closePool, getPool } = require('../src/admin/database');
const { BUILTIN_ROLES } = require('../src/admin/roles');
const { COOKIE_NAME, PAGE_CLIENT_COOKIE_NAME } = require('../src/admin/security');
const {
    createPageFileSlug,
    getPageFilePath,
    normalizePageFileName,
    removePageFile,
    streamPageFile,
    streamPageFilePackage,
} = require('../src/admin/page-files');

test('page file names and storage keys cannot escape the private storage directory', async (t) => {
    const previousDirectory = process.env.PAGE_FILES_DIR;
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'hanvika-page-files-'));
    process.env.PAGE_FILES_DIR = directory;
    t.after(async () => {
        if (previousDirectory === undefined) delete process.env.PAGE_FILES_DIR;
        else process.env.PAGE_FILES_DIR = previousDirectory;
        await fs.rm(directory, { recursive: true, force: true });
    });

    assert.equal(normalizePageFileName('..\\private\\Report.pdf'), 'Report.pdf');
    assert.equal(normalizePageFileName('folder/\u0000'), 'uploaded-file');
    assert.match(createPageFileSlug('Project Plan.PDF'), /^project-plan-[a-f0-9]{16}$/);
    const storageKey = crypto.randomUUID();
    assert.equal(getPageFilePath(storageKey), path.join(directory, storageKey));
    assert.throws(() => getPageFilePath('../outside'), /identifier is invalid/i);

    const firstKey = crypto.randomUUID();
    const secondKey = crypto.randomUUID();
    await fs.writeFile(getPageFilePath(firstKey), 'remove this');
    await fs.writeFile(getPageFilePath(secondKey), 'keep this');
    assert.equal(await removePageFile(firstKey), true);
    assert.equal(await removePageFile(firstKey), false);
    assert.equal(await fs.readFile(getPageFilePath(secondKey), 'utf8'), 'keep this');
});

test('single-file and ZIP downloads stream private files with attachment headers', async (t) => {
    const previousDirectory = process.env.PAGE_FILES_DIR;
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'hanvika-page-files-'));
    process.env.PAGE_FILES_DIR = directory;
    t.after(async () => {
        if (previousDirectory === undefined) delete process.env.PAGE_FILES_DIR;
        else process.env.PAGE_FILES_DIR = previousDirectory;
        await fs.rm(directory, { recursive: true, force: true });
    });

    const files = [
        { storageKey: crypto.randomUUID(), originalName: 'specification.txt', slug: createPageFileSlug('specification.txt') },
        { storageKey: crypto.randomUUID(), originalName: 'notes.txt' },
    ];
    await Promise.all(files.map((file, index) => fs.writeFile(
        getPageFilePath(file.storageKey),
        `private file ${index + 1}`,
    )));

    function responseCapture() {
        const chunks = [];
        const headers = new Map();
        const response = new Writable({
            write(chunk, _encoding, callback) {
                chunks.push(Buffer.from(chunk));
                callback();
            },
        });
        response.status = (status) => {
            response.statusCode = status;
            return response;
        };
        response.setHeader = (name, value) => headers.set(name.toLowerCase(), value);
        response.body = () => Buffer.concat(chunks);
        response.headers = headers;
        return response;
    }

    const single = responseCapture();
    await streamPageFile(single, files[0]);
    assert.equal(single.statusCode, 200);
    assert.equal(single.headers.get('content-disposition'), `attachment; filename="${files[0].slug}.download"`);
    assert.equal(single.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(single.body().toString(), 'private file 1');

    const archive = responseCapture();
    await streamPageFilePackage(archive, 'client-page', files);
    assert.equal(archive.statusCode, 200);
    assert.equal(archive.headers.get('content-type'), 'application/zip');
    assert.equal(archive.headers.get('content-disposition'), 'attachment; filename="client-page-files.zip"');
    assert.deepEqual(archive.body().subarray(0, 4), Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    assert.notEqual(archive.body().indexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06])), -1);
});

test('authorized Admins can upload, download by slug, and package-and-delete page files', async (t) => {
    await closePool();
    const previousEnv = {
        ADMIN_ORIGIN: process.env.ADMIN_ORIGIN,
        DATABASE_SSL: process.env.DATABASE_SSL,
        DATABASE_URL: process.env.DATABASE_URL,
        JWT_SECRET: process.env.JWT_SECRET,
        PAGE_FILES_DIR: process.env.PAGE_FILES_DIR,
    };
    const storageDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'hanvika-page-file-routes-'));
    const adminId = 'c0a80101-0000-4000-8000-000000000001';
    const pageId = 'c0a80101-0000-4000-8000-000000000002';
    const assignedClientId = 'c0a80101-0000-4000-8000-000000000003';
    const unassignedClientId = 'c0a80101-0000-4000-8000-000000000004';
    const files = [];
    const securityEvents = [];
    const account = {
        id: adminId,
        email: 'file-manager@example.test',
        role: 'super_admin',
        active: true,
        auth_version: 0,
        email_verified_at: new Date(0),
        email_verification_required: false,
        password_set: true,
        totp_enabled_at: new Date(0),
    };
    const role = BUILTIN_ROLES.find((candidate) => candidate.name === 'super_admin');

    process.env.ADMIN_ORIGIN = 'http://localhost:3001';
    process.env.DATABASE_SSL = 'false';
    process.env.DATABASE_URL = 'postgresql://test:test@localhost/admin';
    process.env.JWT_SECRET = 'test-secret-with-more-than-thirty-two-bytes';
    process.env.PAGE_FILES_DIR = storageDirectory;

    async function fakeQuery(query, params = []) {
        const sql = query.replace(/\s+/g, ' ').trim().toLowerCase();
        if (['begin', 'commit', 'rollback'].includes(sql)) return { rows: [] };
        if (sql.startsWith('select id, email, role, auth_version, email_verified_at, email_verification_required, password_hash is not null as password_set, totp_enabled_at from admin_users')) {
            return { rows: [{
                ...account,
                password_set: Boolean(account.password_set),
                totp_enabled_at: account.totp_enabled_at || null,
            }] };
        }
        if (sql.startsWith('select label, description, permissions from admin_roles')) {
            return { rows: [{ label: role.label, description: role.description, permissions: role.permissions }] };
        }
        if (sql.startsWith('select clients.id, clients.email, clients.auth_version')) {
            const clientId = params[0];
            return [assignedClientId, unassignedClientId].includes(clientId)
                ? { rows: [{
                    id: clientId,
                    email: 'client@example.test',
                    auth_version: 0,
                    adminUserId: null,
                    adminId: null,
                    adminActive: null,
                    emailVerifiedAt: null,
                    role: null,
                    permissions: null,
                }] }
                : { rows: [] };
        }
        if (sql.startsWith('select pages.id from page_client_access as access')) {
            return params[0] === assignedClientId && params[1] === pageId
                ? { rows: [{ id: pageId }] }
                : { rows: [] };
        }
        if (sql.startsWith('select id, slug, title, status from site_pages where id = $1')) {
            return { rows: [{ id: pageId, slug: 'client-page', title: 'Client page', status: 'published' }] };
        }
        if (sql.startsWith('select id from site_pages where id = $1 and status <> \'archived\' for update')) {
            return { rows: [{ id: pageId }] };
        }
        if (sql.startsWith('select count(*)::int as count from page_files')) {
            return { rows: [{ count: files.length }] };
        }
        if (sql.startsWith('insert into page_files')) {
            const file = {
                id: crypto.randomUUID(),
                pageId: params[0],
                slug: params[1],
                originalName: params[2],
                storageKey: params[3],
                contentType: params[4],
                sizeBytes: String(params[5]),
                createdAt: new Date(0).toISOString(),
            };
            files.push(file);
            return { rows: [file] };
        }
        if (sql.startsWith('select id, slug, original_name as "originalname", storage_key as "storagekey"')) {
            return { rows: [...files].sort((a, b) => a.originalName.localeCompare(b.originalName)) };
        }
        if (sql.startsWith('select id, slug, original_name as "originalname"')) {
            return { rows: files.map((file) => ({
                id: file.id,
                slug: file.slug,
                originalName: file.originalName,
                contentType: file.contentType,
                sizeBytes: file.sizeBytes,
                createdAt: file.createdAt,
            })) };
        }
        if (sql.startsWith('select files.slug, files.storage_key as "storagekey"')) {
            const file = files.find((candidate) => candidate.slug === params[0]);
            return { rows: file ? [{ slug: file.slug, storageKey: file.storageKey }] : [] };
        }
        if (sql.startsWith('select files.id, files.slug, files.storage_key as "storagekey"')) {
            const file = files.find((candidate) => candidate.slug === params[0]);
            return { rows: file ? [{
                id: file.id,
                slug: file.slug,
                storageKey: file.storageKey,
                pageId: file.pageId,
            }] : [] };
        }
        if (sql.startsWith('delete from page_files')) {
            const deleted = files.filter((file) => params[1].includes(file.id));
            for (const file of deleted) files.splice(files.indexOf(file), 1);
            return { rows: deleted.map((file) => ({ id: file.id })) };
        }
        if (sql.startsWith('insert into security_logs')) {
            securityEvents.push(params[1]);
            return { rows: [] };
        }
        throw new Error(`Unexpected test SQL: ${sql}`);
    }

    const pool = getPool();
    pool.query = fakeQuery;
    pool.connect = async () => ({ query: fakeQuery, release() {} });
    pool.end = async () => {};
    const server = createApp().listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(async () => {
        await new Promise((resolve, reject) => {
            server.close((error) => error ? reject(error) : resolve());
            server.closeAllConnections();
        });
        await closePool();
        for (const [key, value] of Object.entries(previousEnv)) {
            if (value === undefined) delete process.env[key];
            else process.env[key] = value;
        }
        await fs.rm(storageDirectory, { recursive: true, force: true });
    });

    const token = jwt.sign({ sub: adminId, ver: 0, mfa: true }, process.env.JWT_SECRET, {
        algorithm: 'HS256',
        expiresIn: '2h',
        issuer: 'hanvika-admin',
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}/api/admin`;
    const cookie = `${COOKIE_NAME}=${token}`;
    const formData = new FormData();
    formData.append('file', new Blob(['private page attachment'], { type: 'text/plain' }), 'project-notes.txt');
    const upload = await fetch(`${baseUrl}/pages/${pageId}/files`, {
        method: 'POST',
        headers: { Cookie: cookie, Origin: process.env.ADMIN_ORIGIN },
        body: formData,
    });
    assert.equal(upload.status, 201, await upload.clone().text());
    const uploadedFile = (await upload.json()).file;
    assert.equal(uploadedFile.originalName, 'project-notes.txt');
    assert.equal(files.length, 1);
    const storedFileKey = files[0].storageKey;

    const fileDownload = await fetch(`${baseUrl}/page-files/${uploadedFile.slug}`, {
        headers: { Cookie: cookie },
    });
    assert.equal(fileDownload.status, 200);
    assert.equal(await fileDownload.text(), 'private page attachment');

    const clientToken = jwt.sign({ sub: assignedClientId, ver: 0 }, process.env.JWT_SECRET, {
        algorithm: 'HS256',
        expiresIn: '2h',
        issuer: 'hanvika-page-client',
    });
    const clientCookie = `${PAGE_CLIENT_COOKIE_NAME}=${clientToken}`;
    const clientIdentity = await fetch(`${baseUrl}/client/auth/me`, {
        headers: { Cookie: clientCookie },
    });
    assert.equal(clientIdentity.status, 200);
    assert.equal((await clientIdentity.json()).user.canAccessPageFiles, true);
    const assignedFiles = await fetch(`${baseUrl}/client/pages/${pageId}/files`, {
        headers: { Cookie: clientCookie },
    });
    assert.equal(assignedFiles.status, 200);
    assert.equal((await assignedFiles.json()).files.length, 1);
    const clientFileDownload = await fetch(`${baseUrl}/client/page-files/${uploadedFile.slug}`, {
        headers: { Cookie: clientCookie },
    });
    assert.equal(clientFileDownload.status, 200);
    assert.equal(await clientFileDownload.text(), 'private page attachment');

    const unassignedToken = jwt.sign({ sub: unassignedClientId, ver: 0 }, process.env.JWT_SECRET, {
        algorithm: 'HS256',
        expiresIn: '2h',
        issuer: 'hanvika-page-client',
    });
    const unassignedFiles = await fetch(`${baseUrl}/client/pages/${pageId}/files`, {
        headers: { Cookie: `${PAGE_CLIENT_COOKIE_NAME}=${unassignedToken}` },
    });
    assert.equal(unassignedFiles.status, 404);

    const packageDownload = await fetch(`${baseUrl}/pages/${pageId}/files/package`, {
        headers: { Cookie: cookie },
    });
    assert.equal(packageDownload.status, 200);
    const zipBytes = Buffer.from(await packageDownload.arrayBuffer());
    assert.deepEqual(zipBytes.subarray(0, 4), Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    for (let attempt = 0; attempt < 20 && files.length > 0; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.equal(files.length, 0);
    assert.equal(securityEvents.includes('page.files.package_downloaded'), true);
    await assert.rejects(fs.access(path.join(storageDirectory, storedFileKey)));
});