'use client';

import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';

export default function AdminSignInLinkPage() {
    const [token, setToken] = useState('');
    const [status, setStatus] = useState('loading');
    const [message, setMessage] = useState('Checking your sign-in link…');

    useEffect(() => {
        const value = new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token');
        window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
        if (!value) {
            setStatus('error');
            setMessage('This sign-in link is invalid, expired, or already used.');
            return;
        }
        setToken(value);
        setStatus('ready');
        setMessage('Your secure sign-in link is ready. Continue to open the Admin Panel.');
    }, []);

    async function continueToAdmin() {
        setStatus('verifying');
        setMessage('Verifying your sign-in link…');
        try {
            await apiRequest('/auth/verify-link', {
                method: 'POST',
                body: JSON.stringify({ token }),
            });
            setStatus('success');
            setMessage('You are signed in. Opening the Admin Panel…');
            const adminPath = window.location.pathname.startsWith('/admin/')
                ? '/admin'
                : '/';
            window.setTimeout(() => window.location.assign(adminPath), 500);
        } catch (error) {
            setStatus('error');
            setMessage(error.message);
        }
    }

    return (
        <main className="login-shell">
            <section className="login-card" aria-live="polite">
                <a className="brand login-brand" href="../">
                    <span className="brand-mark">H</span>
                    <span><strong>HANVIKA</strong><small>CONTROL CENTER</small></span>
                </a>
                <div className="login-eyebrow"><span className="status-indicator" /> SECURE ADMIN ACCESS</div>
                <h1>{status === 'error' ? 'Unable to sign in.' : 'Continue to the Admin Panel.'}</h1>
                <p className={`form-message${status === 'error' ? ' error' : ' success'}`}>{message}</p>
                {status === 'ready' && (
                    <button className="button-primary" type="button" onClick={continueToAdmin}>
                        Continue to Admin Panel <span aria-hidden="true">→</span>
                    </button>
                )}
                {status === 'error' && <a className="login-text-button" href="/">Return to sign in</a>}
            </section>
            <div className="login-caption">HANVIKA IT SOLUTIONS <span>·</span> OPERATIONS PORTAL</div>
        </main>
    );
}
