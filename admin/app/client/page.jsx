'use client';

import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';

function ClientLogin({ onLogin, initialError = '' }) {
    const [email, setEmail] = useState('');
    const [code, setCode] = useState('');
    const [codeRequested, setCodeRequested] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(initialError);
    const [notice, setNotice] = useState('');

    async function submit(event) {
        event.preventDefault();
        setBusy(true);
        setError('');
        setNotice('');
        try {
            if (codeRequested) {
                const result = await apiRequest('/client/auth/verify-code', {
                    method: 'POST',
                    body: JSON.stringify({ email, code }),
                });
                onLogin(result.user);
            } else {
                await apiRequest('/client/auth/request-code', {
                    method: 'POST',
                    body: JSON.stringify({ email }),
                });
                setCodeRequested(true);
                setNotice('If this email has client portal access, a one-time code has been sent.');
            }
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    }

    async function resendCode() {
        setBusy(true);
        setError('');
        setNotice('');
        try {
            await apiRequest('/client/auth/request-code', {
                method: 'POST',
                body: JSON.stringify({ email }),
            });
            setCode('');
            setNotice('If this email has client portal access, a new one-time code has been sent.');
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    }

    return (
        <main className="client-login-shell">
            <section className="card client-login-card">
                <span className="card-eyebrow">CLIENT PAGE ACCESS</span>
                <h1>Sign in to the client portal.</h1>
                <p className="bilingual-help">Use your verified Admin team email or an invited client email. Admin team access follows the assigned role; invited client access follows its page assignments. Suggested changes require approval before going public.</p>
                <form className="client-login-form" onSubmit={submit}>
                    <label htmlFor="client-email">Email address</label>
                    <input id="client-email" type="email" autoComplete="email" maxLength={254} required disabled={busy || codeRequested} value={email} onChange={(event) => setEmail(event.target.value)} />
                    {codeRequested && <>
                        <label htmlFor="client-code">One-time email code</label>
                        <input id="client-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required disabled={busy} value={code} onChange={(event) => setCode(event.target.value)} />
                        <button className="client-link-button" type="button" disabled={busy} onClick={resendCode}>Resend code</button>
                    </>}
                    {notice && <p className="client-message" role="status">{notice}</p>}
                    {error && <p className="client-message error" role="alert">{error}</p>}
                    <button className="button-primary" type="submit" disabled={busy}>{busy ? 'Please wait…' : (codeRequested ? 'Verify and sign in' : 'Send sign-in code')} <span aria-hidden="true">→</span></button>
                    {codeRequested && <button className="client-link-button" type="button" disabled={busy} onClick={() => { setCodeRequested(false); setCode(''); setNotice(''); setError(''); }}>Use a different email</button>}
                </form>
            </section>
        </main>
    );
}

function ClientPageEditor({ page, onBack, onSaved, setError, setNotice }) {
    const [draft, setDraft] = useState(page);
    const [saving, setSaving] = useState(false);
    const access = page.access;
    const canEdit = access.editIdentity || access.editContent || access.editLayout;

    function updateBlock(index, key, value) {
        setDraft((current) => ({
            ...current,
            blocks: current.blocks.map((block, blockIndex) => (
                blockIndex === index ? { ...block, [key]: value } : block
            )),
        }));
    }

    function updateLayout(key, value) {
        setDraft((current) => ({
            ...current,
            layout: { ...current.layout, [key]: value },
        }));
    }

    async function submit(event) {
        event.preventDefault();
        const changes = {};
        if (access.editIdentity) {
            changes.title = draft.title;
            changes.slug = draft.slug;
        }
        if (access.editContent) changes.blocks = draft.blocks;
        if (access.editLayout) changes.layout = draft.layout;
        if (!window.confirm('Send these changes to the page owner for approval? The public page will stay unchanged until they approve.')) return;

        setSaving(true);
        setError('');
        setNotice('');
        try {
            await apiRequest(`/client/pages/${page.id}/submit`, {
                method: 'POST',
                body: JSON.stringify(changes),
            });
            setNotice('Changes sent for approval. Your current public page has not changed.');
            await onSaved(page.id);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSaving(false);
        }
    }

    if (!canEdit) {
        return (
            <section className="card client-page-editor">
                <div className="card-heading">
                    <div><span className="card-eyebrow">READ-ONLY PAGE</span><h2>{page.title}</h2></div>
                    <button className="resource-edit-button" type="button" onClick={onBack}>Back to my pages</button>
                </div>
                <p className="bilingual-help">Your Viewer role allows you to read this page but not submit changes.</p>
                <section className="feature-editor page-preview" aria-label="Page content">
                    <h1>{page.title}</h1>
                    {page.blocks.map((block, index) => {
                        if (block.type === 'heading') return block.level === 3 ? <h3 key={index}>{block.text}</h3> : <h2 key={index}>{block.text}</h2>;
                        if (block.type === 'paragraph') return <p key={index}>{block.text}</p>;
                        if (block.type === 'list') return <ul key={index}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{item}</li>)}</ul>;
                        if (block.type === 'link') return <p key={index}><strong>{block.text}</strong> · <code>{block.url}</code></p>;
                        return null;
                    })}
                </section>
            </section>
        );
    }

    return (
        <form className="card client-page-editor" onSubmit={submit}>
            <div className="card-heading">
                <div><span className="card-eyebrow">ASSIGNED PAGE</span><h2>{page.title}</h2></div>
                <button className="resource-edit-button" type="button" onClick={onBack}>Back to my pages</button>
            </div>
            {page.pendingReview && <p className="client-pending-note">You have changes waiting for the page owner’s approval. Submitting again replaces your pending version.</p>}
            <p className="bilingual-help">You can edit only the fields enabled for your account. All changes are reviewed before going live.</p>
            <div className="client-edit-permissions">
                {access.editIdentity && <span>Title and URL</span>}
                {access.editContent && <span>Page content</span>}
                {access.editLayout && <span>Header and footer</span>}
            </div>
            <div className="editor-fields">
                {access.editIdentity && <>
                    <label>Page title<input required maxLength={120} value={draft.title} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} /></label>
                    <label>URL slug<input required maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={draft.slug} onChange={(event) => setDraft((current) => ({ ...current, slug: event.target.value.toLowerCase() }))} /><small>URL: /pages/{draft.slug}</small></label>
                </>}
            </div>
            {access.editLayout && page.pageType === 'standalone' && (
                <fieldset className="client-layout-editor">
                    <legend>My page header and footer</legend>
                    <div className="editor-fields">
                        <label>Header template<select value={draft.layout.headerTemplate} onChange={(event) => updateLayout('headerTemplate', event.target.value)}><option value="minimal">Minimal brand</option><option value="navigation">Section navigation</option><option value="centered">Centered brand</option></select></label>
                        <label>Footer template<select value={draft.layout.footerTemplate} onChange={(event) => updateLayout('footerTemplate', event.target.value)}><option value="minimal">Simple footer</option><option value="contact">Contact footer</option><option value="links">Section links</option></select></label>
                        <label>Brand name<input maxLength={120} value={draft.layout.brandName} onChange={(event) => updateLayout('brandName', event.target.value)} /></label>
                        <label>Header tagline<input maxLength={160} value={draft.layout.tagline} onChange={(event) => updateLayout('tagline', event.target.value)} /></label>
                        <label className="field-wide">Footer text<textarea rows={2} maxLength={500} value={draft.layout.footerText} onChange={(event) => updateLayout('footerText', event.target.value)} /></label>
                        {draft.layout.footerTemplate === 'contact' && <>
                            <label>Footer link text<input maxLength={120} value={draft.layout.footerLinkText} onChange={(event) => updateLayout('footerLinkText', event.target.value)} /></label>
                            <label>Footer link URL<input maxLength={2048} value={draft.layout.footerLinkUrl} onChange={(event) => updateLayout('footerLinkUrl', event.target.value)} /><small>Use a site path or HTTPS URL.</small></label>
                        </>}
                    </div>
                </fieldset>
            )}
            {access.editContent && (
                <>
                    <div className="section-divider"><span>PAGE CONTENT</span><span>{draft.blocks.length} sections</span></div>
                    <div className="client-content-blocks">
                        {draft.blocks.map((block, index) => (
                            <section className="feature-editor" key={`${index}-${block.type}`}>
                                <strong>{index + 1}. {block.type}</strong>
                                {block.type === 'heading' && <>
                                    <label>Heading level<select value={block.level} onChange={(event) => updateBlock(index, 'level', Number(event.target.value))}><option value={2}>Section heading</option><option value={3}>Subheading</option></select></label>
                                    <label>Heading text<input required maxLength={180} value={block.text} onChange={(event) => updateBlock(index, 'text', event.target.value)} /></label>
                                </>}
                                {block.type === 'paragraph' && <label>Paragraph<textarea required rows={4} maxLength={3000} value={block.text} onChange={(event) => updateBlock(index, 'text', event.target.value)} /></label>}
                                {block.type === 'list' && <label>List items<textarea required rows={4} value={block.items.join('\n')} onChange={(event) => updateBlock(index, 'items', event.target.value.split('\n'))} /><small>One item per line.</small></label>}
                                {block.type === 'link' && <div className="editor-fields"><label>Link text<input required maxLength={120} value={block.text} onChange={(event) => updateBlock(index, 'text', event.target.value)} /></label><label>Site path or HTTPS URL<input required maxLength={2048} value={block.url} onChange={(event) => updateBlock(index, 'url', event.target.value)} /></label></div>}
                            </section>
                        ))}
                    </div>
                </>
            )}
            <div className="client-submit-bar">
                <span>Save sends your changes to the page owner. They become public only after approval.</span>
                <button className="button-primary" type="submit" disabled={saving}>{saving ? 'Sending…' : 'Send for approval'} <span>→</span></button>
            </div>
        </form>
    );
}

export default function ClientPortal() {
    const [user, setUser] = useState(null);
    const [pages, setPages] = useState([]);
    const [page, setPage] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');

    async function loadPages() {
        const result = await apiRequest('/client/pages');
        setPages(result.pages);
    }

    useEffect(() => {
        apiRequest('/client/auth/me')
            .then((result) => setUser(result.user))
            .catch((requestError) => {
                if (!requestError.message.includes('authentication required')) setError(requestError.message);
            })
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        if (!user) return;
        loadPages().catch((requestError) => setError(requestError.message));
    }, [user]);

    async function openPage(pageId) {
        setError('');
        setNotice('');
        try {
            const result = await apiRequest(`/client/pages/${pageId}`);
            setPage(result.page);
        } catch (requestError) {
            setError(requestError.message);
        }
    }

    async function refreshPage(pageId) {
        const result = await apiRequest(`/client/pages/${pageId}`);
        setPage(result.page);
        await loadPages();
    }

    async function signOut() {
        setBusy(true);
        try {
            await apiRequest('/client/auth/logout', { method: 'POST' });
            setUser(null);
            setPage(null);
            setPages([]);
            setNotice('');
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    }

    if (loading) return <main className="client-login-shell"><div className="loading-card"><span className="loader" /> Checking page access…</div></main>;
    if (!user) return <ClientLogin initialError={error} onLogin={(client) => { setError(''); setUser(client); }} />;

    return (
        <main className="client-portal">
            <header className="client-portal-header">
                <div><span className="card-eyebrow">PAGE OWNER WORKSPACE</span><h1>Your pages</h1><p>Signed in as {user.email}</p></div>
                <button className="resource-edit-button" type="button" disabled={busy} onClick={signOut}>Sign out</button>
            </header>
            {notice && <div className="toast success" role="status">{notice}<button type="button" onClick={() => setNotice('')} aria-label="Dismiss">×</button></div>}
            {error && <div className="toast error" role="alert">{error}<button type="button" onClick={() => setError('')} aria-label="Dismiss">×</button></div>}
            {page ? (
                <ClientPageEditor
                    key={page.id}
                    page={page}
                    onBack={() => { setPage(null); setNotice(''); }}
                    onSaved={refreshPage}
                    setError={setError}
                    setNotice={setNotice}
                />
            ) : (
                <section className="card client-page-list">
                    <div className="card-heading"><div><span className="card-eyebrow">PAGE ACCESS</span><h2>{pages.length} {pages.length === 1 ? 'page' : 'pages'}</h2></div></div>
                    <p className="bilingual-help">{user.isAdminTeam
                        ? `Your ${user.role} role controls whether you can view or submit changes for these pages.`
                        : 'Only pages assigned to your email are shown here. Each page lists the exact edit options granted by its owner.'}</p>
                    {pages.length === 0 ? <p className="empty-inline">No pages are currently assigned. Contact the page owner if you need access.</p> : pages.map((item) => (
                        <article className="client-page-row" key={item.id}>
                            <div>
                                <strong>{item.title}</strong>
                                <small>{item.subdomain || `/pages/${item.slug}`} · {item.status === 'published' ? 'Public page' : 'Draft page'}</small>
                                <div className="client-edit-permissions">
                                    {item.editContent && <span>Page content</span>}
                                    {item.editIdentity && <span>Title and URL</span>}
                                    {item.editLayout && <span>Header and footer</span>}
                                    {item.pendingReview && <span className="pending">Changes awaiting approval</span>}
                                </div>
                            </div>
                            <button className="resource-edit-button" type="button" onClick={() => openPage(item.id)}>Open page</button>
                        </article>
                    ))}
                </section>
            )}
            <footer className="client-portal-footer">Private page editor · Your changes are reviewed before publishing</footer>
        </main>
    );
}
