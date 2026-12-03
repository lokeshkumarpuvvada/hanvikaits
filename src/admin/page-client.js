const { sanitizePage } = require('./pages');

function clientPageError(message) {
    const error = new Error(message);
    error.status = 403;
    return error;
}

function sanitizeClientPageRevision(currentPage, input, access) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        const error = new Error('Page changes must be a JSON object.');
        error.status = 400;
        throw error;
    }

    const current = sanitizePage(currentPage);
    const allowed = new Set();
    if (access.editIdentity) {
        allowed.add('title');
        allowed.add('slug');
    }
    if (access.editContent) allowed.add('blocks');
    if (access.editLayout && current.pageType === 'standalone') allowed.add('layout');

    if (Object.keys(input).length === 0 || Object.keys(input).some((key) => !allowed.has(key))) {
        throw clientPageError('You can only submit changes for the page fields assigned to your account.');
    }

    return sanitizePage({
        ...current,
        ...input,
        status: current.status,
    });
}

module.exports = {
    sanitizeClientPageRevision,
};
