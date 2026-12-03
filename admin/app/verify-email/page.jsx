'use client';

import { useEffect, useState } from 'react';

export default function VerifyEmailPage() {
    const [status, setStatus] = useState('verifying');
    const [message, setMessage] = useState('Verifying your email…');

    useEffect(() => {
        const token = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token');
        if (!token) {
            setStatus('error');
            setMessage('This verification link is invalid or incomplete.');
            return;
        }

        fetch('/api/admin/auth/verify-email-link', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token }),
        })
            .then(async (response) => {
                const data = await response.json().catch(() => ({}));
                if (!response.ok) {
                    throw new Error(data.error || 'This verification link is invalid or expired.');
                }
                setStatus('success');
                setMessage('Email verified successfully. Redirecting to Admin…');
                window.setTimeout(() => {
                    window.location.assign('/admin');
                }, 700);
            })
            .catch((error) => {
                setStatus('error');
                setMessage(error.message);
            });
    }, []);

    return (
        <main className="login-shell">
            <section className="login-card" aria-live="polite">
                <div className="login-eyebrow"><span className="status-indicator" /> EMAIL VERIFICATION</div>
                <h1>{status === 'success' ? 'Verified.' : status === 'error' ? 'Unable to verify.' : 'Please wait.'}</h1>
                <div className={`form-message ${status === 'error' ? 'error' : 'success'}`}>{message}</div>
                {status === 'error' && <a className="button-primary" href="/admin">Return to Admin <span aria-hidden="true">→</span></a>}
            </section>
        </main>
    );
}