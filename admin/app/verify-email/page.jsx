'use client';

import { useEffect, useState } from 'react';

export default function VerifyEmailPage() {
    const [status, setStatus] = useState('verifying');
    const [message, setMessage] = useState('Verifying your email…');
    const [invitationMode, setInvitationMode] = useState(false);
    const [email, setEmail] = useState('');
    const [code, setCode] = useState('');

    useEffect(() => {
        const inviteEmail = new URLSearchParams(window.location.search).get('email');
        if (inviteEmail) {
            setInvitationMode(true);
            setEmail(inviteEmail);
            setStatus('code');
            setMessage('Enter the six-digit code from your invitation email.');
            return;
        }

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

    async function verifyInvitationCode(event) {
        event.preventDefault();
        setStatus('verifying');
        setMessage('');
        try {
            const response = await fetch('/api/admin/auth/verify-invitation-code', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, code }),
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(data.error || 'Invalid or expired invitation code.');
            }
            setStatus('success');
            setMessage('Email verified successfully. Redirecting to Admin…');
            window.setTimeout(() => {
                window.location.assign('/admin');
            }, 700);
        } catch (error) {
            setStatus('error');
            setMessage(error.message);
        }
    }

    return (
        <main className="login-shell">
            <section className="login-card" aria-live="polite">
                <div className="login-eyebrow"><span className="status-indicator" /> EMAIL VERIFICATION</div>
                <h1>{status === 'success' ? 'Verified.' : status === 'error' ? 'Unable to verify.' : invitationMode ? 'Enter your code.' : 'Please wait.'}</h1>
                {invitationMode && status !== 'success' ? (
                    <form className="login-form" onSubmit={verifyInvitationCode}>
                        <p className={`form-message ${status === 'error' ? 'error' : 'success'}`} role={status === 'error' ? 'alert' : 'status'}>{message}</p>
                        <label htmlFor="invitation-email">Invited email address</label>
                        <input id="invitation-email" type="email" value={email} readOnly />
                        <label htmlFor="invitation-code">Six-digit email code</label>
                        <input
                            id="invitation-code"
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            pattern="[0-9]{6}"
                            maxLength={6}
                            value={code}
                            onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                            required
                            disabled={status === 'verifying'}
                        />
                        <button className="button-primary" type="submit" disabled={status === 'verifying' || code.length !== 6}>
                            {status === 'verifying' ? 'Verifying…' : 'Verify email'} <span aria-hidden="true">→</span>
                        </button>
                    </form>
                ) : (
                    <>
                        <div className={`form-message ${status === 'error' ? 'error' : 'success'}`} role={status === 'error' ? 'alert' : 'status'}>{message}</div>
                        {status === 'error' && <a className="button-primary" href="/admin">Return to Admin <span aria-hidden="true">→</span></a>}
                    </>
                )}
            </section>
        </main>
    );
}