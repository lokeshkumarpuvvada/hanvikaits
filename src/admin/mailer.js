const nodemailer = require('nodemailer');

function getMailConfig(env = process.env) {
    const provider = (env.ADMIN_EMAIL_PROVIDER || 'smtp').trim().toLowerCase();

    if (provider === 'gmail-api') {
        const clientId = (env.GOOGLE_OAUTH_CLIENT_ID || '').trim();
        const clientSecret = (env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim();
        const refreshToken = (env.GOOGLE_OAUTH_REFRESH_TOKEN || '').trim();
        const from = (env.GMAIL_FROM || '').trim();
        if (!clientId || !clientSecret || !refreshToken || !from) {
            const error = new Error(
                'GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_OAUTH_REFRESH_TOKEN, and GMAIL_FROM must be configured for Gmail API delivery.',
            );
            error.status = 503;
            throw error;
        }
        if (/[\r\n]/.test(from)) {
            const error = new Error('GMAIL_FROM must not contain line breaks.');
            error.status = 503;
            throw error;
        }
        return { provider, clientId, clientSecret, refreshToken, from };
    }

    if (provider !== 'smtp') {
        const error = new Error('ADMIN_EMAIL_PROVIDER must be either smtp or gmail-api.');
        error.status = 503;
        throw error;
    }

    const host = (env.SMTP_HOST || '').trim();
    const port = Number.parseInt(env.SMTP_PORT || '587', 10);
    const user = (env.SMTP_USER || '').trim();
    const password = env.SMTP_PASSWORD || '';
    const from = (env.SMTP_FROM || '').trim();
    const secureValue = (env.SMTP_SECURE || 'false').trim().toLowerCase();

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
        provider,
        host,
        port,
        secure: secureValue === 'true',
        requireTLS: secureValue !== 'true',
        auth: { user, pass: password },
        from,
    };
}

async function sendEmail(config, email, subject, text) {
    if (config.provider === 'gmail-api') {
        const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
                client_id: config.clientId,
                client_secret: config.clientSecret,
                refresh_token: config.refreshToken,
                grant_type: 'refresh_token',
            }),
            signal: AbortSignal.timeout(10000),
        });
        if (!tokenResponse.ok) {
            const error = new Error(`Google OAuth token request returned HTTP ${tokenResponse.status}.`);
            error.status = 503;
            throw error;
        }

        const tokenData = await tokenResponse.json();
        if (typeof tokenData.access_token !== 'string' || !tokenData.access_token) {
            const error = new Error('Google OAuth token response did not include an access token.');
            error.status = 503;
            throw error;
        }

        const rawMessage = [
            `From: ${config.from}`,
            `To: ${email}`,
            `Subject: ${subject}`,
            'MIME-Version: 1.0',
            'Content-Type: text/plain; charset=UTF-8',
            '',
            text,
        ].join('\r\n');
        const gmailResponse = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${tokenData.access_token}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ raw: Buffer.from(rawMessage).toString('base64url') }),
            signal: AbortSignal.timeout(10000),
        });
        if (!gmailResponse.ok) {
            const error = new Error(`Gmail API send request returned HTTP ${gmailResponse.status}.`);
            error.status = 503;
            throw error;
        }
        return;
    }

    if (config.provider !== 'smtp') {
        throw new Error('Unsupported email provider configuration.');
    }

    const { from, ...transportConfig } = config;
    const transporter = nodemailer.createTransport(transportConfig);
    await transporter.sendMail({ from, to: email, subject, text });
}

async function sendLoginCode(config, email, code) {
    return sendEmail(
        config,
        email,
        'Your Hanvika admin sign-in code',
        `Your Hanvika admin sign-in code is ${code}. It expires in 10 minutes. If you did not request it, you can ignore this email.`,
    );
}

async function sendAdminVerificationLink(config, email, verificationUrl) {
    return sendEmail(
        config,
        email,
        'Verify and create your Hanvika account',
        `Verify and create your Hanvika account by opening this link:\n\n${verificationUrl}\n\nThis link expires in 24 hours. If you did not request this account, you can ignore this email.`,
    );
}

async function sendPageClientLoginCode(config, email, code) {
    return sendEmail(
        config,
        email,
        'Your Hanvika client portal sign-in code',
        `Your Hanvika client portal sign-in code is ${code}. It expires in 10 minutes. If you did not request it, you can ignore this email.`,
    );
}

async function sendEmailChangeCode(config, email, code) {
    return sendEmail(
        config,
        email,
        'Confirm your Hanvika admin email change',
        `Your Hanvika admin email confirmation code is ${code}. It expires in 10 minutes. If you did not request this change, you can ignore this email.`,
    );
}

module.exports = {
    getMailConfig,
    sendAdminVerificationLink,
    sendEmailChangeCode,
    sendLoginCode,
    sendPageClientLoginCode,
};
