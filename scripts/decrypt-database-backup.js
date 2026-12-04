const path = require('node:path');
const { decryptDatabaseBackup } = require('../src/admin/backup-crypto');

function promptForPassphrase() {
    if (!process.stdin.isTTY || !process.stdout.isTTY || typeof process.stdin.setRawMode !== 'function') {
        throw new Error('Run this command in an interactive terminal so the passphrase is not echoed.');
    }

    process.stdout.write('Backup passphrase: ');
    process.stdin.setRawMode(true);
    process.stdin.setEncoding('utf8');
    process.stdin.resume();

    return new Promise((resolve, reject) => {
        let passphrase = '';
        const restoreTerminal = () => {
            process.stdin.off('data', onData);
            process.stdin.setRawMode(false);
            process.stdin.pause();
            process.stdout.write('\n');
        };
        const onData = (chunk) => {
            for (const character of chunk) {
                if (character === '\u0003') {
                    restoreTerminal();
                    reject(new Error('Passphrase entry cancelled.'));
                    return;
                }
                if (character === '\r' || character === '\n') {
                    restoreTerminal();
                    resolve(passphrase);
                    return;
                }
                if (character === '\u007f' || character === '\b') {
                    passphrase = Array.from(passphrase).slice(0, -1).join('');
                } else if (character >= ' ') {
                    passphrase += character;
                }
            }
        };
        process.stdin.on('data', onData);
    });
}

async function main() {
    const [, , encryptedPath, outputPath] = process.argv;
    if (!encryptedPath || !outputPath) {
        throw new Error('Usage: node scripts/decrypt-database-backup.js <backup.sql.enc> <output.sql>');
    }

    const passphrase = await promptForPassphrase();
    const decryptedPath = await decryptDatabaseBackup(
        path.resolve(encryptedPath),
        path.resolve(outputPath),
        passphrase,
    );
    console.log(`Decrypted SQL backup saved to ${decryptedPath}`);
}

main().catch((error) => {
    console.error(`Backup decryption failed: ${error.message}`);
    process.exitCode = 1;
});
