const crypto = require('node:crypto');
const fileSystem = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const multer = require('multer');
const yazl = require('yazl');

const DEFAULT_PAGE_FILES_DIRECTORY = path.resolve(__dirname, '../../storage/page-files');
const MAX_PAGE_FILE_BYTES = 25 * 1024 * 1024;
const MAX_PAGE_FILES_PER_PAGE = 100;
const MAX_PAGE_PACKAGE_BYTES = 100 * 1024 * 1024;
const storedFilePattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function getPageFilesDirectory() {
    return path.resolve(process.env.PAGE_FILES_DIR || DEFAULT_PAGE_FILES_DIRECTORY);
}

function normalizePageFileName(value) {
    const fileName = String(value || '')
        .replace(/\\/g, '/')
        .split('/')
        .pop()
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .trim()
        .slice(0, 255);
    return fileName || 'uploaded-file';
}

function createPageFileSlug(fileName) {
    const nameWithoutExtension = normalizePageFileName(fileName).replace(/\.[^.]+$/, '');
    const prefix = nameWithoutExtension
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40)
        .replace(/-+$/g, '') || 'file';
    return `${prefix}-${crypto.randomBytes(8).toString('hex')}`;
}

function getPageFilePath(storageKey) {
    if (typeof storageKey !== 'string' || !storedFilePattern.test(storageKey)) {
        throw new Error('Stored page file identifier is invalid.');
    }

    const directory = getPageFilesDirectory();
    const filePath = path.resolve(directory, storageKey);
    if (path.dirname(filePath) !== directory) {
        throw new Error('Stored page file path is outside the configured upload directory.');
    }
    return filePath;
}

const storage = multer.diskStorage({
    destination(_request, _file, callback) {
        const directory = getPageFilesDirectory();
        fs.mkdir(directory, { recursive: true }).then(
            () => callback(null, directory),
            callback,
        );
    },
    filename(_request, _file, callback) {
        callback(null, crypto.randomUUID());
    },
});

const upload = multer({
    storage,
    limits: {
        fileSize: MAX_PAGE_FILE_BYTES,
        files: 1,
    },
});

function handlePageFileUpload(request, response, next) {
    upload.single('file')(request, response, (error) => {
        if (!error) return next();
        if (error instanceof multer.MulterError) {
            const tooLarge = error.code === 'LIMIT_FILE_SIZE';
            return response.status(tooLarge ? 413 : 400).json({
                error: tooLarge
                    ? 'Page files must be 25 MB or smaller.'
                    : 'Choose one file and try again.',
            });
        }
        return next(error);
    });
}

async function removePageFile(storageKey) {
    try {
        await fs.unlink(getPageFilePath(storageKey));
        return true;
    } catch (error) {
        if (error.code === 'ENOENT') return false;
        throw error;
    }
}

async function streamPageFile(response, file) {
    const filePath = getPageFilePath(file.storageKey);
    try {
        const stat = await fs.stat(filePath);
        if (!stat.isFile()) {
            const error = new Error('Stored page file is unavailable.');
            error.status = 404;
            throw error;
        }
    } catch (error) {
        if (error.code === 'ENOENT') {
            error.status = 404;
            error.message = 'Stored page file is no longer available.';
        }
        throw error;
    }

    response.status(200);
    response.setHeader('Content-Type', 'application/octet-stream');
    response.setHeader('Content-Disposition', `attachment; filename="${file.slug}.download"`);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'private, no-store');
    await pipeline(fileSystem.createReadStream(filePath), response);
}

async function streamPageFilePackage(response, pageSlug, files) {
    const archive = new yazl.ZipFile();

    for (const file of files) {
        const filePath = getPageFilePath(file.storageKey);
        try {
            const stat = await fs.stat(filePath);
            if (!stat.isFile()) {
                const error = new Error('A stored page file is unavailable.');
                error.status = 409;
                throw error;
            }
        } catch (error) {
            if (error.code === 'ENOENT') {
                error.status = 409;
                error.message = 'A stored page file is missing. No files were removed.';
            }
            throw error;
        }
        archive.addFile(filePath, normalizePageFileName(file.originalName), {
            compressionLevel: 6,
        });
    }

    response.status(200);
    response.setHeader('Content-Type', 'application/zip');
    response.setHeader('Content-Disposition', `attachment; filename="${pageSlug}-files.zip"`);
    response.setHeader('Cache-Control', 'private, no-store');
    const finished = pipeline(archive.outputStream, response);
    archive.end();
    await finished;
}

module.exports = {
    MAX_PAGE_FILE_BYTES,
    MAX_PAGE_FILES_PER_PAGE,
    MAX_PAGE_PACKAGE_BYTES,
    createPageFileSlug,
    getPageFilePath,
    handlePageFileUpload,
    normalizePageFileName,
    removePageFile,
    streamPageFile,
    streamPageFilePackage,
};