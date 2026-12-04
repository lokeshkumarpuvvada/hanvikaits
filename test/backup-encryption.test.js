const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter, once } = require('node:events');
const { PassThrough } = require('node:stream');
const test = require('node:test');
const { createBackupCipher, decryptDatabaseBackup, validateBackupPassphrase } = require('../src/admin/backup-crypto');
const { streamPgDump } = require('../src/admin/backup');

async function encryptSql(sql, passphrase) {
    const encryption = await createBackupCipher(passphrase);
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.kill = () => true;
    const response = new PassThrough();
    const chunks = [];
    response.on('data', (chunk) => chunks.push(chunk));

    const completed = streamPgDump(child, response, encryption);
    const stdoutEnded = once(child.stdout, 'end');
    child.stdout.end(sql);
    await stdoutEnded;
    child.emit('close', 0);
    await completed;
    return Buffer.concat(chunks);
}

test('database backups stream as authenticated ciphertext and decrypt locally', async (t) => {
    const passphrase = 'Correct horse battery staple 2026!';
    const sql = 'CREATE TABLE private_data (value text);\n';
    const encrypted = await encryptSql(sql, passphrase);
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'hanvika-backup-encryption-'));
    t.after(() => fs.rm(directory, { recursive: true, force: true }));

    assert.equal(encrypted.subarray(0, 8).toString('ascii'), 'HVKDBAK1');
    assert.equal(encrypted.includes(Buffer.from(sql)), false);

    const encryptedPath = path.join(directory, 'backup.sql.enc');
    const decryptedPath = path.join(directory, 'backup.sql');
    await fs.writeFile(encryptedPath, encrypted, { mode: 0o600 });
    await decryptDatabaseBackup(encryptedPath, decryptedPath, passphrase);
    assert.equal(await fs.readFile(decryptedPath, 'utf8'), sql);
});

test('database backup decryption rejects a wrong passphrase without leaving plaintext output', async (t) => {
    const encrypted = await encryptSql('SELECT sensitive_data;\n', 'Correct horse battery staple 2026!');
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'hanvika-backup-authentication-'));
    t.after(() => fs.rm(directory, { recursive: true, force: true }));

    const encryptedPath = path.join(directory, 'backup.sql.enc');
    const decryptedPath = path.join(directory, 'backup.sql');
    await fs.writeFile(encryptedPath, encrypted, { mode: 0o600 });

    await assert.rejects(
        decryptDatabaseBackup(encryptedPath, decryptedPath, 'Wrong passphrase 2026!'),
        /passphrase is incorrect or the file was modified/i,
    );
    await assert.rejects(fs.access(decryptedPath), { code: 'ENOENT' });
    assert.deepEqual(await fs.readdir(directory), ['backup.sql.enc']);
});

test('database backup decryption refuses to overwrite an existing output file', async (t) => {
    const encrypted = await encryptSql('SELECT 1;\n', 'Correct horse battery staple 2026!');
    const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'hanvika-backup-output-'));
    t.after(() => fs.rm(directory, { recursive: true, force: true }));

    const encryptedPath = path.join(directory, 'backup.sql.enc');
    const outputPath = path.join(directory, 'existing.sql');
    await fs.writeFile(encryptedPath, encrypted, { mode: 0o600 });
    await fs.writeFile(outputPath, 'keep this file');

    await assert.rejects(
        decryptDatabaseBackup(encryptedPath, outputPath, 'Correct horse battery staple 2026!'),
        { code: 'EEXIST' },
    );
    assert.equal(await fs.readFile(outputPath, 'utf8'), 'keep this file');
});

test('database backup passphrases must be at least 16 characters', () => {
    assert.throws(() => validateBackupPassphrase('too short'), {
        message: /between 16 and 256 characters/i,
        status: 400,
    });
    assert.doesNotThrow(() => validateBackupPassphrase('at least sixteen chars'));
});
