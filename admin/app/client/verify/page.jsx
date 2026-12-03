'use client';

import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';

export default function ClientSignInLinkPage() {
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
        setMessage('Your secure sign-in link is ready. Continue to open the Client Portal.');
    }, []);

    async function continueToPortal() {
        setStatus('verifying');
        setMessage('Verifying your sign-in link…');
        try {
            await apiRequest('/client/auth/verify-link', {
                method: 'POST',
                body: JSON.stringify({ token }),
            });
            setStatus('success');
            setMessage('You are signed in. Opening the Client Portal…');
            const portalPath = window.location.pathname.startsWith('/admin/')
                ? '/admin/client'
                : '/client';
            window.setTimeout(() => window.location.assign(portalPath), 500);
        } catch (error) {
            setStatus('error');
            setMessage(error.message);
        }
    }

    return (
        <main className="client-login-shell">
            <section className="card client-login-card" aria-live="polite">
                <span className="card-eyebrow">SECURE CLIENT ACCESS</span>
                <h1>{status === 'error' ? 'Unable to sign in.' : 'Continue to your portal.'}</h1>
                <p className={`client-message${status === 'error' ? ' error' : ''}`}>{message}</p>
                {status === 'ready' && (
                    <button className="button-primary" type="button" onClick={continueToPortal}>
                        Continue to Client Portal <span aria-hidden="true">→</span>
                    </button>
                )}
                {status === 'error' && <a className="button-primary" href="../">Return to sign in</a>}
            </section>
        </main>
    );
}
