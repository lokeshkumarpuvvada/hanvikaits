const nodemailer = require('nodemailer');

function getSmtpConfig() {
    const host = (process.env.SMTP_HOST || '').trim();
    const port = Number.parseInt(process.env.SMTP_PORT || '587', 10);
    const user = (process.env.SMTP_USER || '').trim();
    const password = process.env.SMTP_PASSWORD || '';
    const from = (process.env.SMTP_FROM || '').trim();
    const secureValue = (process.env.SMTP_SECURE || 'false').trim().toLowerCase();

    if (!host || !user || !password || !from) {
        const error = new Error('SMTP_HOST, SMTP_USER, SMTP_PASSWORD, and SMTP_FROM must be configured for email sign-in.');
        error.status = 503;
        throw error;
    }
    if (!['true', 'false'].includes(secureValue)) {
        const error = new Error('SMTP_SECURE must be either true or false.');
        error.status = 503;
        throw error;
    }
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        const error = new Error('SMTP_PORT must be a valid port number.');
        error.status = 503;
        throw error;
    }

    return {
        host,
        port,
        secure: secureValue === 'true',
        requireTLS: secureValue !== 'true',
        auth: { user, pass: password },
        from,
    };
}

async function sendLoginCode(config, email, code) {
    const { from, ...transportConfig } = config;
    const transporter = nodemailer.createTransport(transportConfig);
    await transporter.sendMail({
        from,
        to: email,
        subject: 'Your Hanvika admin sign-in code',
        text: `Your Hanvika admin sign-in code is ${code}. It expires in 10 minutes. If you did not request it, you can ignore this email.`,
    });
}

module.exports = {
    getSmtpConfig,
    sendLoginCode,
};
