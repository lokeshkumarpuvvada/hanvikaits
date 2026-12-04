const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');
const { pipeline } = require('node:stream/promises');

const scrypt = promisify(crypto.scrypt);
const MAGIC = Buffer.from('HVKDBAK1');
const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const TAG_LENGTH = 16;
const HEADER_LENGTH = MAGIC.length + SALT_LENGTH + IV_LENGTH;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function validateBackupPassphrase(passphrase) {
    const length = typeof passphrase === 'string' ? Array.from(passphrase).length : 0;
    if (length < 16 || length > 256 || Buffer.byteLength(passphrase || '', 'utf8') > 1024) {
        const error = new Error('Backup passphrase must be between 16 and 256 characters.');
        error.status = 400;
        throw error;
    }
}

async function deriveBackupKey(passphrase, salt) {
    return scrypt(Buffer.from(passphrase, 'utf8'), salt, 32, SCRYPT_OPTIONS);
}

async function createBackupCipher(passphrase) {
    validateBackupPassphrase(passphrase);
    const salt = crypto.randomBytes(SALT_LENGTH);
    const iv = crypto.randomBytes(IV_LENGTH);
    const key = await deriveBackupKey(passphrase, salt);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    key.fill(0);

    return {
        cipher,
        header: Buffer.concat([MAGIC, salt, iv]),
        getAuthTag: () => cipher.getAuthTag(),
    };
}

async function decryptDatabaseBackup(inputPath, outputPath, passphrase) {
    validateBackupPassphrase(passphrase);
    const sourcePath = path.resolve(inputPath);
    const destinationPath = path.resolve(outputPath);
    const input = await fsp.open(sourcePath, 'r');
    let temporaryPath;

    try {
        const { size } = await input.stat();
        if (size < HEADER_LENGTH + TAG_LENGTH + 1) {
            throw new Error('Encrypted backup is incomplete or has an invalid format.');
        }

        const header = Buffer.alloc(HEADER_LENGTH);
        const headerRead = await input.read(header, 0, header.length, 0);
        if (headerRead.bytesRead !== HEADER_LENGTH || !header.subarray(0, MAGIC.length).equals(MAGIC)) {
            throw new Error('Encrypted backup has an unsupported format.');
        }

        const authTag = Buffer.alloc(TAG_LENGTH);
        const tagRead = await input.read(authTag, 0, authTag.length, size - TAG_LENGTH);
        if (tagRead.bytesRead !== TAG_LENGTH) {
            throw new Error('Encrypted backup is incomplete or has an invalid format.');
        }

        const salt = header.subarray(MAGIC.length, MAGIC.length + SALT_LENGTH);
        const iv = header.subarray(MAGIC.length + SALT_LENGTH);
        const key = await deriveBackupKey(passphrase, salt);
        const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
        key.fill(0);
        decipher.setAuthTag(authTag);

        temporaryPath = path.join(
            path.dirname(destinationPath),
            `.${path.basename(destinationPath)}.${crypto.randomBytes(8).toString('hex')}.tmp`,
        );
        const encryptedStream = fs.createReadStream(sourcePath, {
            start: HEADER_LENGTH,
            end: size - TAG_LENGTH - 1,
        });
        const temporaryOutput = fs.createWriteStream(temporaryPath, { flags: 'wx', mode: 0o600 });

        try {
            await pipeline(encryptedStream, decipher, temporaryOutput);
        } catch (error) {
            if (error.code === 'ERR_OSSL_EVP_BAD_DECRYPT'
                || /unable to authenticate data/i.test(error.message)) {
                throw new Error('Backup authentication failed; the passphrase is incorrect or the file was modified.');
            }
            throw error;
        }

        await fsp.link(temporaryPath, destinationPath);
        await fsp.unlink(temporaryPath);
        temporaryPath = undefined;
        return destinationPath;
    } finally {
        await input.close();
        if (temporaryPath) {
            await fsp.unlink(temporaryPath).catch((error) => {
                if (error.code !== 'ENOENT') throw error;
            });
        }
    }
}

module.exports = {
    createBackupCipher,
    decryptDatabaseBackup,
    validateBackupPassphrase,
};
