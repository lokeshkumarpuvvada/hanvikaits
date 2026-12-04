const crypto = require('node:crypto');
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

async function sendEmail(config, email, subject, text, html) {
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

        const boundary = `hanvika-${crypto.randomBytes(12).toString('hex')}`;
        const body = html
            ? [
                `Content-Type: multipart/alternative; boundary="${boundary}"`,
                '',
                `--${boundary}`,
                'Content-Type: text/plain; charset=UTF-8',
                'Content-Transfer-Encoding: base64',
                '',
                Buffer.from(text).toString('base64').match(/.{1,76}/g).join('\r\n'),
                `--${boundary}`,
                'Content-Type: text/html; charset=UTF-8',
                'Content-Transfer-Encoding: base64',
                '',
                Buffer.from(html).toString('base64').match(/.{1,76}/g).join('\r\n'),
                `--${boundary}--`,
            ].join('\r\n')
            : [
                'Content-Type: text/plain; charset=UTF-8',
                '',
                text,
            ].join('\r\n');
        const rawMessage = [
            `From: ${config.from}`,
            `To: ${email}`,
            `Subject: ${subject}`,
            'MIME-Version: 1.0',
            body,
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
    await transporter.sendMail({
        from,
        to: email,
        subject,
        text,
        ...(html ? { html } : {}),
    });
}

async function sendLoginCode(config, email, code) {
    if (!/^\d{6}$/.test(code)) {
        throw new Error('Admin sign-in codes must contain exactly six digits.');
    }

    const text = [
        'HANVIKA IT SOLUTIONS',
        '',
        'Verify your Admin sign-in',
        'Use the one-time code below to securely sign in to your Hanvika Admin Panel.',
        '',
        code,
        '',
        'Select and copy the code above. Complete the verification steps shown on your Admin sign-in page. Protected Super Admin sign-ins require a second authenticator step.',
        'This code expires in 10 minutes and can be used only once.',
        'Never share this code. If you did not request it, you can ignore this email.',
    ].join('\n');
    const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:32px 12px;background:#f3f6fb;font-family:Arial,sans-serif;color:#17233a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e3e9f2;border-radius:12px;">
      <tr>
        <td style="padding:24px 28px 18px;">
          <table role="presentation" cellspacing="0" cellpadding="0">
            <tr>
              <td width="42" height="42" align="center" valign="middle" style="background:#e8f3ff;border:1px solid #b8d7f8;border-radius:10px;color:#1768ad;font-size:22px;font-weight:bold;">H</td>
              <td style="padding-left:12px;color:#15243a;font-size:17px;font-weight:bold;letter-spacing:1px;">HANVIKA<br><span style="color:#63738b;font-size:10px;font-weight:normal;letter-spacing:2px;">IT SOLUTIONS</span></td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:4px 28px 28px;">
          <h1 style="margin:0 0 10px;font-size:23px;line-height:1.35;">Verify your Admin sign-in</h1>
          <p style="margin:0 0 20px;color:#52627a;font-size:14px;line-height:1.6;">Use the one-time code below to securely sign in to your Hanvika Admin Panel.</p>
          <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 16px;">
            <tr>
              <td style="padding:12px 18px;border:1px solid #d6e3f2;border-radius:8px;background:#f7faff;">
                <code style="color:#1768ad;font-family:Consolas,'Courier New',monospace;font-size:30px;font-weight:bold;letter-spacing:8px;user-select:all;-webkit-user-select:all;">${code}</code>
              </td>
            </tr>
          </table>
          <p style="margin:0 0 16px;color:#52627a;font-size:13px;line-height:1.6;">Select and copy the code above. On the Admin sign-in page, choose <strong>Paste copied code</strong> or paste it into the code field, then choose <strong>Verify and sign in</strong>.</p>
          <p style="margin:0 0 10px;color:#52627a;font-size:13px;line-height:1.6;"><strong>This code expires in 10 minutes</strong> and can be used only once.</p>
          <p style="margin:0;color:#7a8799;font-size:12px;line-height:1.6;">Never share this code. If you did not request it, you can ignore this email.</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

    return sendEmail(
        config,
        email,
        'Your Hanvika Admin sign-in code',
        text,
        html,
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

async function sendAdminInvitationCode(config, email, code, verificationUrl) {
    if (!/^\d{6}$/.test(code)) {
        throw new Error('Admin invitation codes must contain exactly six digits.');
    }

    return sendEmail(
        config,
        email,
        'Your Hanvika Admin account verification code',
        [
            'A Hanvika Admin account was created for this email address.',
            '',
            `Open ${verificationUrl} and enter this one-time code:`,
            '',
            code,
            '',
            'This code expires in 10 minutes and can be used only once.',
            'If you did not expect this invitation, you can ignore this email.',
        ].join('\n'),
    );
}

async function sendAdminLoginLink(config, email, loginUrl) {
    const text = [
        'A secure sign-in link was requested for the Hanvika Admin Panel.',
        'Click the link below to access the Admin Panel:',
        loginUrl,
        'This one-time link expires in 10 minutes. Do not share it.',
        'If you did not request this link, you can ignore this email.',
    ].join('\n\n');
    const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:32px 12px;background:#f3f6fb;font-family:Arial,sans-serif;color:#17233a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e3e9f2;border-radius:12px;">
      <tr>
        <td style="padding:28px 32px 18px;">
          <table role="presentation" cellspacing="0" cellpadding="0">
            <tr>
              <td width="42" height="42" align="center" valign="middle" style="background:#e8f3ff;border:1px solid #b8d7f8;border-radius:10px;color:#1768ad;font-size:22px;font-weight:bold;">H</td>
              <td style="padding-left:12px;color:#15243a;font-size:17px;font-weight:bold;letter-spacing:1px;">HANVIKA<br><span style="color:#63738b;font-size:10px;font-weight:normal;letter-spacing:2px;">IT SOLUTIONS</span></td>
            </tr>
          </table>
        </td>
      </tr>
      <tr><td style="padding:0 32px;"><div style="height:1px;background:#e8edf4;"></div></td></tr>
      <tr>
        <td style="padding:28px 32px 32px;">
          <p style="margin:0 0 8px;color:#4384bd;font-size:11px;font-weight:bold;letter-spacing:1.5px;">ADMINISTRATOR ACCESS</p>
          <h1 style="margin:0 0 14px;font-size:24px;line-height:1.3;">Sign in securely</h1>
          <p style="margin:0 0 22px;color:#52627a;font-size:15px;line-height:1.6;">Use the button below to open the Hanvika Admin Panel.</p>
          <p style="margin:0 0 22px;"><a href="${loginUrl}" style="display:inline-block;padding:13px 22px;border-radius:7px;background:#1768ad;color:#ffffff;font-size:14px;font-weight:bold;text-decoration:none;">Access Admin Panel</a></p>
          <p style="margin:0 0 12px;color:#52627a;font-size:13px;line-height:1.6;">This one-time link expires in 10 minutes. Do not forward or share it.</p>
          <p style="margin:0;color:#7a8799;font-size:12px;line-height:1.6;">If the button does not work, open this link:<br><a href="${loginUrl}" style="color:#1768ad;overflow-wrap:anywhere;">Open Admin Panel</a></p>
          <p style="margin:24px 0 0;color:#7a8799;font-size:12px;line-height:1.6;">If you did not request access, you can ignore this email.</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
    return sendEmail(
        config,
        email,
        'Your secure Hanvika Admin Panel link',
        text,
        html,
    );
}

async function sendPageClientLoginLink(config, email, loginUrl) {
    const text = [
        'Welcome to the Hanvika Client Portal.',
        'Click the link below to access your assigned pages:',
        loginUrl,
        'This one-time sign-in link expires in 10 minutes. Do not share it.',
        'If you did not request this link, you can ignore this email.',
    ].join('\n\n');
    const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:32px 12px;background:#f3f6fb;font-family:Arial,sans-serif;color:#17233a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e3e9f2;border-radius:12px;">
      <tr>
        <td style="padding:28px 32px 18px;">
          <table role="presentation" cellspacing="0" cellpadding="0">
            <tr>
              <td width="42" height="42" align="center" valign="middle" style="background:#e8f3ff;border:1px solid #b8d7f8;border-radius:10px;color:#1768ad;font-size:22px;font-weight:bold;">H</td>
              <td style="padding-left:12px;color:#15243a;font-size:17px;font-weight:bold;letter-spacing:1px;">HANVIKA<br><span style="color:#63738b;font-size:10px;font-weight:normal;letter-spacing:2px;">IT SOLUTIONS</span></td>
            </tr>
          </table>
        </td>
      </tr>
      <tr><td style="padding:0 32px;"><div style="height:1px;background:#e8edf4;"></div></td></tr>
      <tr>
        <td style="padding:28px 32px 32px;">
          <p style="margin:0 0 8px;color:#4384bd;font-size:11px;font-weight:bold;letter-spacing:1.5px;">CLIENT PORTAL ACCESS</p>
          <h1 style="margin:0 0 14px;font-size:24px;line-height:1.3;">Access your Client Portal</h1>
          <p style="margin:0 0 22px;color:#52627a;font-size:15px;line-height:1.6;">Click below to securely open your assigned Hanvika pages.</p>
          <p style="margin:0 0 22px;"><a href="${loginUrl}" style="display:inline-block;padding:13px 22px;border-radius:7px;background:#1768ad;color:#ffffff;font-size:14px;font-weight:bold;text-decoration:none;">Access Client Portal</a></p>
          <p style="margin:0 0 12px;color:#52627a;font-size:13px;line-height:1.6;">This one-time link expires in 10 minutes. Do not forward or share it.</p>
          <p style="margin:0;color:#7a8799;font-size:12px;line-height:1.6;">If the button does not work, open this link:<br><a href="${loginUrl}" style="color:#1768ad;overflow-wrap:anywhere;">Open Client Portal</a></p>
          <p style="margin:24px 0 0;color:#7a8799;font-size:12px;line-height:1.6;">If you did not request access, you can ignore this email.</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
    return sendEmail(
        config,
        email,
        'Your secure Hanvika Client Portal link',
        text,
        html,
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
    sendAdminLoginLink,
    sendAdminInvitationCode,
    sendAdminVerificationLink,
    sendEmailChangeCode,
    sendLoginCode,
    sendPageClientLoginLink,
};
