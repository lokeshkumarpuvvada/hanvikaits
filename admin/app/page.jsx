'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import adminPackage from '../package.json';
import { apiDownload, apiRequest } from './lib/api';
import { applyAdminTheme, DEFAULT_ADMIN_THEME, normalizeAdminTheme } from './theme.mjs';
import { recommendWebsiteTheme } from './theme-recommendation.mjs';
import { slugifyPageTitle, suggestPageSubdomain } from './page-subdomains.mjs';
import { PAGE_TEMPLATES, pageStarters } from './page-templates/index.mjs';
import PageFilesPortal from './page-files';

const navigation = [
    { id: 'overview', label: 'Overview', icon: '◫', permission: 'dashboard.view' },
    { id: 'uptime', label: 'Uptime monitor', icon: '◷', permission: 'dashboard.view' },
    { id: 'content', label: 'Website content', icon: '▤', permission: 'content.view' },
    { id: 'pages', label: 'Pages', icon: '▣', permission: 'pages.view', anyPermission: ['pages.files.manage'] },
    { id: 'backups', label: 'Database backup', icon: '⇩', permission: 'backups.manage' },
    { id: 'workflows', label: 'API & agent workflows', icon: '↻', permission: 'integrations.manage' },
    { id: 'users', label: 'Team & roles', icon: '♙', anyPermission: ['users.manage', 'roles.manage'] },
    { id: 'logs', label: 'Security logs', icon: '◈', permission: 'logs.view' },
    { id: 'account', label: 'My account', icon: '◉' },
];

const numberFormat = new Intl.NumberFormat('en-IN');
const adminVersion = `v${adminPackage.version}`;
const websiteFontPresets = {
    modern: {
        body: 'Inter, ui-sans-serif, system-ui, sans-serif',
        display: 'Inter, ui-sans-serif, system-ui, sans-serif',
    },
    editorial: {
        body: 'Inter, ui-sans-serif, system-ui, sans-serif',
        display: 'Georgia, "Times New Roman", serif',
    },
    technical: {
        body: '"Segoe UI", ui-sans-serif, system-ui, sans-serif',
        display: 'Consolas, "Liberation Mono", monospace',
    },
};
const defaultPageLayout = (brandName = '') => ({
    headerTemplate: 'minimal',
    footerTemplate: 'minimal',
    brandName,
    tagline: '',
    footerText: '',
    footerLinkText: '',
    footerLinkUrl: '',
});

function PageLayoutFields({ layout, onChange, disabled }) {
    const settings = { ...defaultPageLayout(), ...layout };
    const update = (key, value) => onChange({ ...settings, [key]: value });

    return (
        <fieldset className="page-layout-fields" disabled={disabled}>
            <legend>Standalone page header &amp; footer</legend>
            <p>These templates belong only to this page. They do not use Hanvika’s main website header or footer.</p>
            <div className="editor-fields">
                <label>Header template<select value={settings.headerTemplate} onChange={(event) => update('headerTemplate', event.target.value)}><option value="minimal">Minimal brand</option><option value="navigation">Section navigation</option><option value="centered">Centered brand</option></select><small>Section navigation links to this page’s headings.</small></label>
                <label>Footer template<select value={settings.footerTemplate} onChange={(event) => update('footerTemplate', event.target.value)}><option value="minimal">Simple footer</option><option value="contact">Contact footer</option><option value="links">Section links</option></select></label>
                <label>Brand name<input value={settings.brandName} maxLength={120} onChange={(event) => update('brandName', event.target.value)} /><small>Shown in this page’s header and footer.</small></label>
                <label>Header tagline<input value={settings.tagline} maxLength={160} onChange={(event) => update('tagline', event.target.value)} /></label>
                <label className="field-wide">Footer text<textarea value={settings.footerText} maxLength={500} rows={2} onChange={(event) => update('footerText', event.target.value)} /></label>
                {settings.footerTemplate === 'contact' && <>
                    <label>Footer link text<input value={settings.footerLinkText} maxLength={120} onChange={(event) => update('footerLinkText', event.target.value)} /><small>Optional. If set, provide a link URL too.</small></label>
                    <label>Footer link URL<input value={settings.footerLinkUrl} maxLength={2048} onChange={(event) => update('footerLinkUrl', event.target.value)} /><small>Use a site path or HTTPS URL.</small></label>
                </>}
            </div>
        </fieldset>
    );
}

function PageWebsitePreview({ page }) {
    const layout = { ...defaultPageLayout(page.title), ...page.layout };
    const headerTemplate = ['minimal', 'navigation', 'centered'].includes(layout.headerTemplate)
        ? layout.headerTemplate
        : 'minimal';
    const footerTemplate = ['minimal', 'contact', 'links'].includes(layout.footerTemplate)
        ? layout.footerTemplate
        : 'minimal';
    const isStandalone = page.pageType === 'standalone';
    const brandName = layout.brandName || page.title || 'Your page';
    const navigationLinks = page.blocks.reduce((links, block, index) => {
        if (block.type !== 'heading') return links;
        const headingSlug = block.text.toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '')
            .slice(0, 60);
        links.push({
            index,
            id: `section-${index + 1}${headingSlug ? `-${headingSlug}` : ''}`,
            label: block.text,
        });
        return links;
    }, []);

    return (
        <section className={`page-website-preview ${isStandalone ? 'is-standalone' : 'is-main'}`} aria-label="Page preview">
            <header className={`page-website-preview-header ${isStandalone ? `header-${headerTemplate}` : 'header-main'}`}>
                {isStandalone ? (
                    <div className="page-website-preview-header-inner">
                        <div className="page-website-preview-brand"><strong>{brandName}</strong>{layout.tagline && <span>{layout.tagline}</span>}</div>
                        {headerTemplate === 'navigation' && navigationLinks.length > 0 && <nav aria-label="Page sections">{navigationLinks.map((item) => <a href={`#${item.id}`} key={item.id}>{item.label}</a>)}</nav>}
                    </div>
                ) : (
                    <>
                        <div className="page-website-preview-topline">IT support in Guntur, Andhra Pradesh</div>
                        <div className="page-website-preview-header-inner">
                            <div className="page-website-preview-main-brand"><span aria-hidden="true">H</span><strong>HANVIKA<small>IT SOLUTIONS</small></strong></div>
                            <nav aria-label="Main navigation"><span>Home</span><span>Services</span>{page.navLabel && <span>{page.navLabel}</span>}<span>Contact</span></nav>
                            <span className="page-website-preview-quote">Get a quote</span>
                        </div>
                    </>
                )}
            </header>
            <main className="page-website-preview-main">
                <article className="page-website-preview-content">
                    {!isStandalone && <p className="page-website-preview-eyebrow">HANVIKA IT SOLUTIONS</p>}
                    <h1>{page.title || 'Untitled page'}</h1>
                    {page.blocks.map((block, index) => {
                        if (block.type === 'heading') {
                            return block.level === 3
                                ? <h3 id={navigationLinks.find((item) => item.index === index)?.id} key={index}>{block.text}</h3>
                                : <h2 id={navigationLinks.find((item) => item.index === index)?.id} key={index}>{block.text}</h2>;
                        }
                        if (block.type === 'paragraph') return <p key={index}>{block.text}</p>;
                        if (block.type === 'list') return <ul key={index}>{block.items.map((item, itemIndex) => <li key={itemIndex}>{item}</li>)}</ul>;
                        if (block.type === 'link') return <p key={index}><span className="page-website-preview-link">{block.text} <span aria-hidden="true">→</span></span></p>;
                        return null;
                    })}
                </article>
            </main>
            <footer className="page-website-preview-footer">
                {isStandalone ? (
                    <div className={`page-website-preview-footer-inner footer-${footerTemplate}`}>
                        <div className="page-website-preview-footer-copy">
                            {layout.footerText && <p>{layout.footerText}</p>}
                            {footerTemplate === 'contact' && layout.footerLinkText && <span className="page-website-preview-footer-cta">{layout.footerLinkText}</span>}
                            {footerTemplate === 'links' && navigationLinks.length > 0 && <nav aria-label="Page sections">{navigationLinks.map((item) => <a href={`#${item.id}`} key={item.id}>{item.label}</a>)}</nav>}
                        </div>
                        <small>© {brandName}</small>
                    </div>
                ) : (
                    <div className="page-website-preview-footer-inner"><strong>HANVIKA IT SOLUTIONS</strong><span>Public website footer</span></div>
                )}
            </footer>
        </section>
    );
}

function hasPermission(user, permission) {
    return Boolean(user?.permissions?.includes(permission));
}

function registerAdminPushServiceWorker() {
    const basePath = window.location.pathname === '/admin'
        || window.location.pathname.startsWith('/admin/')
        ? '/admin'
        : '';
    return navigator.serviceWorker.register(
        `${basePath}/admin-push-sw.js`,
        { scope: `${basePath}/`, updateViaCache: 'none' },
    );
}

function formatRoleName(role) {
    return String(role || '').replaceAll('_', ' ');
}

export default function AdminPage() {
    const [user, setUser] = useState(null);
    const [resources, setResources] = useState([]);
    const [activeSection, setActiveSection] = useState('overview');
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState('');
    const [error, setError] = useState('');
    const [theme, setTheme] = useState(DEFAULT_ADMIN_THEME);
    const [themeOwnerId, setThemeOwnerId] = useState(null);

    const refreshUser = useCallback(async () => {
        try {
            const result = await apiRequest('/auth/me');
            setUser(result.user);
        } catch (requestError) {
            setUser(null);
            if (!['Authentication required.', 'Session is invalid or expired.', 'Account is inactive or no longer exists.'].includes(requestError.message)) {
                setError(requestError.message);
            }
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        refreshUser();
    }, [refreshUser]);

    useEffect(() => {
        if (!('serviceWorker' in navigator)) return;
        registerAdminPushServiceWorker().catch((requestError) => {
            setError(`Admin notification worker update failed: ${requestError.message}`);
        });
    }, [setError]);

    useEffect(() => {
        if (!user?.id) {
            setThemeOwnerId(null);
            return;
        }

        try {
            const stored = window.localStorage.getItem(`hanvika-admin-theme:${user.id}`);
            if (stored) {
                const normalized = normalizeAdminTheme(JSON.parse(stored));
                if (!normalized) throw new Error('Saved theme settings are invalid.');
                setTheme(normalized);
            } else {
                setTheme(DEFAULT_ADMIN_THEME);
            }
        } catch (themeError) {
            setTheme(DEFAULT_ADMIN_THEME);
            setError(themeError.message === 'Saved theme settings are invalid.'
                ? themeError.message
                : 'Could not load the saved theme from this browser.');
        }
        setThemeOwnerId(user.id);
    }, [user?.id, setError]);

    useEffect(() => {
        const root = document.documentElement;
        if (!user?.id || themeOwnerId !== user.id) {
            root.dataset.adminTheme = 'dark';
            root.style.removeProperty('--custom-gradient');
            root.style.removeProperty('--custom-accent');
            return;
        }

        applyAdminTheme(root, theme);
        try {
            window.localStorage.setItem(`hanvika-admin-theme:${user.id}`, JSON.stringify(theme));
        } catch {
            setError('Theme is active but could not be saved in this browser.');
        }
    }, [theme, themeOwnerId, user?.id, setError]);

    useEffect(() => {
        if (!user || !hasPermission(user, 'resources.view')) {
            setResources([]);
            return undefined;
        }

        let current = true;
        const loadResources = async () => {
            try {
                const result = await apiRequest('/resources');
                if (current) setResources(result.resources);
            } catch (requestError) {
                if (current) setError(requestError.message);
            }
        };

        loadResources();
        const interval = window.setInterval(loadResources, 60000);
        return () => {
            current = false;
            window.clearInterval(interval);
        };
    }, [user?.id, user?.role, user?.permissions]);

    const allowedNavigation = useMemo(() => {
        const items = [
            ...navigation,
            ...resources.map((resource) => ({
                id: `resource:${resource.id}`,
                label: resource.label,
                icon: '▦',
            })),
        ];
        return items.filter((item) => (
            !item.permission && !item.anyPermission
                ? true
                : (item.permission && hasPermission(user, item.permission))
                    || (item.anyPermission && item.anyPermission.some((permission) => hasPermission(user, permission)))
        ));
    }, [resources, user]);

    useEffect(() => {
        if (!allowedNavigation.some((item) => item.id === activeSection) && allowedNavigation.length) {
            setActiveSection(allowedNavigation[0].id);
        }
    }, [activeSection, allowedNavigation]);

    useEffect(() => {
        const handleNavigation = (event) => {
            setActiveSection(event.detail);
        };
        window.addEventListener('hanvika:navigate', handleNavigation);
        return () => window.removeEventListener('hanvika:navigate', handleNavigation);
    }, []);

    async function signOut() {
        setError('');
        try {
            await apiRequest('/auth/logout', { method: 'POST' });
            setUser(null);
            setActiveSection('overview');
            setNotice('You have signed out.');
        } catch (requestError) {
            setError(requestError.message);
        }
    }

    if (loading) {
        return <main className="loading-screen"><span className="loader" /> Securing your workspace…</main>;
    }

    if (!user) {
        return (
            <LoginScreen
                notice={notice}
                error={error}
                setError={setError}
                onAuthenticated={refreshUser}
            />
        );
    }

    if (user.mfaSetupRequired) {
        return (
            <AuthenticatorSetup
                error={error}
                setError={setError}
                onAuthenticated={refreshUser}
            />
        );
    }

    return (
        <main className="app-shell">
            <aside className="sidebar">
                <a className="brand" href="#" aria-label="Hanvika admin home">
                    <span className="brand-mark">H</span>
                    <span><strong>HANVIKA</strong><small>2FA ADMIN PAGE · {adminVersion}</small></span>
                </a>
                <div className="workspace-label">WORKSPACE</div>
                <nav className="primary-nav" aria-label="Admin sections">
                    {allowedNavigation.map((item) => (
                        <button
                            className={`nav-item ${activeSection === item.id ? 'active' : ''}`}
                            key={item.id}
                            onClick={() => { setActiveSection(item.id); setError(''); setNotice(''); }}
                        >
                            <span className="nav-icon" aria-hidden="true">{item.icon}</span>
                            <span>{item.label}</span>
                            {item.id === 'logs' && <span className="nav-live-dot" />}
                        </button>
                    ))}
                </nav>
                <div className="sidebar-bottom">
                    <div className="environment-card">
                        <span className="status-indicator" />
                        <div><strong>Protected workspace</strong><small>Secure session active</small></div>
                    </div>
                    <button className="profile-button" onClick={signOut}>
                        <span className="avatar">{user.email.slice(0, 1).toUpperCase()}</span>
                        <span className="profile-details"><strong>{user.email}</strong><small>{user.roleLabel || formatRoleName(user.role)}</small></span>
                        <span className="signout-icon" aria-hidden="true">↗</span>
                    </button>
                </div>
            </aside>

            <section className="main-area">
                <header className="topbar">
                    <div className="breadcrumbs"><span>Hanvika</span><i>/</i><strong>{allowedNavigation.find((item) => item.id === activeSection)?.label || 'Overview'}</strong></div>
                    <div className="topbar-right">
                        <ThemeSwitcher theme={theme} onChange={setTheme} />
                        <button className="mobile-signout-button" type="button" onClick={signOut}>Sign out</button>
                        <span className="secure-label"><span className="status-indicator" /> SECURE ADMIN</span>
                        <span className="topbar-divider" />
                        <span className="today-label">{new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                    </div>
                </header>
                <div className="page-content">
                    {notice && <div className="toast success" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss">×</button></div>}
                    {error && <div className="toast error" role="alert">{error}<button onClick={() => setError('')} aria-label="Dismiss">×</button></div>}
                    {activeSection === 'overview' && <Overview user={user} setError={setError} />}
                    {activeSection === 'uptime' && <UptimeMonitor user={user} setNotice={setNotice} />}
                    {activeSection === 'content' && <ContentManager user={user} setError={setError} setNotice={setNotice} />}
                    {activeSection === 'pages' && <PageManager user={user} setError={setError} setNotice={setNotice} />}
                    {activeSection === 'backups' && hasPermission(user, 'backups.manage') && <DatabaseBackups setError={setError} setNotice={setNotice} />}
                    {activeSection === 'workflows' && hasPermission(user, 'integrations.manage') && <WorkflowManager user={user} setError={setError} setNotice={setNotice} />}
                    {activeSection === 'users' && <UserManager user={user} onUserRefresh={refreshUser} setError={setError} setNotice={setNotice} />}
                    {activeSection === 'logs' && hasPermission(user, 'logs.view') && <SecurityLogs setError={setError} />}
                    {activeSection === 'account' && <AccountSettings user={user} onAccountUpdated={setUser} setError={setError} setNotice={setNotice} />}
                    {activeSection.startsWith('resource:') && (
                        <DatabaseResource
                            resourceId={activeSection.slice('resource:'.length)}
                            user={user}
                            setError={setError}
                            setNotice={setNotice}
                        />
                    )}
                    <footer className="page-footer"><span>HANVIKA IT SOLUTIONS</span><span>Protected admin workspace · Session expires automatically</span></footer>
                </div>
            </section>
        </main>
    );
}

function LoginScreen({ notice, error, setError, onAuthenticated }) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [method, setMethod] = useState('email');
    const [codeRequested, setCodeRequested] = useState(false);
    const [code, setCode] = useState('');
    const [superAdminStep, setSuperAdminStep] = useState('request');
    const [pushChallenge, setPushChallenge] = useState(null);
    const [authenticatorCode, setAuthenticatorCode] = useState('');
    const [recoveryCode, setRecoveryCode] = useState('');
    const [useRecoveryCode, setUseRecoveryCode] = useState(false);
    const [message, setMessage] = useState('');
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        if (!pushChallenge) return undefined;

        let active = true;
        let timer;
        async function pollApproval() {
            try {
                const result = await apiRequest('/auth/super-admin/push/status', {
                    method: 'POST',
                    body: JSON.stringify(pushChallenge),
                });
                if (!active) return;
                if (result.status === 'approved') {
                    setPushChallenge(null);
                    setSuperAdminStep('request');
                    await onAuthenticated();
                    return;
                }
                if (result.status === 'rejected' || result.status === 'expired') {
                    setPushChallenge(null);
                    setSuperAdminStep('request');
                    setMessage(result.status === 'rejected'
                        ? 'The phone rejected this sign-in request.'
                        : 'The phone approval request expired. Try again.');
                    return;
                }
                timer = setTimeout(pollApproval, 2500);
            } catch (requestError) {
                if (!active) return;
                setPushChallenge(null);
                setSuperAdminStep('request');
                setError(requestError.message);
            }
        }

        pollApproval();
        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [onAuthenticated, pushChallenge, setError]);

    async function requestCode() {
        setSubmitting(true);
        setError('');
        setMessage('');
        try {
            const result = await apiRequest('/auth/request-code', {
                method: 'POST',
                body: JSON.stringify({ email }),
            });
            if (codeRequested) setCode('');
            setCodeRequested(true);
            setMessage(result.message);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSubmitting(false);
        }
    }

    async function pasteCode() {
        setError('');
        if (!navigator.clipboard?.readText) {
            setError('Clipboard access is unavailable. Copy the code from your email, then paste it directly into the code field.');
            return;
        }

        try {
            const clipboardText = (await navigator.clipboard.readText()).trim();
            if (!/^\d{6}$/.test(clipboardText)) {
                setError('Copy only the six-digit code from your email, then try Paste copied code again.');
                return;
            }
            setCode(clipboardText);
        } catch {
            setError('Clipboard access is unavailable. Copy the code from your email, then paste it directly into the code field.');
        }
    }

    async function requestSuperAdminCode() {
        setSubmitting(true);
        setError('');
        setMessage('');
        try {
            const result = await apiRequest('/auth/super-admin/request-code', {
                method: 'POST',
                body: JSON.stringify({}),
            });
            setCode('');
            setSuperAdminStep('email-code');
            setMessage(result.message);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSubmitting(false);
        }
    }

    async function startSuperAdminSignIn() {
        setSubmitting(true);
        setError('');
        setMessage('');
        try {
            const result = await apiRequest('/auth/super-admin/push/request', {
                method: 'POST',
                body: JSON.stringify({}),
            });
            if (result.mode === 'push') {
                setPushChallenge({
                    challengeId: result.challengeId,
                    pollingToken: result.pollingToken,
                });
                setSuperAdminStep('push');
                setMessage('A sign-in approval request was sent to your registered Android phone.');
            } else {
                const codeResult = await apiRequest('/auth/super-admin/request-code', {
                    method: 'POST',
                    body: JSON.stringify({}),
                });
                setSuperAdminStep('email-code');
                setMessage(codeResult.message);
            }
        } catch (requestError) {
            try {
                const codeResult = await apiRequest('/auth/super-admin/request-code', {
                    method: 'POST',
                    body: JSON.stringify({}),
                });
                setSuperAdminStep('email-code');
                setMessage(codeResult.message);
                setError('');
            } catch (fallbackError) {
                setSuperAdminStep('push-unavailable');
                setMessage('Phone approval could not be started. Use a saved recovery code or try again.');
                setError(fallbackError.message || requestError.message);
            }
        } finally {
            setSubmitting(false);
        }
    }

    async function submit(event) {
        event.preventDefault();
        if (method === 'password') {
            setSubmitting(true);
            setError('');
            try {
                await apiRequest('/auth/password', {
                    method: 'POST',
                    body: JSON.stringify({ email, password }),
                });
                await onAuthenticated();
            } catch (requestError) {
                setError(requestError.message);
            } finally {
                setSubmitting(false);
            }
            return;
        }

        if (method === 'authenticator') {
            if (superAdminStep === 'request') {
                await startSuperAdminSignIn();
                return;
            }

            setSubmitting(true);
            setError('');
            try {
                if (superAdminStep === 'push-recovery' || superAdminStep === 'push-unavailable') {
                    await apiRequest('/auth/super-admin/push/recovery', {
                        method: 'POST',
                        body: JSON.stringify({ recoveryCode }),
                    });
                    setPushChallenge(null);
                    await onAuthenticated();
                    return;
                }
                if (superAdminStep === 'email-code') {
                    const result = await apiRequest('/auth/super-admin/verify-email-code', {
                        method: 'POST',
                        body: JSON.stringify({ code }),
                    });
                    if (result.nextStep === 'authenticator-setup') {
                        await onAuthenticated();
                    } else {
                        setCode('');
                        setSuperAdminStep('authenticator');
                        setMessage('Email code verified. Now enter a code from your authenticator app.');
                    }
                } else {
                    await apiRequest('/auth/super-admin/verify-totp', {
                        method: 'POST',
                        body: JSON.stringify({
                            ...(useRecoveryCode ? { recoveryCode } : { totpCode: authenticatorCode }),
                        }),
                    });
                    await onAuthenticated();
                }
            } catch (requestError) {
                setError(requestError.message);
            } finally {
                setSubmitting(false);
            }
            return;
        }

        if (!codeRequested) {
            await requestCode();
            return;
        }

        setSubmitting(true);
        setError('');
        try {
            await apiRequest('/auth/verify-code', {
                method: 'POST',
                body: JSON.stringify({ email, code }),
            });
            await onAuthenticated();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSubmitting(false);
        }
    }

    function useAnotherEmail() {
        setCodeRequested(false);
        setEmail('');
        setCode('');
        setMessage('');
        setError('');
    }

    function switchMethod(nextMethod) {
        setPushChallenge(null);
        setMethod(nextMethod);
        setPassword('');
        setCodeRequested(false);
        setSuperAdminStep('request');
        setCode('');
        setAuthenticatorCode('');
        setRecoveryCode('');
        setUseRecoveryCode(false);
        setMessage('');
        setError('');
    }

    return (
        <main className="login-shell">
            <div className="login-orbit orbit-a" /><div className="login-orbit orbit-b" />
            <section className="login-card">
                <a className="brand login-brand" href="#"><span className="brand-mark">H</span><span><strong>HANVIKA</strong><small>2FA ADMIN PAGE · {adminVersion}</small></span></a>
                <div className="login-eyebrow"><span className="status-indicator" /> PRIVATE ADMINISTRATOR ACCESS</div>
                <h1>Welcome back<span>.</span></h1>
                <p className="login-description">
                    {method === 'email'
                        ? 'Team members can sign in with a one-time email code.'
                        : method === 'password'
                            ? 'Team members can sign in with their account password.'
                        : superAdminStep === 'request'
                            ? 'Super Admin sign-in uses a registered Android approval. First-time setup uses an email code and authenticator.'
                            : superAdminStep === 'email-code'
                                ? 'Step 1 of 2: Enter the email code sent to the protected Super Admin account.'
                                : superAdminStep === 'authenticator'
                                    ? 'Step 2 of 2: Email verified. Now enter a code from the authenticator app.'
                                    : superAdminStep === 'push-recovery'
                                        ? 'Use one saved, single-use recovery code only if your registered phone is unavailable.'
                                            : superAdminStep === 'push-unavailable'
                                                ? 'Phone approval is unavailable. Use a saved, single-use recovery code or try again.'
                                        : 'Approve this sign-in request on a registered Android phone.'}
                </p>
                {(message || notice) && <div className="form-message success" role="status">{message || notice}</div>}
                {error && <div className="form-message error" role="alert">{error}</div>}
                <form className="login-form" onSubmit={submit}>
                    {method === 'email' && (
                        <>
                            <label htmlFor="email">Email address</label>
                            <input id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={254} disabled={submitting || codeRequested} />
                        </>
                    )}
                    {method === 'password' && (
                        <>
                            <label htmlFor="password-email">Email address</label>
                            <input id="password-email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={254} disabled={submitting} />
                            <label htmlFor="sign-in-password">Password</label>
                            <input id="sign-in-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required maxLength={128} disabled={submitting} />
                        </>
                    )}
                    {method === 'authenticator' && superAdminStep === 'email-code' && (
                        <>
                            <label htmlFor="super-admin-email-code">Six-digit email code</label>
                            <input id="super-admin-email-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} required maxLength={6} disabled={submitting} />
                            <div className="login-code-actions">
                                <button className="login-text-button" type="button" onClick={pasteCode} disabled={submitting}>Paste copied code</button>
                                <button className="login-text-button" type="button" onClick={requestSuperAdminCode} disabled={submitting}>{submitting ? 'Sending…' : 'Send another code'}</button>
                            </div>
                        </>
                    )}
                    {method === 'authenticator' && superAdminStep === 'authenticator' && (
                        <>
                            <label htmlFor="super-admin-authenticator">{useRecoveryCode ? 'One-time recovery code' : 'Authenticator app code'}</label>
                            {useRecoveryCode ? (
                                <input id="super-admin-authenticator" type="text" autoComplete="off" value={recoveryCode} onChange={(event) => setRecoveryCode(event.target.value.trim())} required maxLength={64} disabled={submitting} />
                            ) : (
                                <input id="super-admin-authenticator" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" value={authenticatorCode} onChange={(event) => setAuthenticatorCode(event.target.value.replace(/\D/g, '').slice(0, 6))} required maxLength={6} disabled={submitting} />
                            )}
                            <button className="login-text-button" type="button" onClick={() => setUseRecoveryCode((current) => !current)} disabled={submitting}>
                                {useRecoveryCode ? 'Use authenticator app instead' : 'Use a recovery code'}
                            </button>
                        </>
                    )}
                    {method === 'authenticator' && superAdminStep === 'push' && (
                        <div className="form-message success" role="status">
                            Waiting for approval on your registered Android phone. This request expires in two minutes.
                        </div>
                    )}
                    {method === 'authenticator'
                        && ['push-recovery', 'push-unavailable'].includes(superAdminStep) && (
                            <>
                                <label htmlFor="super-admin-push-recovery">One-time recovery code</label>
                                <input
                                    id="super-admin-push-recovery"
                                    type="text"
                                    autoComplete="off"
                                    value={recoveryCode}
                                    onChange={(event) => setRecoveryCode(event.target.value.trim())}
                                    required
                                    maxLength={24}
                                    disabled={submitting}
                                />
                            </>
                        )}
                    {method === 'email' && codeRequested && (
                        <>
                            <label htmlFor="sign-in-code">Six-digit email code</label>
                            <input
                                id="sign-in-code"
                                type="text"
                                inputMode="numeric"
                                autoComplete="one-time-code"
                                pattern="[0-9]{6}"
                                value={code}
                                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                                required
                                maxLength={6}
                                disabled={submitting}
                            />
                            <div className="login-code-actions">
                                <button className="login-text-button" type="button" onClick={pasteCode} disabled={submitting}>Paste copied code</button>
                            </div>
                            <p className="login-description">The code expires in 10 minutes. If you request another code, use only the newest one.</p>
                        </>
                    )}
                    {method === 'authenticator' && superAdminStep === 'request' && (
                        <button className="button-primary" type="submit" disabled={submitting}>
                            {submitting ? 'Checking secure sign-in…' : 'Continue as Super Admin'} <span aria-hidden="true">→</span>
                        </button>
                    )}
                    {method === 'authenticator' && superAdminStep === 'email-code' && (
                        <button className="button-primary" type="submit" disabled={submitting || code.length !== 6}>
                            {submitting ? 'Verifying code…' : 'Verify email code'} <span aria-hidden="true">→</span>
                        </button>
                    )}
                    {method === 'authenticator' && superAdminStep === 'authenticator' && (
                        <button className="button-primary" type="submit" disabled={submitting || (useRecoveryCode ? !recoveryCode : authenticatorCode.length !== 6)}>
                            {submitting ? 'Verifying…' : 'Sign in securely'} <span aria-hidden="true">→</span>
                        </button>
                    )}
                    {method === 'authenticator'
                        && ['push-recovery', 'push-unavailable'].includes(superAdminStep) && (
                        <button className="button-primary" type="submit" disabled={submitting || recoveryCode.length !== 24}>
                            {submitting ? 'Verifying…' : 'Use recovery code'} <span aria-hidden="true">→</span>
                        </button>
                    )}
                    {method === 'email' && (
                        <button className="button-primary" type="submit" disabled={submitting || (codeRequested && code.length !== 6)}>
                            {submitting
                                ? (codeRequested ? 'Verifying code…' : 'Sending code…')
                                : (codeRequested ? 'Verify and sign in' : 'Email me a sign-in code')}
                            <span aria-hidden="true">→</span>
                        </button>
                    )}
                    {method === 'password' && (
                        <button className="button-primary" type="submit" disabled={submitting || !email || !password}>
                            {submitting ? 'Signing in…' : 'Sign in with password'}
                            <span aria-hidden="true">→</span>
                        </button>
                    )}
                    {method === 'email' && codeRequested && (
                        <div className="login-code-actions">
                            <button className="login-text-button" type="button" onClick={requestCode} disabled={submitting}>{submitting ? 'Sending…' : 'Send another code'}</button>
                            <button className="login-text-button" type="button" onClick={useAnotherEmail} disabled={submitting}>Use another email</button>
                        </div>
                    )}
                </form>
                {method === 'authenticator' && superAdminStep === 'push' && (
                    <div className="login-code-actions">
                        <button
                            className="login-text-button"
                            type="button"
                            onClick={() => {
                                setPushChallenge(null);
                                setSuperAdminStep('push-recovery');
                                setRecoveryCode('');
                                setMessage('');
                                setError('');
                            }}
                            disabled={submitting}
                        >
                            Use a recovery code
                        </button>
                        <button className="login-text-button" type="button" onClick={startSuperAdminSignIn} disabled={submitting}>
                            Send approval again
                        </button>
                    </div>
                )}
                {method === 'authenticator' && superAdminStep === 'push-recovery' && (
                    <div className="login-code-actions">
                        <button className="login-text-button" type="button" onClick={() => { setSuperAdminStep('request'); setRecoveryCode(''); setError(''); }} disabled={submitting}>
                            Back to phone approval
                        </button>
                    </div>
                )}
                {method === 'authenticator' && superAdminStep === 'push-unavailable' && (
                    <div className="login-code-actions">
                        <button className="login-text-button" type="button" onClick={startSuperAdminSignIn} disabled={submitting}>
                            Try phone approval again
                        </button>
                    </div>
                )}
                <div className="login-code-actions">
                    <button
                        className="login-text-button"
                        type="button"
                        onClick={() => switchMethod(method === 'email'
                            ? 'password'
                            : 'email')}
                        disabled={submitting}
                    >
                        {method === 'email'
                            ? 'Password sign-in'
                            : method === 'password'
                                ? 'Back to email sign-in'
                                : 'Back to team sign-in'}
                    </button>
                    {method !== 'authenticator' && (
                        <button
                            className="login-text-button"
                            type="button"
                            onClick={() => switchMethod('authenticator')}
                            disabled={submitting}
                        >
                            Super Admin sign-in
                        </button>
                    )}
                </div>
                <div className="login-foot"><span>◈</span> Access is monitored and protected.</div>
            </section>
            <div className="login-caption">HANVIKA IT SOLUTIONS <span>·</span> OPERATIONS PORTAL</div>
        </main>
    );
}

function AuthenticatorSetup({ error, setError, onAuthenticated }) {
    const [setupInfo, setSetupInfo] = useState(null);
    const [code, setCode] = useState('');
    const [recoveryCodes, setRecoveryCodes] = useState(null);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');

    async function startSetup() {
        setBusy(true);
        setError('');
        try {
            const result = await apiRequest('/auth/totp/setup', { method: 'POST' });
            setSetupInfo(result);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    }

    async function verifySetup(event) {
        event.preventDefault();
        setBusy(true);
        setError('');
        try {
            const result = await apiRequest('/auth/totp/verify-setup', {
                method: 'POST',
                body: JSON.stringify({ code }),
            });
            setRecoveryCodes(result.recoveryCodes);
            setSetupInfo(null);
            setCode('');
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    }

    async function copySecret() {
        try {
            await navigator.clipboard.writeText(setupInfo.secret);
            setMessage('Authenticator setup key copied.');
        } catch {
            setError('Could not copy the setup key. Select and copy it manually.');
        }
    }

    return (
        <main className="login-shell">
            <div className="login-orbit orbit-a" /><div className="login-orbit orbit-b" />
            <section className="login-card mfa-setup-card">
                <a className="brand login-brand" href="#"><span className="brand-mark">H</span><span><strong>HANVIKA</strong><small>2FA ADMIN PAGE · {adminVersion}</small></span></a>
                <div className="login-eyebrow"><span className="status-indicator" /> SUPER ADMIN SECURITY SETUP</div>
                <h1>Protect your account<span>.</span></h1>
                <p className="login-description">Set up the phone authenticator app before entering the admin panel.</p>
                {error && <div className="form-message error" role="alert">{error}</div>}
                {message && <div className="form-message success" role="status">{message}</div>}

                {recoveryCodes ? (
                    <div className="mfa-recovery-panel">
                        <h2>Save your recovery codes</h2>
                        <p>Each code works once if your phone is unavailable. These codes are shown only now.</p>
                        <ul className="mfa-recovery-codes">{recoveryCodes.map((recoveryCode) => <li key={recoveryCode}><code>{recoveryCode}</code></li>)}</ul>
                        <button className="button-primary" type="button" onClick={onAuthenticated}>I saved the codes — continue <span>→</span></button>
                    </div>
                ) : setupInfo ? (
                    <form className="login-form" onSubmit={verifySetup}>
                        <p className="mfa-setup-instructions">On your phone, open Google Authenticator, Microsoft Authenticator, or another TOTP app. Add an account manually with this key.</p>
                        <label htmlFor="mfa-setup-key">Authenticator setup key</label>
                        <div className="mfa-secret-row"><code id="mfa-setup-key">{setupInfo.secret}</code><button className="login-text-button" type="button" onClick={copySecret} disabled={busy}>Copy</button></div>
                        <p className="mfa-setup-instructions">Account label: Hanvika Super Admin · Issuer: Hanvika Admin · Time-based · 6 digits</p>
                        <label htmlFor="mfa-verification-code">Six-digit code from the app</label>
                        <input id="mfa-verification-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} maxLength={6} required disabled={busy} />
                        <button className="button-primary" type="submit" disabled={busy || code.length !== 6}>{busy ? 'Verifying…' : 'Enable authenticator'} <span>→</span></button>
                    </form>
                ) : (
                    <div className="login-form">
                        <p className="mfa-setup-instructions">Admin access stays locked until a code from your phone authenticator app is verified.</p>
                        <button className="button-primary" type="button" onClick={startSetup} disabled={busy}>{busy ? 'Preparing setup…' : 'Set up phone authenticator'} <span>→</span></button>
                    </div>
                )}
                <div className="login-foot"><span>◈</span> Keep your authenticator and recovery codes private.</div>
            </section>
            <div className="login-caption">HANVIKA IT SOLUTIONS <span>·</span> OPERATIONS PORTAL</div>
        </main>
    );
}

function PageHeading({ eyebrow, title, description, actions }) {
    return (
        <div className="page-heading">
            <div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>
            {actions && <div className="heading-actions">{actions}</div>}
        </div>
    );
}

function UptimeMonitor({ user, setNotice }) {
    const workflowUrl = 'https://github.com/lokeshkumarpuvvada/hanvikaits/actions/workflows/uptime-ping.yml';
    const canManage = hasPermission(user, 'integrations.manage');
    const [targets, setTargets] = useState([]);
    const [url, setUrl] = useState('');
    const [intervalMinutes, setIntervalMinutes] = useState(10);
    const [intervalDrafts, setIntervalDrafts] = useState({});
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [checking, setChecking] = useState([]);
    const [error, setError] = useState('');
    const [refreshVersion, setRefreshVersion] = useState(0);

    useEffect(() => {
        let mounted = true;
        const loadTargets = async (showLoading = false) => {
            if (showLoading) setLoading(true);
            try {
                const result = await apiRequest('/uptime/targets');
                if (mounted) {
                    setTargets(result.targets);
                    setError('');
                }
            } catch (requestError) {
                if (mounted) setError(requestError.message);
            } finally {
                if (mounted && showLoading) setLoading(false);
            }
        };
        loadTargets(true);
        const timer = setInterval(() => loadTargets(), 30_000);
        return () => {
            mounted = false;
            clearInterval(timer);
        };
    }, [refreshVersion]);

    async function checkTarget(id) {
        setChecking((current) => [...current, id]);
        try {
            const result = await apiRequest(`/uptime/targets/${id}/check`, { method: 'POST' });
            setTargets((current) => current.map((target) => target.id === id ? result.target : target));
            setError('');
            return result.target;
        } catch (requestError) {
            setError(requestError.message);
            return null;
        } finally {
            setChecking((current) => current.filter((targetId) => targetId !== id));
        }
    }

    async function addTarget(event) {
        event.preventDefault();
        setSaving(true);
        setError('');
        try {
            const result = await apiRequest('/uptime/targets', {
                method: 'POST',
                body: JSON.stringify({ url, intervalMinutes: Number(intervalMinutes) }),
            });
            setTargets((current) => [result.target, ...current]);
            setUrl('');
            setNotice('Website added. Checking its status now.');
            await checkTarget(result.target.id);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSaving(false);
        }
    }

    async function saveInterval(target) {
        const value = Number(intervalDrafts[target.id] ?? target.intervalMinutes);
        if (!Number.isInteger(value) || value < 5 || value > 1440) {
            setError('Check interval must be between 5 minutes and 24 hours.');
            return;
        }
        try {
            const result = await apiRequest(`/uptime/targets/${target.id}`, {
                method: 'PATCH',
                body: JSON.stringify({ intervalMinutes: value }),
            });
            setTargets((current) => current.map((item) => item.id === target.id ? result.target : item));
            setIntervalDrafts((current) => {
                const next = { ...current };
                delete next[target.id];
                return next;
            });
            setError('');
            setNotice('Website check interval updated.');
        } catch (requestError) {
            setError(requestError.message);
        }
    }

    async function removeTarget(target) {
        if (!window.confirm(`Stop monitoring ${target.url}?`)) return;
        try {
            await apiRequest(`/uptime/targets/${target.id}`, { method: 'DELETE' });
            setTargets((current) => current.filter((item) => item.id !== target.id));
            setNotice('Website removed from the uptime monitor.');
            setError('');
        } catch (requestError) {
            setError(requestError.message);
        }
    }

    return (
        <>
            <PageHeading
                eyebrow="OPERATIONS / UPTIME"
                title="Monitor your websites."
                description="Add a public website, choose how often to check it, and see its latest status here."
                actions={<span className="permission-badge editable">5 MIN – 24 HOURS</span>}
            />
            <section className="card">
                <div className="card-heading">
                    <div><span className="card-eyebrow">WEBSITE UPTIME</span><h2>Monitored websites</h2></div>
                    <button className="resource-edit-button" type="button" onClick={() => setRefreshVersion((current) => current + 1)}>Refresh</button>
                </div>
                <p className="bilingual-help">Add any public HTTP or HTTPS website. Checks run on the selected interval; only the URL, interval, and latest status are saved—there is no status history.</p>
                {canManage && (
                    <form className="uptime-add-form" onSubmit={addTarget}>
                        <label>Website URL<input type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://example.com" maxLength={2048} required disabled={saving} /><small>Public website URLs only. Credentials and query strings are not accepted.</small></label>
                        <label>Check every (minutes)<input type="number" value={intervalMinutes} onChange={(event) => setIntervalMinutes(event.target.value)} min="5" max="1440" step="1" required disabled={saving} /><small>Choose 5 to 1440 minutes.</small></label>
                        <button className="button-primary" type="submit" disabled={saving}>{saving ? 'Adding…' : 'Add website'}</button>
                    </form>
                )}
                {!canManage && <p className="privacy-note">You can view and check websites. Integration management permission is required to add or change targets.</p>}
                {error && <div className="form-message error" role="alert">{error}</div>}
                <div className="uptime-target-list" aria-live="polite">
                    {loading ? <div className="chart-placeholder">Loading monitored websites…</div> : targets.length === 0 ? (
                        <div className="empty-inline">No websites added yet.</div>
                    ) : targets.map((target) => {
                        const status = target.lastStatus || 'pending';
                        const isChecking = checking.includes(target.id);
                        return (
                            <div className="uptime-target-row" key={target.id}>
                                <div className="uptime-target-info">
                                    <strong>{target.url}</strong>
                                    <small>Every {target.intervalMinutes} min</small>
                                </div>
                                <span className={`uptime-status ${status}`}><i aria-hidden="true" />{isChecking || status === 'pending' ? 'CHECKING' : status === 'online' ? 'LIVE' : 'DOWN'}</span>
                                <div className="uptime-row-actions">
                                    {canManage && (
                                        <>
                                            <div className="uptime-interval-edit">
                                                <input
                                                    type="number"
                                                    min="5"
                                                    max="1440"
                                                    step="1"
                                                    aria-label={`Check interval in minutes for ${target.url}`}
                                                    value={intervalDrafts[target.id] ?? target.intervalMinutes}
                                                    onChange={(event) => setIntervalDrafts((current) => ({ ...current, [target.id]: event.target.value }))}
                                                />
                                            </div>
                                            <button className="resource-edit-button" type="button" onClick={() => saveInterval(target)}>Save time</button>
                                            <button className="resource-edit-button page-archive-button" type="button" onClick={() => removeTarget(target)}>Remove</button>
                                        </>
                                    )}
                                    <button className="resource-edit-button" type="button" onClick={() => checkTarget(target.id)} disabled={isChecking}>{isChecking ? 'Checking…' : 'Check now'}</button>
                                </div>
                            </div>
                        );
                    })}
                </div>
                <p className="privacy-note"><span>◈</span> The latest check is shown only; older results are not kept.</p>
                <a className="text-action" href={workflowUrl} target="_blank" rel="noopener noreferrer">Open scheduled keep-alive workflow <span aria-hidden="true">↗</span></a>
            </section>
            <section className="card">
                <span className="card-eyebrow">RENDER FREE PLAN</span>
                <p className="bilingual-help">The scheduled keep-alive ping keeps the Hanvika service awake so its interval checks can run. Render may still restart services, and external scheduled checks cannot guarantee uninterrupted uptime.</p>
            </section>
        </>
    );
}

function Overview({ user, setError }) {
    const [dashboard, setDashboard] = useState(null);
    const [range, setRange] = useState(30);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        let current = true;
        setLoading(true);
        apiRequest(`/dashboard?days=${range}`)
            .then((data) => { if (current) { setDashboard(data); setError(''); } })
            .catch((requestError) => { if (current) setError(requestError.message); })
            .finally(() => { if (current) setLoading(false); });
        return () => { current = false; };
    }, [range, setError]);

    const maxViews = Math.max(1, ...(dashboard?.timeseries || []).map((item) => item.views));
    const total = (dashboard?.timeseries || []).reduce((sum, item) => sum + item.views, 0);

    return (
        <>
            <PageHeading eyebrow="OPERATIONS / OVERVIEW" title="Good to see you." description="A clear view of your website activity and workspace health." actions={
                <select className="range-select" value={range} onChange={(event) => setRange(Number(event.target.value))} aria-label="Analytics date range">
                    <option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option>
                </select>
            } />
            <div className="welcome-strip"><div className="welcome-icon">✳</div><div><strong>Your workspace is ready</strong><p>{user.roleDescription}</p></div><span className="role-pill">{user.roleLabel || formatRoleName(user.role)}</span></div>
            <div className="metric-grid">
                <MetricCard label="PAGE VIEWS · 30 DAYS" value={dashboard ? numberFormat.format(dashboard.summary.views_30_days) : '—'} icon="◫" tone="blue" trend="Tracked on your live website" />
                <MetricCard label="PAGE VIEWS · 24 HOURS" value={dashboard ? numberFormat.format(dashboard.summary.views_24_hours) : '—'} icon="↗" tone="green" trend="Recent visitor activity" />
                <MetricCard label="PAGES TRACKED" value={dashboard ? numberFormat.format(dashboard.summary.tracked_pages) : '—'} icon="▤" tone="violet" trend="Privacy-conscious analytics" />
                <MetricCard label="ACTIVITY · SELECTED RANGE" value={loading ? '…' : numberFormat.format(total)} icon="◷" tone="amber" trend={`${range} day reporting window`} />
            </div>
            <div className="dashboard-grid">
                <section className="card analytics-card">
                    <div className="card-heading"><div><span className="card-eyebrow">TRAFFIC OVERVIEW</span><h2>Visitor activity</h2></div><span className="card-period">Last {range} days</span></div>
                    {loading ? <div className="chart-placeholder">Loading analytics…</div> : dashboard?.timeseries?.length ? (
                        <div className="bar-chart" role="img" aria-label={`Daily page views for the last ${range} days`}>
                            {dashboard.timeseries.map((item, index) => (
                                <div className="bar-column" key={item.date} title={`${item.date}: ${item.views} views`}>
                                    <span className="bar-value">{item.views || ''}</span>
                                    <div className="bar-track"><span className="bar-fill" style={{ height: `${Math.max(3, (item.views / maxViews) * 100)}%` }} /></div>
                                    {(range === 7 || index % Math.ceil(range / 7) === 0 || index === dashboard.timeseries.length - 1) && <span className="bar-label">{new Date(`${item.date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>}
                                </div>
                            ))}
                        </div>
                    ) : <div className="chart-placeholder">No page views recorded yet. Activity appears here after visitors open your website.</div>}
                </section>
                <section className="card popular-card">
                    <div className="card-heading"><div><span className="card-eyebrow">CONTENT PERFORMANCE</span><h2>Popular pages</h2></div><span className="mini-arrow">↗</span></div>
                    <div className="popular-list">
                        {(dashboard?.popularPages || []).map((page, index) => (
                            <div className="popular-row" key={page.path}><span className="popular-rank">{String(index + 1).padStart(2, '0')}</span><span className="popular-path">{page.path}</span><strong>{numberFormat.format(page.views)}</strong></div>
                        ))}
                        {!dashboard?.popularPages?.length && <div className="empty-inline">No traffic data yet.</div>}
                    </div>
                    <p className="privacy-note"><span>◈</span> Only page and time are recorded—no personal visitor data.</p>
                </section>
            </div>
            <div className="dashboard-grid lower-grid">
                <section className="card quick-card"><span className="card-eyebrow">QUICK ACTION</span><h2>Keep your site current</h2><p>Update service descriptions and summaries shown on your public website.</p><button className="text-action" onClick={() => window.dispatchEvent(new CustomEvent('hanvika:navigate', { detail: 'content' }))}>Manage website content <span>→</span></button></section>
                <section className="card security-card"><div className="security-shield">◈</div><div><span className="card-eyebrow">ACCESS CONTROL</span><h2>Role-based permissions</h2><p>Your <strong>{user.roleLabel || formatRoleName(user.role)}</strong> role controls the sections and actions available to you.</p></div></section>
            </div>
        </>
    );
}

function MetricCard({ label, value, icon, tone, trend }) {
    return <article className="metric-card"><div className={`metric-icon ${tone}`}>{icon}</div><div className="metric-label">{label}</div><div className="metric-value">{value}</div><div className="metric-trend"><span>•</span> {trend}</div></article>;
}

function ThemeSwitcher({ theme, onChange }) {
    const [open, setOpen] = useState(false);
    const updateTheme = (key, value) => onChange((current) => ({ ...current, [key]: value }));

    return (
        <div className="theme-control">
            <button className="resource-edit-button theme-toggle" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
                ◐ Theme
            </button>
            {open && (
                <section className="theme-popover" aria-label="Admin appearance settings">
                    <div className="card-heading"><div><span className="card-eyebrow">APPEARANCE</span><h2>Admin theme</h2></div><button className="theme-close" type="button" aria-label="Close theme settings" onClick={() => setOpen(false)}>×</button></div>
                    <div className="theme-mode-buttons" role="group" aria-label="Theme mode">
                        {['light', 'dark', 'gradient'].map((mode) => (
                            <button className={theme.mode === mode ? 'active' : ''} type="button" key={mode} aria-pressed={theme.mode === mode} onClick={() => updateTheme('mode', mode)}>
                                {mode === 'gradient' ? 'Custom gradient' : `${mode[0].toUpperCase()}${mode.slice(1)}`}
                            </button>
                        ))}
                    </div>
                    {theme.mode === 'gradient' && (
                        <div className="theme-settings-fields">
                            <label className="theme-color-field">Gradient start<input type="color" value={theme.gradientStart} onChange={(event) => updateTheme('gradientStart', event.target.value)} /><code>{theme.gradientStart}</code></label>
                            <label className="theme-color-field">Gradient end<input type="color" value={theme.gradientEnd} onChange={(event) => updateTheme('gradientEnd', event.target.value)} /><code>{theme.gradientEnd}</code></label>
                            <label className="theme-angle-field">Gradient angle <strong>{theme.angle}°</strong><input type="range" min="0" max="360" value={theme.angle} onChange={(event) => updateTheme('angle', Number(event.target.value))} /></label>
                        </div>
                    )}
                    <label className="theme-color-field">Accent color<input type="color" value={theme.accent} onChange={(event) => updateTheme('accent', event.target.value)} /><code>{theme.accent}</code></label>
                    {theme.mode === 'gradient' && <div className="theme-switch-preview" style={{ background: `linear-gradient(${theme.angle}deg, ${theme.gradientStart}, ${theme.gradientEnd})` }}><strong>Custom gradient preview</strong><span>Accent preview</span></div>}
                    <p className="theme-switch-hint">Saved for this admin account in this browser.</p>
                </section>
            )}
        </div>
    );
}

function formatResourceValue(value) {
    if (value === null || value === undefined) return '—';
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
}

function DatabaseResource({ resourceId, user, setError, setNotice }) {
    const [data, setData] = useState(null);
    const [selectedRow, setSelectedRow] = useState(null);
    const [updates, setUpdates] = useState({});
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const canEdit = hasPermission(user, 'resources.edit');

    useEffect(() => {
        let current = true;
        setLoading(true);
        setData(null);
        setSelectedRow(null);
        const loadResource = async () => {
            try {
                const result = await apiRequest(`/resources/${encodeURIComponent(resourceId)}`);
                if (current) {
                    setData(result);
                    setError('');
                }
            } catch (requestError) {
                if (current) setError(requestError.message);
            } finally {
                if (current) setLoading(false);
            }
        };
        loadResource();
        const interval = window.setInterval(loadResource, 60000);
        return () => {
            current = false;
            window.clearInterval(interval);
        };
    }, [resourceId, setError]);

    function selectRow(row) {
        setSelectedRow(row);
        setUpdates(Object.fromEntries(
            data.resource.columns
                .filter((column) => column.editable)
                .map((column) => [
                    column.name,
                    row[column.name] === null || row[column.name] === undefined
                        ? ''
                        : typeof row[column.name] === 'object'
                            ? JSON.stringify(row[column.name])
                            : String(row[column.name]),
                ]),
        ));
    }

    async function saveRow(event) {
        event.preventDefault();
        setSaving(true);
        setError('');
        try {
            const primaryKey = data.resource.primaryKey;
            const rowId = String(selectedRow[primaryKey]);
            const values = Object.fromEntries(
                Object.entries(updates).map(([key, value]) => {
                    const column = data.resource.columns.find((item) => item.name === key);
                    return [key, value === '' && column.nullable ? null : value];
                }),
            );
            const result = await apiRequest(
                `/resources/${encodeURIComponent(resourceId)}/${encodeURIComponent(rowId)}`,
                { method: 'PUT', body: JSON.stringify({ updates: values }) },
            );
            setData((current) => ({
                ...current,
                rows: current.rows.map((row) => (
                    String(row[primaryKey]) === rowId ? result.row : row
                )),
            }));
            setSelectedRow(null);
            setNotice('Database record updated.');
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSaving(false);
        }
    }

    if (loading) return <div className="loading-card"><span className="loader" /> Loading database records…</div>;
    if (!data) return null;

    const { resource, rows } = data;
    const editable = canEdit && resource.editable;

    return (
        <>
            <PageHeading
                eyebrow="DATABASE / APPROVED RESOURCE"
                title={`${resource.label}.`}
                description={`Showing up to 100 records from the approved ${resource.id} table.`}
                actions={<span className={`permission-badge ${editable ? 'editable' : ''}`}>{editable ? 'EDIT ACCESS' : 'READ ONLY'}</span>}
            />
            <section className="card table-card resource-table-card">
                <div className="card-heading">
                    <div><span className="card-eyebrow">DATABASE RECORDS</span><h2>{resource.label}</h2></div>
                    <span className="card-period">{rows.length} records shown</span>
                </div>
                {resource.columns.length > 0 ? (
                    <div className="table-scroll">
                        <table>
                            <thead><tr>{resource.columns.map((column) => <th key={column.name}>{column.label}</th>)}{editable && <th>Action</th>}</tr></thead>
                            <tbody>
                                {rows.map((row, index) => (
                                    <tr key={resource.primaryKey ? String(row[resource.primaryKey]) : index}>
                                        {resource.columns.map((column) => <td key={column.name}>{formatResourceValue(row[column.name])}</td>)}
                                        {editable && <td><button className="resource-edit-button" type="button" onClick={() => selectRow(row)}>Edit</button></td>}
                                    </tr>
                                ))}
                                {rows.length === 0 && <tr><td colSpan={resource.columns.length + (editable ? 1 : 0)} className="empty-inline">No records found.</td></tr>}
                            </tbody>
                        </table>
                    </div>
                ) : <p className="empty-inline">No approved columns are available.</p>}
            </section>
            {selectedRow && editable && (
                <form className="card resource-edit-card" onSubmit={saveRow}>
                    <div className="card-heading"><div><span className="card-eyebrow">EDIT RECORD</span><h2>Update {resource.label.toLowerCase()}</h2></div></div>
                    <div className="editor-fields">
                        {resource.columns.filter((column) => column.editable).map((column) => (
                            <label key={column.name}>
                                {column.label}
                                <textarea
                                    value={updates[column.name] ?? ''}
                                    maxLength={20000}
                                    rows={2}
                                    onChange={(event) => setUpdates((current) => ({ ...current, [column.name]: event.target.value }))}
                                />
                                <small>{column.type}{column.nullable ? ' · optional' : ''}</small>
                            </label>
                        ))}
                    </div>
                    <div className="save-bar">
                        <button className="resource-edit-button" type="button" onClick={() => setSelectedRow(null)}>Cancel</button>
                        <button className="button-primary save-button" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save record'} <span>→</span></button>
                    </div>
                </form>
            )}
        </>
    );
}

function ContentManager({ user, setError, setNotice }) {
    const [content, setContent] = useState(null);
    const [saving, setSaving] = useState(false);
    const [loading, setLoading] = useState(true);
    const [activeContentTab, setActiveContentTab] = useState('site');
    const canEdit = hasPermission(user, 'content.edit');
    const themeRecommendation = useMemo(
        () => recommendWebsiteTheme(content),
        [content?.site, content?.services],
    );
    const tabs = [
        { id: 'site', label: 'Site details' },
        { id: 'overview', label: 'Quick links' },
        { id: 'services', label: 'Services & images' },
        { id: 'freelancing', label: 'Freelancing' },
        { id: 'tools', label: 'Useful tools' },
        { id: 'layout', label: 'Visual layout' },
        { id: 'visibility', label: 'Section visibility' },
        { id: 'estimator', label: 'Cost estimator' },
        { id: 'theme', label: 'Theme & fonts' },
    ];

    useEffect(() => {
        apiRequest('/content')
            .then((result) => { setContent(result.content); setError(''); })
            .catch((requestError) => setError(requestError.message))
            .finally(() => setLoading(false));
    }, [setError]);

    useEffect(() => {
        if (!content?.theme?.autoMatch) return;
        setContent((current) => {
            if (!current) return current;
            const recommendedTheme = recommendWebsiteTheme(current).theme;
            const currentTheme = current.theme || {};
            const hasChanges = Object.entries(recommendedTheme).some(([key, value]) => currentTheme[key] !== value);
            return hasChanges
                ? { ...current, theme: { ...currentTheme, ...recommendedTheme, autoMatch: true } }
                : current;
        });
    }, [content?.site, content?.services, content?.theme?.autoMatch]);

    function updateSite(key, value) {
        setContent((current) => ({ ...current, site: { ...current.site, [key]: value } }));
    }

    function updateOverview(index, key, value) {
        setContent((current) => ({
            ...current,
            overview: current.overview.map((item, itemIndex) => (
                itemIndex === index ? { ...item, [key]: value } : item
            )),
        }));
    }

    function updateService(id, key, value) {
        setContent((current) => ({
            ...current,
            services: current.services.map((service) => service.id === id ? { ...service, [key]: value } : service),
        }));
    }

    function updateFeature(id, featureIndex, key, value) {
        setContent((current) => ({
            ...current,
            services: current.services.map((service) => service.id === id ? {
                ...service,
                features: service.features.map((feature, index) => (
                    index === featureIndex ? { ...feature, [key]: value } : feature
                )),
            } : service),
        }));
    }

    function updateImage(id, imageIndex, key, value) {
        setContent((current) => ({
            ...current,
            services: current.services.map((service) => service.id === id ? {
                ...service,
                images: service.images.map((image, index) => (
                    index === imageIndex ? { ...image, [key]: value } : image
                )),
            } : service),
        }));
    }

    function updateEstimator(group, key, value) {
        setContent((current) => ({
            ...current,
            estimator: {
                ...current.estimator,
                [group]: {
                    ...current.estimator[group],
                    [key]: value,
                },
            },
        }));
    }

    function updateTheme(key, value) {
        setContent((current) => ({ ...current, theme: { ...current.theme, [key]: value } }));
    }

    function applyRecommendedTheme() {
        setContent((current) => ({
            ...current,
            theme: { ...current.theme, ...recommendWebsiteTheme(current).theme },
        }));
        setNotice(`${themeRecommendation.name} theme preview applied. Save & publish to make it live.`);
    }

    function setAutomaticThemeMatching(enabled) {
        setContent((current) => ({
            ...current,
            theme: {
                ...current.theme,
                ...(enabled ? recommendWebsiteTheme(current).theme : {}),
                autoMatch: enabled,
            },
        }));
        setNotice(enabled
            ? 'Automatic theme matching is on. Save & publish to make it live.'
            : 'Automatic theme matching is off. You can customize the theme manually.');
    }

    function updateHomeSectionVisibility(section, visible) {
        setContent((current) => ({
            ...current,
            homeSectionVisibility: { ...current.homeSectionVisibility, [section]: visible },
        }));
    }

    function updateFreelancing(key, value) {
        setContent((current) => ({
            ...current,
            freelancing: { ...current.freelancing, [key]: value },
        }));
    }

    function updateFreelancingCard(index, key, value) {
        setContent((current) => ({
            ...current,
            freelancing: {
                ...current.freelancing,
                cards: current.freelancing.cards.map((card, cardIndex) => (
                    cardIndex === index ? { ...card, [key]: value } : card
                )),
            },
        }));
    }

    function updateToolsPageField(key, value) {
        setContent((current) => ({
            ...current,
            toolsPage: { ...current.toolsPage, [key]: value },
        }));
    }

    function updateToolsPageItem(listName, index, key, value) {
        setContent((current) => ({
            ...current,
            toolsPage: {
                ...current.toolsPage,
                [listName]: current.toolsPage[listName].map((item, itemIndex) => (
                    itemIndex === index ? { ...item, [key]: value } : item
                )),
            },
        }));
    }

    function moveToolsPageItem(listName, index, direction) {
        setContent((current) => {
            const items = [...current.toolsPage[listName]];
            const nextIndex = index + direction;
            if (nextIndex < 0 || nextIndex >= items.length) return current;
            [items[index], items[nextIndex]] = [items[nextIndex], items[index]];
            return { ...current, toolsPage: { ...current.toolsPage, [listName]: items } };
        });
    }

    function removeToolsPageItem(listName, index) {
        setContent((current) => ({
            ...current,
            toolsPage: {
                ...current.toolsPage,
                [listName]: current.toolsPage[listName].filter((_, itemIndex) => itemIndex !== index),
            },
        }));
    }

    function addCustomToolCard() {
        setContent((current) => ({
            ...current,
            toolsPage: {
                ...current.toolsPage,
                customCards: [...current.toolsPage.customCards, {
                    id: `custom-${crypto.randomUUID()}`,
                    title: 'New external tool',
                    category: 'utility',
                    description: 'Add a short description.',
                    details: '',
                    url: 'https://example.com/',
                    visible: false,
                }],
            },
        }));
    }

    function addToolsDownloadCard() {
        setContent((current) => ({
            ...current,
            toolsPage: {
                ...current.toolsPage,
                downloads: [...current.toolsPage.downloads, {
                    id: `dl-${crypto.randomUUID().replace(/-/g, '')}`,
                    title: 'New open-source project',
                    license: 'Check project license',
                    description: 'Add a short description.',
                    details: 'Add installation and deployment notes.',
                    sourceUrl: '',
                    releaseUrl: '',
                    visible: false,
                }],
            },
        }));
    }

    function moveHomeSection(sectionId, direction) {
        setContent((current) => {
            const order = [...current.homeSectionOrder];
            const index = order.indexOf(sectionId);
            const nextIndex = index + direction;
            if (index < 0 || nextIndex < 0 || nextIndex >= order.length) return current;
            [order[index], order[nextIndex]] = [order[nextIndex], order[index]];
            return { ...current, homeSectionOrder: order };
        });
    }

    function dropHomeSection(event, targetSection) {
        event.preventDefault();
        const draggedSection = event.dataTransfer.getData('text/plain');
        setContent((current) => {
            const order = [...current.homeSectionOrder];
            const from = order.indexOf(draggedSection);
            const to = order.indexOf(targetSection);
            if (from < 0 || to < 0 || from === to) return current;
            order.splice(to, 0, order.splice(from, 1)[0]);
            return { ...current, homeSectionOrder: order };
        });
    }

    function addFreelancingCard() {
        setContent((current) => ({
            ...current,
            freelancing: {
                ...current.freelancing,
                cards: [...current.freelancing.cards, { icon: 'NEW', title: '', description: '' }],
            },
        }));
    }

    function removeFreelancingCard(index) {
        setContent((current) => ({
            ...current,
            freelancing: {
                ...current.freelancing,
                cards: current.freelancing.cards.filter((_, cardIndex) => cardIndex !== index),
            },
        }));
    }

    async function saveContent(event) {
        event.preventDefault();
        setSaving(true);
        setError('');
        setNotice('');
        try {
            const result = await apiRequest('/content', { method: 'PUT', body: JSON.stringify(content) });
            setContent(result.content);
            setNotice('Website content saved and published.');
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSaving(false);
        }
    }

    if (loading) return <div className="loading-card"><span className="loader" /> Loading website content…</div>;
    if (!content) return null;
    const imageLibrary = Array.from(new Set(content.services.flatMap((service) => service.images.map((image) => image.image))));

    return (
        <>
            <PageHeading eyebrow="WEBSITE / CONTENT MANAGEMENT" title="Manage your website." description="Maintain business details, homepage sections, service content, approved illustrations, and public settings." actions={<span className={`permission-badge ${canEdit ? 'editable' : ''}`}>{canEdit ? 'EDIT ACCESS' : 'READ ONLY'}</span>} />
            <form onSubmit={saveContent} className="content-form">
                <section className="card editor-intro"><div className="editor-icon">▤</div><div><span className="card-eyebrow">PUBLIC WEBSITE</span><h2>{content.site.name}</h2><p>Save approved changes to publish them on the live website.</p></div><span className="published-state"><i /> Live content</span></section>
                <nav className="content-tabs" aria-label="Website content categories">
                    {tabs.map((tab) => <button className={`content-tab ${activeContentTab === tab.id ? 'active' : ''}`} type="button" key={tab.id} onClick={() => setActiveContentTab(tab.id)}>{tab.label}</button>)}
                </nav>
                {activeContentTab === 'site' && (
                    <section className="card editor-section">
                        <div className="card-heading"><div><span className="card-eyebrow">BUSINESS PROFILE / SEO</span><h2>Public business details</h2></div><span className="card-period">Contact & search preview</span></div>
                        <div className="editor-fields">
                            <label>Business name<input value={content.site.name} maxLength={100} disabled={!canEdit} onChange={(event) => updateSite('name', event.target.value)} required /></label>
                            <label>Phone number<input value={content.site.phone} maxLength={30} disabled={!canEdit} onChange={(event) => updateSite('phone', event.target.value)} required /><small>Use 10–15 digits; an optional leading + is allowed.</small></label>
                            <label>WhatsApp number<input inputMode="numeric" value={content.site.whatsappNumber} maxLength={15} disabled={!canEdit} onChange={(event) => updateSite('whatsappNumber', event.target.value)} required /><small>Country code and digits only, without + or spaces.</small></label>
                            <label>Location<input value={content.site.location} maxLength={200} disabled={!canEdit} onChange={(event) => updateSite('location', event.target.value)} required /></label>
                            <label>Service area<input value={content.site.serviceArea} maxLength={240} disabled={!canEdit} onChange={(event) => updateSite('serviceArea', event.target.value)} required /></label>
                            <label className="field-wide">Search description<textarea value={content.site.description} maxLength={1000} rows={3} disabled={!canEdit} onChange={(event) => updateSite('description', event.target.value)} required /><small>{content.site.description.length}/1000 characters</small></label>
                        </div>
                    </section>
                )}
                {activeContentTab === 'overview' && (
                    <section className="editor-fields overview-editor">
                        {content.overview.map((item, index) => (
                            <article className="card service-editor" key={item.serviceId}>
                                <div className="service-editor-top"><span className="service-editor-index">{String(index + 1).padStart(2, '0')}</span><div><h3>Homepage quick link</h3><span>Links to #{item.serviceId}</span></div></div>
                                <label>Link title<input value={item.title} maxLength={100} disabled={!canEdit} onChange={(event) => updateOverview(index, 'title', event.target.value)} required /></label>
                                <label>Description<textarea value={item.description} maxLength={240} rows={2} disabled={!canEdit} onChange={(event) => updateOverview(index, 'description', event.target.value)} required /></label>
                            </article>
                        ))}
                    </section>
                )}
                {activeContentTab === 'services' && (
                    <>
                        <div className="section-divider"><span>SERVICE CATALOG</span><span>{content.services.length} services · approved image library</span></div>
                        <div className="service-editor-list">
                            {content.services.map((service, index) => (
                                <details className="card service-editor service-accordion" key={service.id} open={index === 0}>
                                    <summary className="service-editor-top"><span className="service-editor-index">{String(index + 1).padStart(2, '0')}</span><div><h3>{service.title}</h3><span>{service.label}</span></div><span className="service-status">EDIT</span></summary>
                                    <div className="service-editor-body">
                                        <label>Navigation label<input value={service.navLabel} maxLength={60} disabled={!canEdit} onChange={(event) => updateService(service.id, 'navLabel', event.target.value)} required /></label>
                                        <label>Section label<input value={service.label} maxLength={60} disabled={!canEdit} onChange={(event) => updateService(service.id, 'label', event.target.value)} required /></label>
                                        <label>Service title<input value={service.title} maxLength={160} disabled={!canEdit} onChange={(event) => updateService(service.id, 'title', event.target.value)} required /></label>
                                        <label>Description<textarea value={service.summary} maxLength={1200} rows={3} disabled={!canEdit} onChange={(event) => updateService(service.id, 'summary', event.target.value)} required /></label>
                                        <div className="section-divider"><span>FEATURE GROUPS</span><span>{service.features.length} groups</span></div>
                                        <div className="feature-editor-list">
                                            {service.features.map((feature, featureIndex) => (
                                                <section className="feature-editor" key={`${service.id}-feature-${featureIndex}`}>
                                                    <label>Feature heading<input value={feature.title} maxLength={160} disabled={!canEdit} onChange={(event) => updateFeature(service.id, featureIndex, 'title', event.target.value)} required /></label>
                                                    {feature.description !== undefined && <label>Details<textarea value={feature.description} maxLength={1200} rows={2} disabled={!canEdit} onChange={(event) => updateFeature(service.id, featureIndex, 'description', event.target.value)} /></label>}
                                                    {feature.items !== undefined && <label>List items <small>One item per line</small><textarea value={feature.items.join('\n')} rows={4} disabled={!canEdit} onChange={(event) => updateFeature(service.id, featureIndex, 'items', event.target.value.split('\n').map((item) => item.trim()).filter(Boolean))} /></label>}
                                                </section>
                                            ))}
                                        </div>
                                        <div className="section-divider"><span>ILLUSTRATIONS</span><span>Existing approved SVGs only</span></div>
                                        <div className="image-editor-grid">
                                            {service.images.map((image, imageIndex) => (
                                                <section className="feature-editor" key={`${service.id}-image-${imageIndex}`}>
                                                    <label>Image asset<select value={image.image} disabled={!canEdit} onChange={(event) => updateImage(service.id, imageIndex, 'image', event.target.value)}>{imageLibrary.map((asset) => <option value={asset} key={asset}>{asset}</option>)}</select></label>
                                                    <label>Accessible image description<input value={image.alt} maxLength={240} disabled={!canEdit} onChange={(event) => updateImage(service.id, imageIndex, 'alt', event.target.value)} required /></label>
                                                </section>
                                            ))}
                                        </div>
                                    </div>
                                </details>
                            ))}
                        </div>
                    </>
                )}
                {activeContentTab === 'estimator' && (
                    <div className="estimator-editor-grid">
                        <section className="card editor-section">
                            <div className="card-heading"><div><span className="card-eyebrow">DEFAULT VALUES</span><h2>Starting estimate</h2></div></div>
                            <div className="editor-fields">
                                <label>Default workstations<input type="number" min="1" max="50" value={content.estimator.defaults.systems} disabled={!canEdit} onChange={(event) => updateEstimator('defaults', 'systems', Number(event.target.value))} required /></label>
                                <label>Default servers<input type="number" min="0" max="10" value={content.estimator.defaults.servers} disabled={!canEdit} onChange={(event) => updateEstimator('defaults', 'servers', Number(event.target.value))} required /></label>
                            </div>
                            <div className="checkbox-editor">
                                {['firewall', 'tally', 'antivirus', 'vpn'].map((key) => <label key={key}><input type="checkbox" checked={content.estimator.defaults[key]} disabled={!canEdit} onChange={(event) => updateEstimator('defaults', key, event.target.checked)} /> Include {key.toUpperCase()} by default</label>)}
                            </div>
                        </section>
                        <section className="card editor-section">
                            <div className="card-heading"><div><span className="card-eyebrow">INR / YEAR</span><h2>Estimator rates</h2></div><span className="card-period">Whole rupees</span></div>
                            <div className="editor-fields">
                                {[
                                    ['perSystem', 'Per workstation'],
                                    ['perServer', 'Per server'],
                                    ['firewall', 'Firewall setup'],
                                    ['tally', 'Tally sharing'],
                                    ['antivirusPerSystem', 'Antivirus per workstation'],
                                    ['vpn', 'VPN setup'],
                                ].map(([key, label]) => <label key={key}>{label}<input type="number" min="0" max="10000000" step="1" value={content.estimator.rates[key]} disabled={!canEdit} onChange={(event) => updateEstimator('rates', key, Number(event.target.value))} required /></label>)}
                            </div>
                        </section>
                    </div>
                )}
                {activeContentTab === 'freelancing' && (
                    <>
                        <section className="card editor-section">
                            <div className="card-heading"><div><span className="card-eyebrow">HOMEPAGE / FREELANCING</span><h2>Section heading and introduction</h2></div><span className="card-period">Public section</span></div>
                            <div className="editor-fields">
                                <label>Eyebrow<input value={content.freelancing.eyebrow} maxLength={80} disabled={!canEdit} onChange={(event) => updateFreelancing('eyebrow', event.target.value)} required /></label>
                                <label>Title<input value={content.freelancing.title} maxLength={80} disabled={!canEdit} onChange={(event) => updateFreelancing('title', event.target.value)} required /></label>
                                <label>Highlighted title<input value={content.freelancing.highlight} maxLength={80} disabled={!canEdit} onChange={(event) => updateFreelancing('highlight', event.target.value)} required /></label>
                                <label>Contact link label<input value={content.freelancing.contactLabel} maxLength={80} disabled={!canEdit} onChange={(event) => updateFreelancing('contactLabel', event.target.value)} required /></label>
                                <label className="field-wide">Introduction<textarea value={content.freelancing.description} maxLength={360} rows={3} disabled={!canEdit} onChange={(event) => updateFreelancing('description', event.target.value)} required /></label>
                            </div>
                        </section>
                        <div className="section-divider"><span>FREELANCING CARDS</span><span>{content.freelancing.cards.length}/8 cards</span></div>
                        <div className="freelancing-admin-grid">
                            {content.freelancing.cards.map((card, index) => (
                                <section className="card service-editor" key={`freelancing-card-${index}`}>
                                    <div className="service-editor-top"><span className="service-editor-index">{String(index + 1).padStart(2, '0')}</span><div><h3>Freelancing card</h3><span>Homepage card content</span></div></div>
                                    <label>Icon label<input value={card.icon} maxLength={6} pattern="[A-Z0-9]+" disabled={!canEdit} onChange={(event) => updateFreelancingCard(index, 'icon', event.target.value.toUpperCase())} required /><small>Up to 6 uppercase letters or numbers.</small></label>
                                    <label>Card title<input value={card.title} maxLength={100} disabled={!canEdit} onChange={(event) => updateFreelancingCard(index, 'title', event.target.value)} required /></label>
                                    <label>Description<textarea value={card.description} maxLength={360} rows={4} disabled={!canEdit} onChange={(event) => updateFreelancingCard(index, 'description', event.target.value)} required /></label>
                                    {canEdit && <button className="resource-edit-button page-archive-button" type="button" disabled={content.freelancing.cards.length <= 1} onClick={() => removeFreelancingCard(index)}>Remove card</button>}
                                </section>
                            ))}
                        </div>
                        {canEdit && <div className="page-block-actions"><button className="resource-edit-button" type="button" disabled={content.freelancing.cards.length >= 8} onClick={addFreelancingCard}>Add freelancing card +</button></div>}
                    </>
                )}
                {activeContentTab === 'tools' && (
                    <>
                        <section className="card editor-section">
                            <div className="card-heading"><div><span className="card-eyebrow">PUBLIC / USEFUL TOOLS</span><h2>Tools page introduction</h2></div><span className="card-period">Tools page heading</span></div>
                            <div className="editor-fields">
                                <label>Page title<input value={content.toolsPage.title} maxLength={100} disabled={!canEdit} onChange={(event) => updateToolsPageField('title', event.target.value)} required /></label>
                                <label className="field-wide">Introduction<textarea value={content.toolsPage.description} maxLength={360} rows={3} disabled={!canEdit} onChange={(event) => updateToolsPageField('description', event.target.value)} required /></label>
                                {[
                                    ['network', 'Network category'],
                                    ['security', 'Security category'],
                                    ['utility', 'Developer & utility category'],
                                ].map(([key, label]) => (
                                    <label key={key}>{label}<input value={content.toolsPage.categoryNames[key]} maxLength={60} disabled={!canEdit} onChange={(event) => updateToolsPageField('categoryNames', { ...content.toolsPage.categoryNames, [key]: event.target.value })} required /></label>
                                ))}
                            </div>
                        </section>
                        <div className="section-divider"><span>BUILT-IN TOOL CARDS</span><span>{content.toolsPage.tools.filter((tool) => tool.visible !== false).length} visible · hide or reorder</span></div>
                        <div className="service-editor-list">
                            {content.toolsPage.tools.map((tool, index) => (
                                <section className="card service-editor tools-admin-card" key={tool.id}>
                                    <div className="service-editor-top">
                                        <span className="service-editor-index">{String(index + 1).padStart(2, '0')}</span>
                                        <div><h3>{tool.title}</h3><span>Built-in functionality</span></div>
                                        <div className="tools-admin-order">
                                            <button className="resource-edit-button" type="button" disabled={!canEdit || index === 0} onClick={() => moveToolsPageItem('tools', index, -1)} aria-label={`Move ${tool.title} up`}>↑</button>
                                            <button className="resource-edit-button" type="button" disabled={!canEdit || index === content.toolsPage.tools.length - 1} onClick={() => moveToolsPageItem('tools', index, 1)} aria-label={`Move ${tool.title} down`}>↓</button>
                                        </div>
                                    </div>
                                    <div className="editor-fields">
                                        <label>Card title<input value={tool.title} maxLength={80} disabled={!canEdit} onChange={(event) => updateToolsPageItem('tools', index, 'title', event.target.value)} required /></label>
                                        <label>Category<select value={tool.category} disabled={!canEdit} onChange={(event) => updateToolsPageItem('tools', index, 'category', event.target.value)}><option value="network">{content.toolsPage.categoryNames.network}</option><option value="security">{content.toolsPage.categoryNames.security}</option><option value="utility">{content.toolsPage.categoryNames.utility}</option></select></label>
                                        <label className="field-wide">Short description<textarea value={tool.description} maxLength={240} rows={2} disabled={!canEdit} onChange={(event) => updateToolsPageItem('tools', index, 'description', event.target.value)} required /></label>
                                        <label className="field-wide">Expandable details<textarea value={tool.details} maxLength={1000} rows={3} disabled={!canEdit} onChange={(event) => updateToolsPageItem('tools', index, 'details', event.target.value)} required /></label>
                                    </div>
                                    <div className="checkbox-editor tools-admin-visibility"><label><input type="checkbox" checked={tool.visible !== false} disabled={!canEdit} onChange={(event) => updateToolsPageItem('tools', index, 'visible', event.target.checked)} />Show this built-in tool on the public page</label></div>
                                </section>
                            ))}
                        </div>
                        <section className="card editor-section tools-admin-section">
                            <div className="card-heading"><div><span className="card-eyebrow">DISPLAY-ONLY EXTERNAL LINKS</span><h2>Custom tool cards</h2></div><span className="card-period">{content.toolsPage.customCards.length}/12 cards</span></div>
                            <p className="theme-help">Custom cards link to an HTTPS website; they do not add tool functionality or run code on this site.</p>
                            <div className="service-editor-list">
                                {content.toolsPage.customCards.map((card, index) => (
                                    <section className="card service-editor tools-admin-card" key={card.id}>
                                        <div className="service-editor-top">
                                            <span className="service-editor-index">{String(index + 1).padStart(2, '0')}</span>
                                            <div><h3>{card.title}</h3><span>External link card</span></div>
                                            <div className="tools-admin-order">
                                                <button className="resource-edit-button" type="button" disabled={!canEdit || index === 0} onClick={() => moveToolsPageItem('customCards', index, -1)} aria-label={`Move ${card.title} up`}>↑</button>
                                                <button className="resource-edit-button" type="button" disabled={!canEdit || index === content.toolsPage.customCards.length - 1} onClick={() => moveToolsPageItem('customCards', index, 1)} aria-label={`Move ${card.title} down`}>↓</button>
                                            </div>
                                        </div>
                                        <div className="editor-fields">
                                            <label>Card title<input value={card.title} maxLength={80} disabled={!canEdit} onChange={(event) => updateToolsPageItem('customCards', index, 'title', event.target.value)} required /></label>
                                            <label>Category<select value={card.category} disabled={!canEdit} onChange={(event) => updateToolsPageItem('customCards', index, 'category', event.target.value)}><option value="network">{content.toolsPage.categoryNames.network}</option><option value="security">{content.toolsPage.categoryNames.security}</option><option value="utility">{content.toolsPage.categoryNames.utility}</option></select></label>
                                            <label className="field-wide">Short description<textarea value={card.description} maxLength={240} rows={2} disabled={!canEdit} onChange={(event) => updateToolsPageItem('customCards', index, 'description', event.target.value)} required /></label>
                                            <label className="field-wide">HTTPS website URL<input type="url" value={card.url} maxLength={500} disabled={!canEdit} onChange={(event) => updateToolsPageItem('customCards', index, 'url', event.target.value)} required /></label>
                                            <label className="field-wide">Expandable details<textarea value={card.details} maxLength={1000} rows={2} disabled={!canEdit} onChange={(event) => updateToolsPageItem('customCards', index, 'details', event.target.value)} /></label>
                                        </div>
                                        <div className="checkbox-editor tools-admin-visibility"><label><input type="checkbox" checked={card.visible} disabled={!canEdit} onChange={(event) => updateToolsPageItem('customCards', index, 'visible', event.target.checked)} />Show this external link card</label></div>
                                        {canEdit && <button className="resource-edit-button page-archive-button" type="button" onClick={() => removeToolsPageItem('customCards', index)}>Remove card</button>}
                                    </section>
                                ))}
                            </div>
                            {canEdit && <div className="page-block-actions"><button className="resource-edit-button" type="button" disabled={content.toolsPage.customCards.length >= 12} onClick={addCustomToolCard}>Add external tool card +</button></div>}
                        </section>
                        <section className="card editor-section tools-admin-section">
                            <div className="card-heading"><div><span className="card-eyebrow">FREE / OPEN-SOURCE PROJECTS</span><h2>Official release and source links</h2></div><span className="card-period">{content.toolsPage.downloads.length}/12 cards</span></div>
                            <div className="editor-fields">
                                <label>Section title<input value={content.toolsPage.downloadsTitle} maxLength={100} disabled={!canEdit} onChange={(event) => updateToolsPageField('downloadsTitle', event.target.value)} required /></label>
                                <label className="field-wide">Section introduction<textarea value={content.toolsPage.downloadsDescription} maxLength={360} rows={3} disabled={!canEdit} onChange={(event) => updateToolsPageField('downloadsDescription', event.target.value)} required /></label>
                            </div>
                            <p className="theme-help">Use official project HTTPS pages. A source or release URL is required for every visible card. Not every project provides a Windows .exe.</p>
                            <div className="service-editor-list">
                                {content.toolsPage.downloads.map((project, index) => (
                                    <section className="card service-editor tools-admin-card" key={project.id}>
                                        <div className="service-editor-top">
                                            <span className="service-editor-index">{String(index + 1).padStart(2, '0')}</span>
                                            <div><h3>{project.title}</h3><span>{project.license}</span></div>
                                            <div className="tools-admin-order">
                                                <button className="resource-edit-button" type="button" disabled={!canEdit || index === 0} onClick={() => moveToolsPageItem('downloads', index, -1)} aria-label={`Move ${project.title} up`}>↑</button>
                                                <button className="resource-edit-button" type="button" disabled={!canEdit || index === content.toolsPage.downloads.length - 1} onClick={() => moveToolsPageItem('downloads', index, 1)} aria-label={`Move ${project.title} down`}>↓</button>
                                            </div>
                                        </div>
                                        <div className="editor-fields">
                                            <label>Project name<input value={project.title} maxLength={80} disabled={!canEdit} onChange={(event) => updateToolsPageItem('downloads', index, 'title', event.target.value)} required /></label>
                                            <label>License<input value={project.license} maxLength={60} disabled={!canEdit} onChange={(event) => updateToolsPageItem('downloads', index, 'license', event.target.value)} required /></label>
                                            <label className="field-wide">Short description<textarea value={project.description} maxLength={240} rows={2} disabled={!canEdit} onChange={(event) => updateToolsPageItem('downloads', index, 'description', event.target.value)} required /></label>
                                            <label className="field-wide">Installation notes<textarea value={project.details} maxLength={1000} rows={3} disabled={!canEdit} onChange={(event) => updateToolsPageItem('downloads', index, 'details', event.target.value)} required /></label>
                                            <label>Official release URL<input type="url" value={project.releaseUrl} maxLength={500} disabled={!canEdit} onChange={(event) => updateToolsPageItem('downloads', index, 'releaseUrl', event.target.value)} /></label>
                                            <label>Source &amp; license URL<input type="url" value={project.sourceUrl} maxLength={500} disabled={!canEdit} onChange={(event) => updateToolsPageItem('downloads', index, 'sourceUrl', event.target.value)} /></label>
                                        </div>
                                        <div className="checkbox-editor tools-admin-visibility"><label><input type="checkbox" checked={project.visible !== false} disabled={!canEdit} onChange={(event) => updateToolsPageItem('downloads', index, 'visible', event.target.checked)} />Show this project card</label></div>
                                        {canEdit && <button className="resource-edit-button page-archive-button" type="button" onClick={() => removeToolsPageItem('downloads', index)}>Remove project card</button>}
                                    </section>
                                ))}
                            </div>
                            {canEdit && <div className="page-block-actions"><button className="resource-edit-button" type="button" disabled={content.toolsPage.downloads.length >= 12} onClick={addToolsDownloadCard}>Add open-source project +</button></div>}
                        </section>
                    </>
                )}
                {activeContentTab === 'layout' && (
                    <section className="card editor-section">
                        <div className="card-heading"><div><span className="card-eyebrow">PUBLIC WEBSITE / NAVIGATION</span><h2>Arrange main menu tabs</h2></div><span className="card-period">Drag to reorder</span></div>
                        <p className="theme-help">Drag menu tabs into your preferred order. Use the arrow buttons for keyboard-friendly reordering.</p>
                        <div className="home-layout-list">
                            {content.homeSectionOrder.map((section, index) => (
                                <div
                                    className="home-layout-row"
                                    key={section}
                                    draggable={canEdit}
                                    onDragStart={(event) => {
                                        event.dataTransfer.setData('text/plain', section);
                                        event.dataTransfer.effectAllowed = 'move';
                                    }}
                                    onDragOver={(event) => event.preventDefault()}
                                    onDrop={(event) => dropHomeSection(event, section)}
                                >
                                    <span className="home-layout-grip" aria-hidden="true">⠿</span>
                                    <div><strong>{{
                                        home: 'Home',
                                        services: 'Services',
                                        freelancing: 'Freelancing',
                                        estimator: 'Cost estimator',
                                        contact: 'Contact',
                                    }[section]}</strong><small>Main menu tab</small></div>
                                    <button className="resource-edit-button" type="button" disabled={!canEdit || index === 0} onClick={() => moveHomeSection(section, -1)} aria-label={`Move ${section} up`}>↑</button>
                                    <button className="resource-edit-button" type="button" disabled={!canEdit || index === content.homeSectionOrder.length - 1} onClick={() => moveHomeSection(section, 1)} aria-label={`Move ${section} down`}>↓</button>
                                </div>
                            ))}
                        </div>
                    </section>
                )}
                {activeContentTab === 'visibility' && (
                    <section className="card editor-section">
                        <div className="card-heading"><div><span className="card-eyebrow">PUBLIC WEBSITE / PAGE CONTROLS</span><h2>Choose which pages visitors can see</h2></div><span className="card-period">Page-level visibility</span></div>
                        <p className="theme-help">Hidden pages are removed from the main menu and their public routes return a not-found page. Your saved content is preserved and can be shown again at any time.</p>
                        <div className="checkbox-editor">
                            {content.homeSectionOrder.map((section) => (
                                <label key={section}>
                                    <input
                                        type="checkbox"
                                        checked={content.homeSectionVisibility[section]}
                                        disabled={!canEdit}
                                        onChange={(event) => updateHomeSectionVisibility(section, event.target.checked)}
                                    />
                                    Show {{
                                        home: 'home page',
                                        services: 'services',
                                        freelancing: 'freelancing',
                                        estimator: 'cost estimator',
                                        contact: 'contact section',
                                    }[section]} in the main menu
                                </label>
                            ))}
                        </div>
                    </section>
                )}
                {activeContentTab === 'theme' && (
                    <section className="card editor-section">
                        <div className="card-heading"><div><span className="card-eyebrow">PUBLIC WEBSITE / APPEARANCE</span><h2>Site colors &amp; typography</h2></div><span className="card-period">Content-aware theme</span></div>
                        <p className="theme-help">Get a coordinated color palette and font pairing based on your site details and services, then fine-tune it before publishing.</p>
                        <div className="theme-recommendation">
                            <div>
                                <span className="card-eyebrow">AUTOMATIC RECOMMENDATION</span>
                                <strong>{themeRecommendation.name}</strong>
                                <p>{themeRecommendation.reason}</p>
                            </div>
                            {!content.theme?.autoMatch && <button className="resource-edit-button" type="button" disabled={!canEdit} onClick={applyRecommendedTheme}>Apply recommendation</button>}
                        </div>
                        <label className="theme-auto-toggle">
                            <input
                                type="checkbox"
                                checked={Boolean(content.theme?.autoMatch)}
                                disabled={!canEdit}
                                onChange={(event) => setAutomaticThemeMatching(event.target.checked)}
                            />
                            <span><strong>Keep theme matched to my content</strong><small>Optional. When enabled, changing your site details or services updates the theme preview automatically.</small></span>
                        </label>
                        <div className="theme-editor-grid">
                            {[
                                ['background', 'Background'],
                                ['surface', 'Card surface'],
                                ['text', 'Text'],
                                ['accent', 'Accent'],
                            ].map(([key, label]) => (
                                <label className="theme-color-field" key={key}>
                                    <span>{label}</span>
                                    <input
                                        type="color"
                                        value={content.theme?.[key] || '#090718'}
                                        disabled={!canEdit || Boolean(content.theme?.autoMatch)}
                                        onChange={(event) => updateTheme(key, event.target.value)}
                                    />
                                    <code>{content.theme?.[key] || '#090718'}</code>
                                </label>
                            ))}
                            <label className="theme-font-field">
                                <span>Typography style</span>
                                <select
                                    value={content.theme?.fontPreset || 'modern'}
                                    disabled={!canEdit || Boolean(content.theme?.autoMatch)}
                                    onChange={(event) => updateTheme('fontPreset', event.target.value)}
                                >
                                    <option value="modern">Modern sans-serif</option>
                                    <option value="editorial">Editorial serif headings</option>
                                    <option value="technical">Technical monospace headings</option>
                                </select>
                                <small>Uses system fonts; no external font service is required.</small>
                            </label>
                        </div>
                        <div
                            className="theme-preview"
                            style={{
                                backgroundColor: content.theme?.background || '#090718',
                                color: content.theme?.text || '#f3f2ff',
                                borderColor: content.theme?.accent || '#4de3e5',
                                fontFamily: websiteFontPresets[content.theme?.fontPreset || 'modern'].body,
                            }}
                        >
                            <span style={{ color: content.theme?.accent || '#4de3e5' }}>THEME PREVIEW</span>
                            <strong style={{ fontFamily: websiteFontPresets[content.theme?.fontPreset || 'modern'].display }}>{content.site.name}</strong>
                            <p>These colors and fonts will style your public website.</p>
                        </div>
                    </section>
                )}
                <div className="save-bar"><span><span className="save-dot" /> Changes are saved to the live website.</span>{canEdit && <button className="button-primary save-button" type="submit" disabled={saving}>{saving ? 'Publishing…' : 'Save & publish'} <span>→</span></button>}</div>
            </form>
        </>
    );
}

function PageManager({ user, setError, setNotice }) {
    const [pages, setPages] = useState([]);
    const [customDomain, setCustomDomain] = useState(null);
    const [publicOrigin, setPublicOrigin] = useState('');
    const [publishedLink, setPublishedLink] = useState(null);
    const [page, setPage] = useState(null);
    const [filePortalPage, setFilePortalPage] = useState(null);
    const pageDialogRef = useRef(null);
    const [importOpen, setImportOpen] = useState(false);
    const [sourceUrl, setSourceUrl] = useState('');
    const [importTitle, setImportTitle] = useState('');
    const [importSlug, setImportSlug] = useState('');
    const [importSubdomain, setImportSubdomain] = useState('');
    const [importNavLabel, setImportNavLabel] = useState('');
    const [importPageType, setImportPageType] = useState('');
    const [importLayout, setImportLayout] = useState(() => defaultPageLayout());
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [importing, setImporting] = useState(false);
    const [publishingPageId, setPublishingPageId] = useState(null);
    const [draggedBlockIndex, setDraggedBlockIndex] = useState(null);
    const [slugIsAutomatic, setSlugIsAutomatic] = useState(true);
    const [subdomainIsAutomatic, setSubdomainIsAutomatic] = useState(false);
    const [selectedTemplate, setSelectedTemplate] = useState(null);
    const [importSlugIsAutomatic, setImportSlugIsAutomatic] = useState(true);
    const [previewing, setPreviewing] = useState(false);
    const [savedPageStatus, setSavedPageStatus] = useState('draft');
    const canEdit = hasPermission(user, 'pages.edit');
    const canPublish = hasPermission(user, 'pages.publish');
    const canArchive = hasPermission(user, 'pages.publish');
    const canManageFiles = hasPermission(user, 'pages.files.manage');

    async function loadPages() {
        const result = await apiRequest('/pages');
        setPages(result.pages);
        setCustomDomain(result.customDomain);
    }

    function publicPageUrl(target, domain = customDomain) {
        if (target.subdomain && domain) {
            return `https://${target.subdomain}.${domain}/`;
        }
        const path = `/pages/${encodeURIComponent(target.slug)}`;
        return publicOrigin ? `${publicOrigin}${path}` : path;
    }

    useEffect(() => {
        const localAdmin = ['localhost', '127.0.0.1'].includes(window.location.hostname)
            && window.location.port === '3001';
        setPublicOrigin(localAdmin
            ? `${window.location.protocol}//${window.location.hostname}:3000`
            : window.location.origin);
        loadPages()
            .then(() => setError(''))
            .catch((requestError) => setError(requestError.message))
            .finally(() => setLoading(false));
    }, [setError]);

    useEffect(() => {
        const dialog = pageDialogRef.current;
        if (!dialog) return;
        if (page && !dialog.open) dialog.showModal();
        if (!page && dialog.open) dialog.close();
    }, [page]);

    function startNewPage() {
        if (page && !page.id && !window.confirm('Discard this unsaved draft and start another page?')) return;
        if (importOpen && (sourceUrl || importTitle || importSlug || importSubdomain)
            && !window.confirm('Discard the website import details and create a manual page?')) return;
        setImportOpen(false);
        setPage({
            title: '',
            slug: '',
            subdomain: '',
            pageType: '',
            layout: defaultPageLayout(),
            navLabel: '',
            status: 'draft',
            blocks: pageStarters.blank(),
        });
        setSlugIsAutomatic(true);
        setSubdomainIsAutomatic(false);
        setSelectedTemplate(null);
        setPreviewing(false);
        setSavedPageStatus('draft');
        setError('');
        setNotice('');
    }

    function applyPageTemplate(template) {
        const starter = pageStarters[template];
        if (!starter || !page) return;
        const subdomain = suggestPageSubdomain(template, page.title, pages, page.id);
        setSelectedTemplate(template);
        setSubdomainIsAutomatic(true);
        setPage((current) => current
            ? {
                ...current,
                subdomain,
                blocks: current.pageType === 'standalone'
                    ? starter(current.title.trim() || 'your page').filter((block) => block.type !== 'link')
                    : starter(current.title.trim() || 'your page'),
            }
            : current);
        setPreviewing(false);
        setNotice('');
    }

    function startReferenceImport() {
        if (importing) return;
        if (page && !page.id && !window.confirm('Discard this unsaved draft and switch to website import?')) return;
        if (importOpen && (sourceUrl || importTitle || importSlug || importSubdomain)
            && !window.confirm('Discard the current website import details and start again?')) return;
        setPage(null);
        setSubdomainIsAutomatic(false);
        setSelectedTemplate(null);
        setImportOpen(true);
        setSourceUrl('');
        setImportTitle('');
        setImportSlug('');
        setImportSubdomain('');
        setImportNavLabel('');
        setImportPageType('');
        setImportLayout(defaultPageLayout());
        setImportSlugIsAutomatic(true);
        setError('');
        setNotice('');
    }

    function updateImportTitle(value) {
        setImportTitle(value);
        if (importSlugIsAutomatic) setImportSlug(slugifyPageTitle(value));
        setImportLayout((current) => ({
            ...current,
            brandName: !current.brandName || current.brandName === importTitle
                ? value
                : current.brandName,
        }));
    }

    async function publishImportedPage(event) {
        event.preventDefault();
        if (!canPublish || !canEdit) {
            setError('Page import and publishing require both Pages edit and publish permissions.');
            return;
        }
        const suggestedSlug = importSlug || slugifyPageTitle(importTitle) || 'generated-page';
        const publishUrl = importSubdomain && customDomain
            ? `https://${importSubdomain}.${customDomain}/`
            : `/pages/${suggestedSlug}`;
        if (!window.confirm(`Read this public website and immediately publish a new page at ${publishUrl}?`)) return;

        setImporting(true);
        setError('');
        setNotice('');
        try {
            const result = await apiRequest('/pages/from-reference', {
                method: 'POST',
                body: JSON.stringify({
                    sourceUrl,
                    title: importTitle,
                    slug: importSlug,
                    subdomain: importSubdomain,
                    navLabel: importNavLabel,
                    pageType: importPageType,
                    layout: importLayout,
                }),
            });
            setPages((current) => [result.page, ...current]);
            setCustomDomain(result.customDomain);
            setPage({
                ...result.page,
                subdomain: result.page.subdomain || '',
                blocks: result.page.blocks.map((block) => ({ ...block, items: block.items ? [...block.items] : undefined })),
            });
            setSlugIsAutomatic(false);
            setSubdomainIsAutomatic(false);
            setSelectedTemplate(null);
            setPreviewing(false);
            setSavedPageStatus('published');
            setImportOpen(false);
            const publicUrl = publicPageUrl(result.page, result.customDomain);
            setPublishedLink({ title: result.page.title, url: publicUrl });
            setNotice(`Page generated and published at ${publicUrl}. You can edit it from the page list.`);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setImporting(false);
        }
    }

    async function edit(pageToEdit, preview = false) {
        setError('');
        setNotice('');
        try {
            const result = await apiRequest(`/pages/${pageToEdit.id}`);
            setImportOpen(false);
            setPage({ ...result.page, subdomain: result.page.subdomain || '', blocks: result.page.blocks.map((block) => ({ ...block, items: block.items ? [...block.items] : undefined })) });
            setSlugIsAutomatic(false);
            setSubdomainIsAutomatic(false);
            setSelectedTemplate(null);
            setPreviewing(preview);
            setSavedPageStatus(result.page.status);
        } catch (requestError) {
            setError(requestError.message);
        }
    }

    function updatePage(key, value) {
        if (key === 'slug') {
            setSlugIsAutomatic(false);
            setPage((current) => ({ ...current, slug: value }));
            return;
        }
        if (key === 'subdomain') {
            setSubdomainIsAutomatic(false);
            setPage((current) => ({ ...current, subdomain: value }));
            return;
        }
        setPage((current) => {
            const layout = current.layout || defaultPageLayout();
            return {
                ...current,
                [key]: value,
                ...(key === 'pageType' && value === 'standalone' && !current.id
                    ? { blocks: current.blocks.filter((block) => block.type !== 'link') }
                    : {}),
                ...(key === 'title' && slugIsAutomatic ? { slug: slugifyPageTitle(value) } : {}),
                ...(key === 'title' && subdomainIsAutomatic && selectedTemplate
                    ? { subdomain: suggestPageSubdomain(selectedTemplate, value, pages, current.id) }
                    : {}),
                ...(key === 'title' && (!layout.brandName || layout.brandName === current.title)
                    ? { layout: { ...layout, brandName: value } }
                    : {}),
            };
        });
    }

    function updateBlock(index, key, value) {
        setPage((current) => ({
            ...current,
            blocks: current.blocks.map((block, blockIndex) => (
                blockIndex === index ? { ...block, [key]: value } : block
            )),
        }));
    }

    function addBlock(type) {
        const additions = {
            heading: { type, level: 2, text: '' },
            paragraph: { type, text: '' },
            list: { type, items: [''] },
            link: { type, text: '', url: '' },
        };
        setPage((current) => ({ ...current, blocks: [...current.blocks, additions[type]] }));
    }

    function moveBlock(index, direction) {
        setPage((current) => {
            const blocks = [...current.blocks];
            const target = index + direction;
            if (target < 0 || target >= blocks.length) return current;
            [blocks[index], blocks[target]] = [blocks[target], blocks[index]];
            return { ...current, blocks };
        });
    }

    function dropBlock(targetIndex) {
        if (draggedBlockIndex === null || draggedBlockIndex === targetIndex) return;
        setPage((current) => {
            const blocks = [...current.blocks];
            const [block] = blocks.splice(draggedBlockIndex, 1);
            blocks.splice(targetIndex, 0, block);
            return { ...current, blocks };
        });
        setDraggedBlockIndex(null);
    }

    async function savePage(event) {
        event.preventDefault();
        if (!page) return;
        if (page.status === 'published'
            && savedPageStatus !== 'published'
            && !window.confirm(`Publish "${page.title}" at ${page.subdomain && customDomain ? `https://${page.subdomain}.${customDomain}/` : `/pages/${page.slug}`}? It will be visible to website visitors.`)) return;
        setSaving(true);
        setError('');
        setNotice('');
        try {
            const result = await apiRequest(page.id ? `/pages/${page.id}` : '/pages', {
                method: page.id ? 'PATCH' : 'POST',
                body: JSON.stringify(page),
            });
            await loadPages();
            setPage(result.page);
            setSavedPageStatus(result.page.status);
            if (result.page.status === 'published') {
                const publicUrl = publicPageUrl(result.page);
                setPublishedLink({ title: result.page.title, url: publicUrl });
                setNotice(`Page published and available at ${publicUrl}.`);
                return;
            }
            setPublishedLink(null);
            setNotice(page.id ? 'Draft changes saved. Preview it here before publishing.' : 'Draft page created. Preview it here before publishing.');
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSaving(false);
        }
    }

    async function publishPage(pageToPublish) {
        setPublishingPageId(pageToPublish.id);
        setError('');
        setNotice('');
        try {
            const result = await apiRequest(`/pages/${pageToPublish.id}`);
            if (result.page.status !== 'draft') {
                await loadPages();
                setNotice('This page is no longer a draft. The page list has been refreshed.');
                return;
            }
            const publicUrl = publicPageUrl(result.page);
            if (!window.confirm(`Publish "${result.page.title}" at ${publicUrl}? It will be visible to website visitors.`)) return;

            const published = await apiRequest(`/pages/${pageToPublish.id}`, {
                method: 'PATCH',
                body: JSON.stringify({ ...result.page, status: 'published' }),
            });
            setPages((current) => current.map((item) => (
                item.id === published.page.id ? published.page : item
            )));
            const publishedUrl = publicPageUrl(published.page);
            setPublishedLink({ title: published.page.title, url: publishedUrl });
            setNotice(`"${published.page.title}" is published and available at ${publishedUrl}.`);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setPublishingPageId(null);
        }
    }

    async function archivePage(pageToArchive) {
        if (!window.confirm(`Archive "${pageToArchive.title}"? It will disappear from the public website and can be restored later.`)) return;
        setError('');
        setNotice('');
        try {
            await apiRequest(`/pages/${pageToArchive.id}`, { method: 'DELETE' });
            if (page?.id === pageToArchive.id) setPage(null);
            await loadPages();
            setNotice('Page archived. You can restore it from the archived list.');
        } catch (requestError) {
            setError(requestError.message);
        }
    }

    async function restorePage(pageToRestore) {
        setError('');
        setNotice('');
        try {
            await apiRequest(`/pages/${pageToRestore.id}/restore`, { method: 'POST' });
            await loadPages();
            setNotice('Page restored as a draft. Publish it when ready.');
        } catch (requestError) {
            setError(requestError.message);
        }
    }

    if (loading) return <div className="loading-card"><span className="loader" /> Loading pages…</div>;

    return (
        <>
            <PageHeading eyebrow="WEBSITE / PAGE MANAGEMENT" title="Manage website pages." description="Create pages manually from editable templates, or read a public website and publish an original page from its topics." actions={<span className={`permission-badge ${canEdit ? 'editable' : ''}`}>{canEdit ? 'EDIT ACCESS' : 'READ ONLY'}</span>} />
            <section className="card pages-list-card">
                <div className="card-heading">
                    <div><span className="card-eyebrow">CONTENT PAGES</span><h2>Manage your pages</h2><p className="pages-list-summary">{pages.length} total · view, preview, edit, publish, or remove</p></div>
                    {canEdit && <div className="page-row-actions">
                        <button className="button-primary" type="button" disabled={importing} onClick={startNewPage}><span aria-hidden="true">+</span> Create manually</button>
                        {canPublish && <button className="resource-edit-button" type="button" disabled={importing} onClick={startReferenceImport}>Build from website</button>}
                    </div>}
                </div>
                <p className="bilingual-help">{customDomain
                    ? `Custom domain configured: ${customDomain}. Verify the root and wildcard DNS records in Render before sharing subdomain links.`
                    : 'No custom domain is configured yet. Pages work now at /pages/slug; optional subdomain labels are saved for when you connect your own domain.'}</p>
                {pages.length === 0 ? <div className="pages-empty-state"><span className="pages-empty-icon" aria-hidden="true">▤</span><strong>No pages yet</strong><p>Create a page manually or build one from a public website.</p></div> : (
                    <div className="pages-list">
                        {pages.map((item) => (
                            <article className="page-row" key={item.id}>
                                <div className="page-row-main">
                                    <div className="page-row-title">
                                        <strong>{item.title || 'Untitled page'}</strong>
                                        <span className={`page-status page-status-${item.status}`}>{item.status}</span>
                                    </div>
                                    <span className="page-row-meta">
                                        <code>{item.subdomain && customDomain ? `${item.subdomain}.${customDomain}` : `/pages/${item.slug}`}</code>
                                        <span>{item.pageType === 'standalone' ? 'Standalone page' : 'Main website page'}{item.subdomain && !customDomain ? ` · subdomain reserved: ${item.subdomain}` : ''}</span>
                                    </span>
                                </div>
                                <div className="page-row-actions">
                                    {item.status === 'published' && <a className="resource-edit-button" href={publicPageUrl(item)} target="_blank" rel="noopener noreferrer">View</a>}
                                    {item.status !== 'archived' && canManageFiles && <button className="resource-edit-button" type="button" onClick={() => setFilePortalPage(item)}>File Portal</button>}
                                    {item.status === 'draft' && canEdit && <button className="resource-edit-button" type="button" aria-label={`Preview ${item.title || 'untitled page'}`} onClick={() => edit(item, true)}>Preview</button>}
                                    {item.status === 'draft' && canEdit && canPublish && <button className="button-primary page-row-publish" type="button" disabled={publishingPageId === item.id} onClick={() => publishPage(item)}>{publishingPageId === item.id ? 'Publishing…' : 'Publish'}</button>}
                                    {item.status !== 'archived' && canEdit && <button className="resource-edit-button" type="button" aria-label={`Edit ${item.title || 'untitled page'}`} onClick={() => edit(item)}>Edit</button>}
                                    {item.status === 'archived' && canArchive && <button className="resource-edit-button" type="button" onClick={() => restorePage(item)}>Restore</button>}
                                    {item.status !== 'archived' && canArchive && <button className="resource-edit-button page-archive-button" type="button" aria-label={`Remove ${item.title || 'untitled page'}`} title="Remove from active pages. This can be restored later." onClick={() => archivePage(item)}>Remove</button>}
                                </div>
                            </article>
                        ))}
                    </div>
                )}
            </section>
            {filePortalPage && <PageFilesPortal
                key={filePortalPage.id}
                page={filePortalPage}
                setError={setError}
                setNotice={setNotice}
                onClose={() => setFilePortalPage(null)}
            />}
            {publishedLink && !page && <aside className="page-published-link" aria-label="Published page link" role="status">
                <div><strong>{publishedLink.title}</strong><span> is now public.</span></div>
                <a href={publishedLink.url} target="_blank" rel="noopener noreferrer">Open published page ↗</a>
                <code>{publishedLink.url}</code>
            </aside>}
            {hasPermission(user, 'users.manage') && (
                <PageClientAccessManager
                    pages={pages.filter((item) => item.status !== 'archived')}
                    setError={setError}
                    setNotice={setNotice}
                />
            )}
            {canPublish && <PageClientReviewQueue setError={setError} setNotice={setNotice} />}
            {importOpen && (
                <form className="card page-editor page-import-form" onSubmit={publishImportedPage}>
                    <div className="card-heading">
                        <div><span className="card-eyebrow">BUILT-IN PAGE READER</span><h2>Build from a website</h2></div>
                        <button className="resource-edit-button" type="button" disabled={importing} onClick={() => setImportOpen(false)}>Close</button>
                    </div>
                    <p className="bilingual-help">Enter a public HTML page. The reader uses its title and section headings to create original page copy; it does not copy full text or images. This publishes immediately, so check the details first.</p>
                    <div className="editor-fields">
                        <label className="field-wide">Source website URL<input type="url" value={sourceUrl} maxLength={2048} required disabled={importing} placeholder="https://example.com/services" onChange={(event) => setSourceUrl(event.target.value)} /><small>Public HTTP/HTTPS sites only. Redirects, query strings, and non-standard ports are not supported.</small></label>
                        <label className="field-wide">Where should this page belong?<select value={importPageType} required disabled={importing} onChange={(event) => setImportPageType(event.target.value)}><option value="">Choose main website or standalone</option><option value="main">Connected to the main website — shared Hanvika header and footer</option><option value="standalone">Separate / client page — its own header and footer</option></select><small>Choose whether this page is part of Hanvika’s main website or has a separate page identity.</small></label>
                        <label>Page title<input value={importTitle} maxLength={120} disabled={importing} onChange={(event) => updateImportTitle(event.target.value)} /><small>Leave blank to use the source page title.</small></label>
                        <label>URL slug<input value={importSlug} maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" disabled={importing} onChange={(event) => { setImportSlugIsAutomatic(false); setImportSlug(event.target.value.toLowerCase()); }} /><small>Leave blank to generate it from the page title.</small></label>
                        <label>Subdomain label (optional)<input value={importSubdomain} maxLength={63} pattern="[a-z0-9](?:[a-z0-9]|-[a-z0-9])*" disabled={importing} placeholder="services" onChange={(event) => setImportSubdomain(event.target.value.toLowerCase())} /><small>{customDomain ? `Subdomain URL: https://${importSubdomain || 'your-label'}.${customDomain}/` : 'Works at /pages/slug until a custom domain and wildcard DNS are configured.'}</small></label>
                        {importPageType !== 'standalone' && <label>Navigation tab label (optional)<input value={importNavLabel} maxLength={50} disabled={importing} onChange={(event) => setImportNavLabel(event.target.value)} /><small>Leave blank to keep this page out of the main website navigation.</small></label>}
                    </div>
                    {importPageType === 'standalone' && <PageLayoutFields layout={importLayout} onChange={setImportLayout} disabled={importing} />}
                    <div className="page-block-actions">
                        <button className="button-primary" type="submit" disabled={importing}>{importing ? 'Reading & publishing…' : 'Read site & publish'}</button>
                    </div>
                </form>
            )}
            <dialog ref={pageDialogRef} className="page-dialog" aria-labelledby="page-editor-title" onClose={() => setPage(null)}>
                {page && <form className="card page-editor" onSubmit={savePage}>
                    <div className="card-heading"><div><span className="card-eyebrow">{previewing ? 'PAGE PREVIEW' : (page.id ? 'EDIT PAGE' : 'NEW PAGE')}</span><h2>{page.title || 'Untitled page'}</h2></div><div className="page-row-actions">{canEdit && <button className="resource-edit-button" type="button" onClick={() => setPreviewing((current) => !current)}>{previewing ? 'Edit page' : 'Preview page'}</button>}<button className="resource-edit-button" type="button" onClick={() => setPage(null)}>Close</button></div></div>
                    <h2 className="visually-hidden" id="page-editor-title">{page.id ? 'Edit page' : 'Create page'}</h2>
                    {previewing ? (
                        <div className="page-preview-mode">
                            <p className="page-preview-notice">Private preview only. Editing and saving controls are hidden until you return to the editor.</p>
                            <PageWebsitePreview page={page} />
                        </div>
                    ) : (
                        <>
                            <p className="bilingual-help">Fill in the page details and editable content. Save as a draft for private preview, or choose Published and save to make it public. The slug follows the title unless you edit it.</p>
                            {!page.id && <ol className="page-setup-guide" aria-label="Page creation steps">
                                <li><span>1</span><div><strong>Set the basics</strong><small>Add a title and choose where the page belongs. Its URL slug is suggested for you.</small></div></li>
                                <li><span>2</span><div><strong>Choose a template</strong><small>Start with a ready-made layout, then edit or add content blocks.</small></div></li>
                                <li><span>3</span><div><strong>Preview and save</strong><small>Save as a private draft, or publish if you have permission.</small></div></li>
                            </ol>}
                            <div className="editor-fields">
                                <label>Page title<input value={page.title} maxLength={120} required disabled={!canEdit} autoFocus={!page.id} onChange={(event) => updatePage('title', event.target.value)} /><small>Use a clear title. The URL slug follows it automatically until you edit the slug yourself.</small></label>
                                <label>Where should this page belong?<select value={page.pageType || ''} required disabled={!canEdit} onChange={(event) => updatePage('pageType', event.target.value)}><option value="">Choose main website or standalone</option><option value="main">Connected to the main website</option><option value="standalone">Separate / client page</option></select><small>Main pages use Hanvika’s shared header and footer. Standalone pages use their own templates.</small></label>
                                <label>URL slug<input value={page.slug} maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" required disabled={!canEdit} onChange={(event) => updatePage('slug', event.target.value.toLowerCase())} /><small>Public address after publishing: /pages/{page.slug || 'your-page'}</small></label>
                                <label>Subdomain label<input value={page.subdomain || ''} maxLength={63} pattern="[a-z0-9](?:[a-z0-9]|-[a-z0-9])*" disabled={!canEdit} placeholder="template-page" onChange={(event) => updatePage('subdomain', event.target.value.toLowerCase())} /><small>{customDomain
                                    ? `Subdomain URL after root and wildcard DNS point to this service: https://${page.subdomain || 'your-label'}.${customDomain}/`
                                    : `Generated from the selected template and title. Publishing makes the page public at /pages/${page.slug || 'your-page'}; a custom domain and wildcard DNS are required for subdomain hosting.`}</small></label>
                                {page.pageType !== 'standalone' && <label>Navigation tab label<input value={page.navLabel} maxLength={50} disabled={!canEdit} onChange={(event) => updatePage('navLabel', event.target.value)} /><small>Leave blank to keep this page out of the main website navigation.</small></label>}
                                <label>Page status<select value={page.status} disabled={!canEdit} onChange={(event) => updatePage('status', event.target.value)}><option value="draft">Draft</option><option value="published" disabled={!canPublish}>Published — public</option></select><small>Publishing requires Pages publish permission and confirmation.</small></label>
                            </div>
                            {page.pageType === 'standalone' && <PageLayoutFields layout={page.layout} onChange={(value) => updatePage('layout', value)} disabled={!canEdit} />}
                            {!page.id && canEdit && <div className="page-block-actions" aria-label="Page starter templates"><span>Start with:</span>{PAGE_TEMPLATES.map(({ key, label }) => <button className="resource-edit-button" type="button" key={key} onClick={() => applyPageTemplate(key)}>{label}</button>)}<small>Choosing a template generates a unique subdomain label from its name and the page title. Choose Main or Standalone before saving; the page stays private as a draft until a user with Publish permission publishes it.</small></div>}
                            <div className="section-divider"><span>PAGE CONTENT</span><span>{page.blocks.length}/30 blocks</span></div>
                            <div className="page-block-list">
                                {page.blocks.map((block, index) => (
                                    <section
                                        className="feature-editor page-block"
                                        key={`${index}-${block.type}`}
                                        draggable={canEdit}
                                        onDragStart={(event) => {
                                            setDraggedBlockIndex(index);
                                            event.dataTransfer.setData('text/plain', String(index));
                                            event.dataTransfer.effectAllowed = 'move';
                                        }}
                                        onDragOver={(event) => event.preventDefault()}
                                        onDrop={(event) => { event.preventDefault(); dropBlock(index); }}
                                        onDragEnd={() => setDraggedBlockIndex(null)}
                                    >
                                        <div className="page-block-heading"><strong>{index + 1}. {block.type}</strong><div><button className="resource-edit-button" type="button" disabled={!canEdit || index === 0} onClick={() => moveBlock(index, -1)} aria-label="Move block up">↑</button><button className="resource-edit-button" type="button" disabled={!canEdit || index === page.blocks.length - 1} onClick={() => moveBlock(index, 1)} aria-label="Move block down">↓</button><button className="resource-edit-button page-archive-button" type="button" disabled={!canEdit || page.blocks.length === 1} onClick={() => updatePage('blocks', page.blocks.filter((_, blockIndex) => blockIndex !== index))}>Remove</button></div></div>
                                        {block.type === 'heading' && <><label>Heading level<select value={block.level} disabled={!canEdit} onChange={(event) => updateBlock(index, 'level', Number(event.target.value))}><option value={2}>Section heading</option><option value={3}>Subheading</option></select></label><label>Heading text<input value={block.text} maxLength={180} required disabled={!canEdit} onChange={(event) => updateBlock(index, 'text', event.target.value)} /></label></>}
                                        {block.type === 'paragraph' && <label>Paragraph<textarea value={block.text} maxLength={3000} rows={4} required disabled={!canEdit} onChange={(event) => updateBlock(index, 'text', event.target.value)} /></label>}
                                        {block.type === 'list' && <label>List items<small>One item per line</small><textarea value={block.items.join('\n')} rows={4} required disabled={!canEdit} onChange={(event) => updateBlock(index, 'items', event.target.value.split('\n'))} /></label>}
                                        {block.type === 'link' && <div className="editor-fields"><label>Link text<input value={block.text} maxLength={120} required disabled={!canEdit} onChange={(event) => updateBlock(index, 'text', event.target.value)} /></label><label>Site path or HTTPS URL<input value={block.url} maxLength={2048} required disabled={!canEdit} onChange={(event) => updateBlock(index, 'url', event.target.value)} /></label></div>}
                                    </section>
                                ))}
                            </div>
                            {canEdit && <div className="page-block-actions">{[['heading', 'Add heading'], ['paragraph', 'Add paragraph'], ['list', 'Add list'], ['link', 'Add link']].map(([type, label]) => <button className="resource-edit-button" key={type} type="button" disabled={page.blocks.length >= 30} onClick={() => addBlock(type)}>{label} +</button>)}</div>}
                            {canEdit && <div className="save-bar"><span><span className="save-dot" /> {page.status === 'published' ? 'Publishing makes this page public.' : 'Drafts stay private until you publish.'}</span><button className="button-primary save-button" type="submit" disabled={saving}>{saving ? 'Saving…' : (page.status === 'published' ? 'Save & publish' : 'Save draft')} <span>→</span></button></div>}
                            {page.status === 'published' && publishedLink?.url === publicPageUrl(page) && <aside className="page-published-link" aria-label="Published page link" role="status">
                                <div><strong>{publishedLink.title}</strong><span> is now public.</span></div>
                                <a href={publishedLink.url} target="_blank" rel="noopener noreferrer">Open published page ↗</a>
                                <code>{publishedLink.url}</code>
                            </aside>}
                        </>
                    )}
                </form>}
            </dialog>
        </>
    );
}

function PageClientAccessManager({ pages, setError, setNotice }) {
    const [clients, setClients] = useState([]);
    const [selectedClientId, setSelectedClientId] = useState('');
    const [email, setEmail] = useState('');
    const [editingId, setEditingId] = useState(null);
    const [assignments, setAssignments] = useState({});
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    async function loadClients() {
        try {
            const result = await apiRequest('/page-clients');
            setClients(result.clients);
            setSelectedClientId((current) => (
                result.clients.some((client) => client.id === current)
                    ? current
                    : result.clients[0]?.id || ''
            ));
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => { loadClients(); }, []);

    function emptyAssignments(existing = []) {
        const byPage = new Map(existing.map((item) => [item.pageId, item]));
        return Object.fromEntries(pages.map((item) => {
            const current = byPage.get(item.id);
            return [item.id, {
                selected: Boolean(current),
                editContent: Boolean(current?.editContent),
                editLayout: Boolean(current?.editLayout),
                editIdentity: Boolean(current?.editIdentity),
            }];
        }));
    }

    function editClient(client) {
        setEditingId(client.id);
        setEmail(client.email);
        setAssignments(emptyAssignments(client.assignments));
        setError('');
        setNotice('');
    }

    function resetForm() {
        setEditingId(null);
        setEmail('');
        setAssignments({});
    }

    function updateAssignment(pageId, key, value) {
        setAssignments((current) => ({
            ...current,
            [pageId]: {
                ...(current[pageId] || { selected: false, editContent: false, editLayout: false, editIdentity: false }),
                [key]: value,
            },
        }));
    }

    async function saveAccess(event) {
        event.preventDefault();
        const selected = Object.entries(assignments)
            .filter(([, permissions]) => permissions.selected)
            .map(([pageId, permissions]) => ({
                pageId,
                editContent: permissions.editContent,
                editLayout: permissions.editLayout,
                editIdentity: permissions.editIdentity,
            }));
        if (selected.length === 0
            || !selected.some((permission) => permission.editContent || permission.editLayout || permission.editIdentity)) {
            setError('Select at least one page and one edit option for the client.');
            return;
        }

        setSaving(true);
        setError('');
        setNotice('');
        try {
            if (editingId) {
                await apiRequest(`/page-clients/${editingId}/access`, {
                    method: 'PUT',
                    body: JSON.stringify({ assignments: selected }),
                });
                setNotice('Client page access updated. Any previous pending edits were canceled.');
            } else {
                const result = await apiRequest('/page-clients', {
                    method: 'POST',
                    body: JSON.stringify({ email, assignments: selected }),
                });
                setSelectedClientId(result.client.id);
                setNotice('Client account created. They can sign in at /admin/client in production using an email code.');
            }
            resetForm();
            await loadClients();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSaving(false);
        }
    }

    async function setClientActive(client, active) {
        setError('');
        setNotice('');
        try {
            await apiRequest(`/page-clients/${client.id}`, {
                method: 'PATCH',
                body: JSON.stringify({ active }),
            });
            setNotice(active ? 'Client access enabled.' : 'Client access disabled and active sessions revoked.');
            await loadClients();
        } catch (requestError) {
            setError(requestError.message);
        }
    }

    async function deleteClient(client) {
        if (!window.confirm(`Remove page editor access for ${client.email}? This also removes their pending submissions.`)) return;
        setError('');
        setNotice('');
        try {
            await apiRequest(`/page-clients/${client.id}`, { method: 'DELETE' });
            if (editingId === client.id) resetForm();
            setNotice('Page client removed.');
            await loadClients();
        } catch (requestError) {
            setError(requestError.message);
        }
    }

    const selectedClient = clients.find((client) => client.id === selectedClientId);

    return (
        <section className="card page-client-access-card">
            <div className="card-heading"><div><span className="card-eyebrow">CLIENT PAGE USERS</span><h2>Create a separate client login</h2></div><span className="card-period">{clients.length} clients</span></div>
            <p className="bilingual-help">Client accounts use a separate login and cookie. Share the <Link href="/client" target="_blank" rel="noreferrer">client login page</Link> with invited users (<code>/admin/client</code> in production or <code>http://localhost:3001/client</code> locally). External client users still need page assignments. Verified Admin team accounts with an approved role get portal access to all pages according to that role, without separate page setup.</p>
            <form onSubmit={saveAccess}>
                <div className="editor-fields">
                    <label className="field-wide">{editingId ? 'Client email' : 'Client email address'}<input type="email" required maxLength={254} disabled={Boolean(editingId) || saving} value={email} onChange={(event) => setEmail(event.target.value)} /><small>Only this invited email can enter the client page editor.</small></label>
                </div>
                <fieldset className="page-client-assignment-fields">
                    <legend>Pages and edit options</legend>
                    {pages.length === 0 ? <p className="empty-inline">Create a page first. Archived pages cannot be assigned.</p> : pages.map((item) => {
                        const permission = assignments[item.id] || { selected: false, editContent: false, editLayout: false, editIdentity: false };
                        return (
                            <div className="page-client-assignment" key={item.id}>
                                <label className="page-client-page-choice"><input type="checkbox" checked={permission.selected} onChange={(event) => updateAssignment(item.id, 'selected', event.target.checked)} /><span><strong>{item.title}</strong><small>{item.pageType === 'standalone' ? 'Standalone page' : 'Main website page'} · {item.status}</small></span></label>
                                {permission.selected && <div className="page-client-permission-options">
                                    <label><input type="checkbox" checked={permission.editContent} onChange={(event) => updateAssignment(item.id, 'editContent', event.target.checked)} />Page text, sections, lists, and links</label>
                                    {item.pageType === 'standalone' && <label><input type="checkbox" checked={permission.editLayout} onChange={(event) => updateAssignment(item.id, 'editLayout', event.target.checked)} />Page-specific header and footer</label>}
                                    <label><input type="checkbox" checked={permission.editIdentity} onChange={(event) => updateAssignment(item.id, 'editIdentity', event.target.checked)} />Page title and URL slug</label>
                                </div>}
                            </div>
                        );
                    })}
                </fieldset>
                <div className="page-block-actions">
                    <button className="button-primary" type="submit" disabled={saving || pages.length === 0}>{saving ? 'Saving access…' : (editingId ? 'Save client permissions' : 'Create client login')}</button>
                    {editingId && <button className="resource-edit-button" type="button" disabled={saving} onClick={resetForm}>Cancel</button>}
                </div>
            </form>
            <div className="page-client-list">
                <div className="section-divider"><span>CLIENT ACCOUNTS</span></div>
                {loading ? <p className="empty-inline">Loading client accounts…</p> : clients.length === 0 ? <p className="empty-inline">No client logins yet.</p> : (
                    <>
                        <div className="editor-fields">
                            <label className="field-wide">Select a client account
                                <select
                                    value={selectedClientId}
                                    onChange={(event) => {
                                        setSelectedClientId(event.target.value);
                                        if (editingId) resetForm();
                                    }}
                                >
                                    {clients.map((client) => (
                                        <option key={client.id} value={client.id}>
                                            {client.email}{client.active ? '' : ' · Disabled'}
                                        </option>
                                    ))}
                                </select>
                                <small>Choose an account to view or change its page access.</small>
                            </label>
                        </div>
                        {selectedClient && <article className="page-client-row" key={selectedClient.id}>
                        <div>
                            <strong>{selectedClient.email}</strong>
                            <small>{selectedClient.roleBasedAccess
                                ? `All non-archived pages via ${selectedClient.adminRole} role`
                                : (selectedClient.adminManaged
                                    ? 'Not eligible for a Client Portal link: verify email and assign an approved built-in role'
                                    : (selectedClient.assignments.length ? selectedClient.assignments.map((item) => item.pageTitle || 'Archived page').join(', ') : 'No pages assigned'))}</small>
                            {!selectedClient.adminManaged && <div className="client-edit-permissions">{selectedClient.assignments.map((item) => (
                                <span key={item.pageId}>{item.pageTitle}: {[item.editContent && 'content', item.editLayout && 'header/footer', item.editIdentity && 'title/URL'].filter(Boolean).join(', ') || 'no edit options'}</span>
                            ))}</div>}
                        </div>
                        <div className="page-row-actions">
                            <button className="resource-edit-button" type="button" disabled={selectedClient.adminManaged} onClick={() => editClient(selectedClient)}>Edit access</button>
                            <button className="resource-edit-button" type="button" onClick={() => setClientActive(selectedClient, !selectedClient.active)}>{selectedClient.active ? 'Disable' : 'Enable'}</button>
                            <button className="resource-edit-button page-archive-button" type="button" disabled={selectedClient.adminManaged} onClick={() => deleteClient(selectedClient)}>Remove</button>
                        </div>
                        </article>}
                    </>
                )}
            </div>
        </section>
    );
}

function PageClientReviewQueue({ setError, setNotice }) {
    const [edits, setEdits] = useState([]);
    const [loading, setLoading] = useState(true);
    const [reviewingId, setReviewingId] = useState(null);

    async function loadEdits() {
        try {
            const result = await apiRequest('/page-client-edits');
            setEdits(result.edits);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => { loadEdits(); }, []);

    async function review(edit, action) {
        if (!window.confirm(`${action === 'approve' ? 'Approve and apply' : 'Reject'} the page changes submitted by ${edit.clientEmail}?`)) return;
        setReviewingId(edit.id);
        setError('');
        setNotice('');
        try {
            await apiRequest(`/page-client-edits/${edit.id}/review`, {
                method: 'POST',
                body: JSON.stringify({ action }),
            });
            setNotice(action === 'approve' ? 'Client changes approved and applied to the page.' : 'Client changes rejected; the public page is unchanged.');
            await loadEdits();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setReviewingId(null);
        }
    }

    return (
        <section className="card page-client-review-card">
            <div className="card-heading"><div><span className="card-eyebrow">CLIENT APPROVAL</span><h2>Changes awaiting review</h2></div><span className="card-period">{edits.length} pending</span></div>
            {loading ? <p className="empty-inline">Loading submissions…</p> : edits.length === 0 ? <p className="empty-inline">No client changes are waiting for approval.</p> : edits.map((edit) => (
                <details className="page-client-review-item" key={edit.id}>
                    <summary><strong>{edit.current.title}</strong><span>{edit.clientEmail} · {new Date(edit.submittedAt).toLocaleString('en-IN')}</span></summary>
                    <div className="page-client-review-diff">
                        <p><strong>Title:</strong> {edit.current.title} → {edit.proposed.title}</p>
                        <p><strong>URL:</strong> /pages/{edit.current.slug} → /pages/{edit.proposed.slug}</p>
                        <details><summary>Review proposed content and layout</summary><pre>{JSON.stringify({
                            blocks: edit.proposed.blocks,
                            layout: edit.proposed.layout,
                        }, null, 2)}</pre></details>
                        <div className="page-row-actions">
                            <button className="button-primary" type="button" disabled={reviewingId === edit.id} onClick={() => review(edit, 'approve')}>{reviewingId === edit.id ? 'Saving…' : 'Approve changes'}</button>
                            <button className="resource-edit-button page-archive-button" type="button" disabled={reviewingId === edit.id} onClick={() => review(edit, 'reject')}>Reject</button>
                        </div>
                    </div>
                </details>
            ))}
        </section>
    );
}

function WorkflowManager({ user, setError, setNotice }) {
    const [workflows, setWorkflows] = useState([]);
    const [templates, setTemplates] = useState([]);
    const [pages, setPages] = useState([]);
    const [names, setNames] = useState({});
    const [selectedPages, setSelectedPages] = useState({});
    const [results, setResults] = useState({});
    const [newWorkflow, setNewWorkflow] = useState({ name: '', templateKey: '' });
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [runningId, setRunningId] = useState(null);
    const canReviewPages = hasPermission(user, 'pages.view');

    async function loadWorkflows() {
        const result = await apiRequest('/workflows');
        setWorkflows(result.workflows);
        setTemplates(result.templates);
        setNames(Object.fromEntries(result.workflows.map((workflow) => [workflow.id, workflow.name])));
        setNewWorkflow((current) => ({
            ...current,
            templateKey: current.templateKey || result.templates[0]?.key || '',
        }));
    }

    useEffect(() => {
        loadWorkflows()
            .then(() => setError(''))
            .catch((requestError) => setError(requestError.message))
            .finally(() => setLoading(false));
    }, [setError]);

    useEffect(() => {
        if (!canReviewPages) return;
        apiRequest('/pages')
            .then((result) => setPages(result.pages.filter((page) => page.status !== 'archived')))
            .catch((requestError) => setError(requestError.message));
    }, [canReviewPages, setError]);

    async function createWorkflow(event) {
        event.preventDefault();
        setSaving(true);
        setError('');
        setNotice('');
        try {
            await apiRequest('/workflows', {
                method: 'POST',
                body: JSON.stringify(newWorkflow),
            });
            setNewWorkflow((current) => ({ ...current, name: '' }));
            await loadWorkflows();
            setNotice('Workflow added in disabled mode. Enable it when you are ready to run the safe demo.');
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSaving(false);
        }
    }

    async function updateWorkflow(workflow, changes, successMessage) {
        setError('');
        setNotice('');
        try {
            await apiRequest(`/workflows/${workflow.id}`, {
                method: 'PATCH',
                body: JSON.stringify(changes),
            });
            await loadWorkflows();
            setNotice(successMessage);
        } catch (requestError) {
            setError(requestError.message);
        }
    }

    async function removeWorkflow(workflow) {
        if (!window.confirm(`Remove "${workflow.name}" from the workflow list? This does not affect the website or team accounts.`)) return;
        setError('');
        setNotice('');
        try {
            await apiRequest(`/workflows/${workflow.id}`, { method: 'DELETE' });
            await loadWorkflows();
            setNotice('Workflow removed.');
        } catch (requestError) {
            setError(requestError.message);
        }
    }

    async function runWorkflow(workflow) {
        if (workflow.templateKey === 'local_page_review' && !selectedPages[workflow.id]) {
            setError('Choose a page before running the review agent.');
            return;
        }
        setRunningId(workflow.id);
        setError('');
        setNotice('');
        try {
            const result = await apiRequest(`/workflows/${workflow.id}/run`, {
                method: 'POST',
                body: JSON.stringify(workflow.templateKey === 'local_page_review'
                    ? { pageId: selectedPages[workflow.id] }
                    : {}),
            });
            setResults((current) => ({ ...current, [workflow.id]: result.result }));
            setNotice('Workflow completed. It did not change website content.');
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setRunningId(null);
        }
    }

    if (loading) return <div className="loading-card"><span className="loader" /> Loading workflows…</div>;

    return (
        <>
            <PageHeading eyebrow="AUTOMATION / SAFE DEMO" title="Manage API and agent workflows." description="Add, enable, run, and remove constrained demo workflows. All new workflows start disabled." />
            <section className="card editor-intro">
                <div className="editor-icon">↻</div>
                <div><span className="card-eyebrow">SAFE DEMO MODE</span><h2>No secrets or write actions</h2><p>The API demo makes one read-only request to a fixed public test endpoint. The page review agent runs a local checklist; it is not connected to an external AI provider and never edits or publishes a page.</p></div>
            </section>
            <section className="card editor-section">
                <div className="card-heading"><div><span className="card-eyebrow">ADD WORKFLOW</span><h2>Choose a safe demo template</h2></div></div>
                <form className="editor-fields" onSubmit={createWorkflow}>
                    <label>Workflow name<input value={newWorkflow.name} maxLength={80} minLength={2} required onChange={(event) => setNewWorkflow((current) => ({ ...current, name: event.target.value }))} /></label>
                    <label>Template<select value={newWorkflow.templateKey} required onChange={(event) => setNewWorkflow((current) => ({ ...current, templateKey: event.target.value }))}>{templates.map((template) => <option key={template.key} value={template.key}>{template.label}</option>)}</select></label>
                    <p className="field-wide role-help">{templates.find((template) => template.key === newWorkflow.templateKey)?.description}</p>
                    <button className="button-primary" type="submit" disabled={saving || !templates.length}>{saving ? 'Adding…' : 'Add disabled workflow'} <span>＋</span></button>
                </form>
            </section>
            <div className="section-divider"><span>WORKFLOWS</span><span>{workflows.length} entries</span></div>
            {workflows.length === 0 ? <p className="empty-inline">No workflows yet. Add one of the safe demo templates above.</p> : (
                <div className="service-editor-list">
                    {workflows.map((workflow) => {
                        const template = templates.find((item) => item.key === workflow.templateKey);
                        return (
                            <section className="card service-editor" key={workflow.id}>
                                <div className="card-heading"><div><span className="card-eyebrow">{template?.kind === 'api' ? 'READ-ONLY API' : 'LOCAL AGENT DEMO'}</span><h2>{workflow.name}</h2></div><span className={`account-status ${workflow.enabled ? '' : 'inactive'}`}><i />{workflow.enabled ? 'Enabled' : 'Disabled'}</span></div>
                                <p>{template?.description || 'Supported demo workflow.'}</p>
                                <div className="editor-fields">
                                    <label>Workflow name<input value={names[workflow.id] ?? workflow.name} maxLength={80} onChange={(event) => setNames((current) => ({ ...current, [workflow.id]: event.target.value }))} /></label>
                                    <div className="page-row-actions">
                                        <button className="resource-edit-button" type="button" disabled={(names[workflow.id] ?? workflow.name).trim() === workflow.name} onClick={() => updateWorkflow(workflow, { name: names[workflow.id] }, 'Workflow name saved.')}>Save name</button>
                                        <button className="resource-edit-button" type="button" onClick={() => updateWorkflow(workflow, { enabled: !workflow.enabled }, workflow.enabled ? 'Workflow disabled.' : 'Workflow enabled.')}>{workflow.enabled ? 'Disable' : 'Enable'}</button>
                                        <button className="resource-edit-button page-archive-button" type="button" onClick={() => removeWorkflow(workflow)}>Remove</button>
                                    </div>
                                </div>
                                {workflow.templateKey === 'local_page_review' && canReviewPages && (
                                    <label>Page to review<select value={selectedPages[workflow.id] || ''} onChange={(event) => setSelectedPages((current) => ({ ...current, [workflow.id]: event.target.value }))}><option value="">Choose a page</option>{pages.map((page) => <option key={page.id} value={page.id}>{page.title} · {page.status}</option>)}</select></label>
                                )}
                                {workflow.templateKey === 'local_page_review' && !canReviewPages && <p className="role-help">The role needs Pages view permission to run this demo agent.</p>}
                                <div className="page-block-actions">
                                    <button className="button-primary" type="button" disabled={!workflow.enabled || runningId === workflow.id || (workflow.templateKey === 'local_page_review' && (!canReviewPages || !selectedPages[workflow.id]))} onClick={() => runWorkflow(workflow)}>{runningId === workflow.id ? 'Running…' : 'Run demo'}</button>
                                </div>
                                {results[workflow.id] && <pre className="workflow-result">{JSON.stringify(results[workflow.id], null, 2)}</pre>}
                            </section>
                        );
                    })}
                </div>
            )}
        </>
    );
}

function AccountSettings({ user, onAccountUpdated, setError, setNotice }) {
    const [email, setEmail] = useState('');
    const [emailPassword, setEmailPassword] = useState('');
    const [emailCode, setEmailCode] = useState('');
    const [emailCodeSent, setEmailCodeSent] = useState(false);
    const [passwordCurrent, setPasswordCurrent] = useState('');
    const [passwordNew, setPasswordNew] = useState('');
    const [passwordConfirm, setPasswordConfirm] = useState('');
    const [emailSaving, setEmailSaving] = useState(false);
    const [passwordSaving, setPasswordSaving] = useState(false);

    async function requestEmailCode(event) {
        event.preventDefault();
        setEmailSaving(true);
        setError('');
        setNotice('');
        try {
            const result = await apiRequest('/profile/email/request-code', {
                method: 'POST',
                body: JSON.stringify({ email, currentPassword: emailPassword }),
            });
            setEmailCodeSent(true);
            setEmailPassword('');
            setNotice(result.message);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setEmailSaving(false);
        }
    }

    async function verifyEmailCode(event) {
        event.preventDefault();
        setEmailSaving(true);
        setError('');
        setNotice('');
        try {
            const result = await apiRequest('/profile/email/verify-code', {
                method: 'POST',
                body: JSON.stringify({ email, code: emailCode }),
            });
            onAccountUpdated({ ...user, ...result.user });
            setEmail('');
            setEmailPassword('');
            setEmailCode('');
            setEmailCodeSent(false);
            setNotice('Your account email has been updated.');
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setEmailSaving(false);
        }
    }

    async function changePassword(event) {
        event.preventDefault();
        setPasswordSaving(true);
        setError('');
        setNotice('');
        try {
            await apiRequest('/profile/password', {
                method: 'POST',
                body: JSON.stringify({
                    currentPassword: passwordCurrent,
                    newPassword: passwordNew,
                    confirmPassword: passwordConfirm,
                }),
            });
            setPasswordCurrent('');
            setPasswordNew('');
            setPasswordConfirm('');
            setNotice('Your password has been updated.');
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setPasswordSaving(false);
        }
    }

    return (
        <>
            <PageHeading eyebrow="SECURITY / MY ACCOUNT" title="Protect your account." description={`Update the sign-in details for ${user.email}. Email changes are confirmed at the new address.`} />
            <div className="dashboard-grid account-grid">
                <section className="card account-card">
                    <div className="card-heading"><div><span className="card-eyebrow">ACCOUNT EMAIL</span><h2>Change email address</h2></div><span className="mini-arrow">✉</span></div>
                    <p className="bilingual-help">EN: We send a one-time code to the new address before changing your login email. తెలుగు: లాగిన్ ఇమెయిల్ మార్చే ముందు కొత్త చిరునామాకు ఒకసారి మాత్రమే ఉపయోగించే కోడ్ పంపిస్తాము.</p>
                    <form className="user-create-form account-form" onSubmit={emailCodeSent ? verifyEmailCode : requestEmailCode}>
                        <label htmlFor="account-new-email" title="EN: This becomes the email used to sign in. తెలుగు: ఇది సైన్ ఇన్ చేయడానికి ఉపయోగించే ఇమెయిల్ అవుతుంది.">New email address</label>
                        <input id="account-new-email" type="email" autoComplete="email" value={email} maxLength={254} onChange={(event) => setEmail(event.target.value)} required disabled={emailCodeSent || emailSaving} />
                        {!emailCodeSent ? (
                            <>
                                <label htmlFor="account-email-password" title="EN: Required when this account already has a password. తెలుగు: ఈ ఖాతాకు ఇప్పటికే పాస్‌వర్డ్ ఉంటే అవసరం.">Current password (if set)</label>
                                <input id="account-email-password" type="password" autoComplete="current-password" value={emailPassword} maxLength={128} onChange={(event) => setEmailPassword(event.target.value)} />
                                <button className="button-primary" type="submit" disabled={emailSaving} title="EN: Send a verification code to the new address. తెలుగు: కొత్త ఇమెయిల్‌కు ధృవీకరణ కోడ్ పంపుతుంది.">{emailSaving ? 'Sending code…' : 'Send email confirmation code'} <span>→</span></button>
                            </>
                        ) : (
                            <>
                                <label htmlFor="account-email-code" title="EN: Enter the six-digit code sent to the new address; it expires in 10 minutes. తెలుగు: కొత్త చిరునామాకు వచ్చిన ఆరు అంకెల కోడ్ నమోదు చేయండి; 10 నిమిషాల్లో గడువు ముగుస్తుంది.">Confirmation code</label>
                                <input id="account-email-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={emailCode} onChange={(event) => setEmailCode(event.target.value)} required />
                                <button className="button-primary" type="submit" disabled={emailSaving} title="EN: Verify the code and save the new email. తెలుగు: కోడ్‌ను ధృవీకరించి కొత్త ఇమెయిల్‌ను సేవ్ చేస్తుంది.">{emailSaving ? 'Verifying…' : 'Verify and update email'} <span>→</span></button>
                                <button className="text-action" type="button" disabled={emailSaving} onClick={() => { setEmailCodeSent(false); setEmailCode(''); }} title="EN: Cancel this confirmation and choose another address. తెలుగు: ఈ ధృవీకరణను రద్దు చేసి మరో చిరునామా ఎంచుకోండి.">Use a different email</button>
                            </>
                        )}
                    </form>
                </section>
                <section className="card account-card">
                    <div className="card-heading"><div><span className="card-eyebrow">ACCOUNT PASSWORD</span><h2>Change password</h2></div><span className="mini-arrow">⌑</span></div>
                    <p className="bilingual-help">EN: Use at least 12 characters. If you have not set a password before, leave the current-password field empty. తెలుగు: కనీసం 12 అక్షరాలు ఉపయోగించండి. ఇంతకు ముందు పాస్‌వర్డ్ సెట్ చేయకపోతే ప్రస్తుత పాస్‌వర్డ్ ఖాళీగా ఉంచండి.</p>
                    <form className="user-create-form account-form" onSubmit={changePassword}>
                        <label htmlFor="account-current-password" title="EN: Confirms your identity before replacing an existing password. తెలుగు: ఉన్న పాస్‌వర్డ్‌ను మార్చే ముందు మీ గుర్తింపును ధృవీకరిస్తుంది.">Current password (if set)</label>
                        <input id="account-current-password" type="password" autoComplete="current-password" value={passwordCurrent} maxLength={128} onChange={(event) => setPasswordCurrent(event.target.value)} />
                        <label htmlFor="account-new-password" title="EN: Choose a unique password with 12–128 characters. తెలుగు: 12–128 అక్షరాల ప్రత్యేకమైన పాస్‌వర్డ్ ఎంచుకోండి.">New password</label>
                        <input id="account-new-password" type="password" autoComplete="new-password" value={passwordNew} minLength={12} maxLength={128} onChange={(event) => setPasswordNew(event.target.value)} required />
                        <label htmlFor="account-confirm-password" title="EN: Enter the same new password again to catch typing mistakes. తెలుగు: టైపింగ్ పొరపాట్లు నివారించడానికి కొత్త పాస్‌వర్డ్‌ను మళ్లీ నమోదు చేయండి.">Confirm new password</label>
                        <input id="account-confirm-password" type="password" autoComplete="new-password" value={passwordConfirm} minLength={12} maxLength={128} onChange={(event) => setPasswordConfirm(event.target.value)} required />
                        <button className="button-primary" type="submit" disabled={passwordSaving} title="EN: Save the new password securely as a salted hash. తెలుగు: కొత్త పాస్‌వర్డ్‌ను సాల్టెడ్ హ్యాష్‌గా సురక్షితంగా సేవ్ చేస్తుంది.">{passwordSaving ? 'Saving password…' : 'Update password'} <span>→</span></button>
                    </form>
                </section>
            </div>
            {user.role === 'super_admin' && (
                <SuperAdminPushSettings setError={setError} setNotice={setNotice} />
            )}
        </>
    );
}

function SuperAdminPushSettings({ setError, setNotice }) {
    const [devices, setDevices] = useState(null);
    const [recoveryCodes, setRecoveryCodes] = useState(null);
    const [busy, setBusy] = useState(false);
    const deviceCount = devices === null ? null : devices.length;

    const refreshDevices = useCallback(async () => {
        const result = await apiRequest('/auth/super-admin/push/devices');
        setDevices(result.devices);
    }, []);

    useEffect(() => {
        refreshDevices().catch((requestError) => setError(requestError.message));
    }, [refreshDevices, setError]);

    async function registerPhone() {
        setBusy(true);
        setError('');
        setNotice('');
        try {
            if (!('serviceWorker' in navigator)
                || !('PushManager' in window)
                || !('Notification' in window)) {
                throw new Error('This browser does not support Android push approval. Use Chrome on Android.');
            }

            const permission = await Notification.requestPermission();
            if (permission !== 'granted') {
                throw new Error('Allow notifications in Chrome to register this phone.');
            }

            const { publicKey } = await apiRequest('/auth/super-admin/push/public-key');
            const registration = await registerAdminPushServiceWorker();
            if (!registration.active) {
                const installingWorker = registration.installing || registration.waiting;
                if (!installingWorker) {
                    throw new Error('The Admin notification worker could not start. Reload the page and try again.');
                }
                await new Promise((resolve, reject) => {
                    const handleStateChange = () => {
                        if (registration.active) {
                            installingWorker.removeEventListener('statechange', handleStateChange);
                            resolve();
                        } else if (installingWorker.state === 'redundant') {
                            installingWorker.removeEventListener('statechange', handleStateChange);
                            reject(new Error('The Admin notification worker failed to install. Reload the page and try again.'));
                        }
                    };
                    installingWorker.addEventListener('statechange', handleStateChange);
                    handleStateChange();
                });
            }
            let subscription = await registration.pushManager.getSubscription();
            if (!subscription) {
                const padding = '='.repeat((4 - (publicKey.length % 4)) % 4);
                const bytes = window.atob(publicKey.replace(/-/g, '+').replace(/_/g, '/') + padding);
                const applicationServerKey = Uint8Array.from(bytes, (character) => character.charCodeAt(0));
                subscription = await registration.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey,
                });
            }

            await apiRequest('/auth/super-admin/push/devices', {
                method: 'POST',
                body: JSON.stringify({ subscription: subscription.toJSON() }),
            });
            await refreshDevices();
            setNotice('This phone is registered. Future Super Admin sign-ins will ask for phone approval.');
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    }

    async function removePhone(device) {
        if (devices.length <= 1) {
            setError('Register another trusted phone before removing the last one.');
            return;
        }
        if (!window.confirm('Remove this trusted phone? It will no longer receive Super Admin sign-in approvals.')) return;

        setBusy(true);
        setError('');
        setNotice('');
        try {
            await apiRequest(`/auth/super-admin/push/devices/${encodeURIComponent(device.id)}`, { method: 'DELETE' });
            await refreshDevices();
            setNotice('The trusted phone was removed.');
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    }

    async function generateRecoveryCodes() {
        setBusy(true);
        setError('');
        setNotice('');
        try {
            const result = await apiRequest('/auth/totp/recovery-codes', { method: 'POST', body: '{}' });
            setRecoveryCodes(result.recoveryCodes);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="card account-card push-security-card">
            <div className="card-heading">
                <div><span className="card-eyebrow">SUPER ADMIN MOBILE APPROVAL</span><h2>Trusted phones</h2></div>
                <span className="mini-arrow" aria-hidden="true">⌁</span>
            </div>
            <p className="bilingual-help">
                {deviceCount === null
                    ? 'Checking registered phones…'
                    : deviceCount === 0
                        ? 'No phone is registered yet. Add your Android phone; the existing email-code and authenticator flow remains available until then.'
                        : `${deviceCount} trusted phone${deviceCount === 1 ? '' : 's'} registered. Future Super Admin sign-ins require approval from one of them.`}
            </p>
            {devices && devices.length > 0 && (
                <div className="trusted-device-list">
                    {devices.map((device) => (
                        <article className="trusted-device" key={device.id}>
                            <div className="trusted-device-details">
                                <strong>{device.registeredUserAgent || 'Device details unavailable'}</strong>
                                <span>Last registered: {new Date(device.registeredAt).toLocaleString()} · IP: {device.registeredIp || 'Unavailable'}</span>
                                {device.lastApprovedAt ? (
                                    <>
                                        <span>Last approved sign-in: {new Date(device.lastApprovedAt).toLocaleString()}</span>
                                        <span>Approval IP: {device.lastApprovedIp || 'Unavailable'}</span>
                                        <span>Approval device: {device.lastApprovedUserAgent || 'Details unavailable'}</span>
                                    </>
                                ) : (
                                    <span>No sign-in approved from this phone yet.</span>
                                )}
                            </div>
                            <button
                                className="text-action trusted-device-remove"
                                type="button"
                                onClick={() => removePhone(device)}
                                disabled={busy || devices.length <= 1}
                                title={devices.length <= 1
                                    ? 'Register another trusted phone before removing the last one.'
                                    : 'Remove this trusted phone.'}
                            >
                                Remove phone
                            </button>
                        </article>
                    ))}
                </div>
            )}
            {devices && devices.length === 1 && (
                <p className="bilingual-help trusted-device-note">
                    Keep at least one trusted phone registered. Add another phone before removing this one.
                    {' '}తెలుగు: కనీసం ఒక నమ్మకమైన ఫోన్ తప్పనిసరిగా ఉండాలి. దీన్ని తొలగించే ముందు మరో ఫోన్‌ను జోడించండి.
                </p>
            )}
            <div className="page-block-actions">
                <button className="button-primary" type="button" onClick={registerPhone} disabled={busy || deviceCount === null}>
                    {busy ? 'Working…' : 'Register this phone'} <span aria-hidden="true">→</span>
                </button>
                <button className="text-action" type="button" onClick={generateRecoveryCodes} disabled={busy}>
                    Replace emergency recovery codes
                </button>
            </div>
            {recoveryCodes && (
                <div className="mfa-recovery-panel">
                    <h3>Save these recovery codes</h3>
                    <p>Each code works once if your trusted phones are unavailable. Replacing codes invalidates all previous codes. Store these offline.</p>
                    <ul className="mfa-recovery-codes">
                        {recoveryCodes.map((code) => <li key={code}><code>{code}</code></li>)}
                    </ul>
                    <button className="text-action" type="button" onClick={() => setRecoveryCodes(null)}>Hide codes</button>
                </div>
            )}
        </section>
    );
}

function UserManager({ user, onUserRefresh, setError, setNotice }) {
    const canManageUsers = hasPermission(user, 'users.manage');
    const canManageRoles = hasPermission(user, 'roles.manage');
    const [users, setUsers] = useState([]);
    const [roles, setRoles] = useState([]);
    const [permissionCatalog, setPermissionCatalog] = useState([]);
    const [form, setForm] = useState({ email: '', role: 'editor' });
    const [accessDrafts, setAccessDrafts] = useState({});
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [updatingUserId, setUpdatingUserId] = useState(null);
    const [activeTab, setActiveTab] = useState(canManageUsers ? 'accounts' : 'roles');

    const loadRoles = useCallback(async () => {
        try {
            const result = await apiRequest('/roles');
            setRoles(result.roles);
            setPermissionCatalog(result.permissionCatalog);
            await onUserRefresh();
            setError('');
        } catch (requestError) {
            setError(requestError.message);
        }
    }, [onUserRefresh, setError]);

    const loadUsers = useCallback(async () => {
        try {
            const result = await apiRequest('/users');
            setUsers(result.users);
            setError('');
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setLoading(false);
        }
    }, [setError]);

    useEffect(() => { loadRoles(); }, [loadRoles]);
    useEffect(() => {
        if (canManageUsers) loadUsers();
        else setLoading(false);
    }, [canManageUsers, loadUsers]);

    async function createUser(event) {
        event.preventDefault();
        setSaving(true);
        setError('');
        setNotice('');
        try {
            const result = await apiRequest('/users', { method: 'POST', body: JSON.stringify(form) });
            setForm({ email: '', role: 'editor' });
            if (result.verificationEmailStatus === 'sent') {
                setNotice('A one-time verification code was sent. The team account will be created after the code is verified; Client Portal access also requires an approved built-in role.');
            } else if (result.verificationEmailStatus === 'rate_limited') {
                setError('Invitation was not sent because the verification-code limit was reached. Wait 15 minutes before trying again.');
            } else {
                setError('The verification code could not be sent. Check the email provider settings and try again.');
            }
            await loadUsers();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSaving(false);
        }
    }

    async function saveUserAccess(user) {
        const selectedAccess = accessDrafts[user.id];
        if (selectedAccess === undefined) return;

        setError('');
        setNotice('');
        setUpdatingUserId(user.id);
        try {
            const changes = selectedAccess === 'disabled'
                ? { active: false }
                : { active: true, role: selectedAccess };
            const result = await apiRequest(`/users/${user.id}`, {
                method: 'PATCH',
                body: JSON.stringify(changes),
            });
            setAccessDrafts((current) => {
                const next = { ...current };
                delete next[user.id];
                return next;
            });
            await loadUsers();
            if (selectedAccess === 'disabled') {
                setNotice('Team member access disabled.');
            } else if (result.verificationEmailStatus === 'sent') {
                setNotice('Team member role updated. A verification link was sent to their email.');
            } else if (result.verificationEmailStatus === 'rate_limited') {
                setError('Team member role was saved, but the verification-link limit was reached. Wait 15 minutes before requesting another link.');
            } else if (result.verificationEmailStatus === 'failed') {
                setError('Team member role was saved, but the verification email could not be sent. Check the email provider logs or try again later.');
            } else {
                setNotice('Team member role updated.');
            }
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setUpdatingUserId(null);
        }
    }

    async function removeUser(account) {
        if (!window.confirm(`Permanently remove ${account.email}? They will lose admin access immediately. Security audit history is retained; this cannot be undone.`)) return;
        setError('');
        setNotice('');
        try {
            await apiRequest(`/users/${account.id}`, { method: 'DELETE' });
            setNotice('Team member permanently removed. Security audit history was retained.');
            await loadUsers();
        } catch (requestError) {
            setError(requestError.message);
        }
    }

    const assignableRoles = roles.filter((role) => role.name !== 'super_admin');
    const selectedRole = assignableRoles.find((role) => role.name === form.role);
    useEffect(() => {
        if (assignableRoles.length && !assignableRoles.some((role) => role.name === form.role)) {
            setForm((current) => ({ ...current, role: assignableRoles[0].name }));
        }
    }, [roles, user.role, form.role]);

    return (
        <>
            <PageHeading eyebrow="ACCESS / TEAM & ROLES" title="Manage your team." description="Create admin accounts and assign the minimum access each person needs." />
            <p className="bilingual-help team-help">EN: Create accounts only for trusted team members and grant the least access they need. తెలుగు: నమ్మకమైన టీమ్ సభ్యులకే ఖాతాలు సృష్టించి, అవసరమైన కనీస అనుమతులు మాత్రమే ఇవ్వండి.</p>
            <div className="role-tabs" role="tablist" aria-label="Team and role management">
                {canManageUsers && <button className={activeTab === 'accounts' ? 'active' : ''} type="button" role="tab" aria-selected={activeTab === 'accounts'} onClick={() => setActiveTab('accounts')}>Team accounts</button>}
                {canManageRoles && <button className={activeTab === 'roles' ? 'active' : ''} type="button" role="tab" aria-selected={activeTab === 'roles'} onClick={() => setActiveTab('roles')}>Role definitions</button>}
            </div>
            {activeTab === 'accounts' && canManageUsers && (
                <>
                    <div className="dashboard-grid user-grid">
                        <section className="card user-create-card"><div className="card-heading"><div><span className="card-eyebrow">INVITE A TEAM MEMBER</span><h2>Create account</h2></div><span className="mini-arrow">♙</span></div>
                            <form className="user-create-form" onSubmit={createUser}>
                                <label htmlFor="new-email">Work email</label><input id="new-email" type="email" value={form.email} maxLength={254} onChange={(event) => setForm({ ...form, email: event.target.value })} required />
                                <label htmlFor="new-role">Access role</label><select id="new-role" value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>{assignableRoles.map((role) => <option key={role.name} value={role.name}>{role.label}</option>)}</select>
                                <p className="role-help">{selectedRole?.description || 'Choose a role to set this account’s access.'}</p>
                                <button className="button-primary" disabled={saving || !assignableRoles.length}>{saving ? 'Creating account…' : 'Create team account'} <span>→</span></button>
                            </form>
                        </section>
                        <section className="card role-guide"><span className="card-eyebrow">ROLE PERMISSIONS</span><h2>Right access for the right people.</h2>{roles.map((role) => <div className="role-guide-row" key={role.name}><span className="role-dot" /><strong>{role.label}</strong><span>{role.description}</span></div>)}</section>
                    </div>
                    <section className="card table-card"><div className="card-heading"><div><span className="card-eyebrow">AUTHORIZED ACCOUNTS</span><h2>Team members</h2></div><span className="card-period">{users.length} accounts</span></div>
                        {loading ? <div className="chart-placeholder">Loading team…</div> : <div className="table-scroll"><table><thead><tr><th>ACCOUNT</th><th>ROLE</th><th>STATUS</th><th>ACCESS ACTION</th></tr></thead><tbody>{users.map((account) => {
                            const currentAccess = account.active ? account.role : 'disabled';
                            const selectedAccess = accessDrafts[account.id] ?? currentAccess;
                            const canManageAccount = account.id !== user.id
                                && account.role !== 'super_admin'
                                && account.email.toLowerCase() !== user.email.toLowerCase();
                            return (
                                <tr key={account.id}>
                                    <td><span className="table-avatar">{account.email.slice(0, 1).toUpperCase()}</span>{account.email}</td>
                                    <td><span className={`role-pill small ${account.role}`}>{roles.find((role) => role.name === account.role)?.label || formatRoleName(account.role)}</span></td>
                                    <td><span className={`account-status ${account.active && account.emailVerifiedAt ? '' : 'inactive'}`}><i />{!account.active ? 'Disabled' : (account.emailVerifiedAt ? 'Active' : 'Verify email')}</span></td>
                                    <td>
                                        {account.role === 'super_admin' || account.email.toLowerCase() === user.email.toLowerCase()
                                            ? <span className="role-help">Protected Super Admin account</span>
                                            : <div className="page-row-actions">
                                                <select
                                                    aria-label={`Change role or status for ${account.email}`}
                                                    disabled={!canManageAccount || updatingUserId === account.id}
                                                    value={selectedAccess}
                                                    onChange={(event) => setAccessDrafts((current) => ({
                                                        ...current,
                                                        [account.id]: event.target.value,
                                                    }))}
                                                >
                                                    <option value="disabled">Disable account</option>
                                                    {assignableRoles.map((role) => <option key={role.name} value={role.name}>{role.label}</option>)}
                                                </select>
                                                <button
                                                    className="resource-edit-button"
                                                    type="button"
                                                    disabled={!canManageAccount
                                                        || updatingUserId === account.id
                                                        || selectedAccess === currentAccess}
                                                    onClick={() => saveUserAccess(account)}
                                                >
                                                    {updatingUserId === account.id ? 'Saving…' : 'Save'}
                                                </button>
                                                <button
                                                    className="resource-edit-button page-archive-button"
                                                    type="button"
                                                    disabled={!canManageAccount || updatingUserId === account.id}
                                                    onClick={() => removeUser(account)}
                                                >
                                                    Remove permanently
                                                </button>
                                            </div>}
                                    </td>
                                </tr>
                            );
                        })}</tbody></table></div>}
                    </section>
                </>
            )}
            {activeTab === 'roles' && canManageRoles && <RoleManager roles={roles} permissionCatalog={permissionCatalog} onRefresh={loadRoles} setError={setError} setNotice={setNotice} />}
        </>
    );
}

function RoleManager({ roles, permissionCatalog, onRefresh, setError, setNotice }) {
    const emptyRole = { name: '', label: '', description: '', permissions: [] };
    const [editingName, setEditingName] = useState(null);
    const [form, setForm] = useState(emptyRole);
    const [saving, setSaving] = useState(false);

    function editRole(role) {
        setEditingName(role.name);
        setForm({
            name: role.name,
            label: role.label,
            description: role.description,
            permissions: [...role.permissions],
        });
    }

    async function saveRole(event) {
        event.preventDefault();
        setSaving(true);
        setError('');
        setNotice('');
        try {
            const isEditing = editingName !== null;
            await apiRequest(isEditing ? `/roles/${encodeURIComponent(editingName)}` : '/roles', {
                method: isEditing ? 'PATCH' : 'POST',
                body: JSON.stringify(form),
            });
            setNotice(isEditing ? 'Role updated.' : 'Role created.');
            setEditingName(null);
            setForm(emptyRole);
            await onRefresh();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSaving(false);
        }
    }

    async function deleteRole(role) {
        if (!window.confirm(`Delete the "${role.label}" role? Assigned team members must be moved to another role first.`)) return;
        setError('');
        setNotice('');
        try {
            await apiRequest(`/roles/${encodeURIComponent(role.name)}`, { method: 'DELETE' });
            if (editingName === role.name) {
                setEditingName(null);
                setForm(emptyRole);
            }
            setNotice('Role deleted.');
            await onRefresh();
        } catch (requestError) {
            setError(requestError.message);
        }
    }

    function togglePermission(permission) {
        setForm((current) => ({
            ...current,
            permissions: current.permissions.includes(permission)
                ? current.permissions.filter((item) => item !== permission)
                : [...current.permissions, permission],
        }));
    }

    return (
        <div className="role-management-grid">
            <section className="card role-list-card">
                <div className="card-heading"><div><span className="card-eyebrow">ACCESS DEFINITIONS</span><h2>Available roles</h2></div><button className="resource-edit-button" type="button" onClick={() => { setEditingName(null); setForm(emptyRole); }}>+ New role</button></div>
                <div className="role-definition-list">
                    {roles.map((role) => (
                        <article className="role-definition" key={role.name}>
                            <div><strong>{role.label}</strong><small>{role.name}{role.built_in ? ' · built-in' : ''}</small><p>{role.description || 'No description provided.'}</p><span>{role.permissions.length} permissions</span></div>
                            <div className="role-definition-actions">
                                <button className="resource-edit-button" type="button" disabled={role.built_in} onClick={() => editRole(role)}>Edit</button>
                                <button className="resource-edit-button page-archive-button" type="button" disabled={role.built_in} onClick={() => deleteRole(role)}>Delete</button>
                            </div>
                        </article>
                    ))}
                </div>
            </section>
            <section className="card role-editor-card">
                <div className="card-heading"><div><span className="card-eyebrow">{editingName ? 'EDIT ROLE' : 'CREATE ROLE'}</span><h2>{editingName ? 'Update role' : 'New role'}</h2></div></div>
                <form className="role-form" onSubmit={saveRole}>
                    <label htmlFor="role-name">Role ID<input id="role-name" value={form.name} minLength={2} maxLength={40} pattern="[a-z][a-z0-9_]{1,39}" onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
                    <small className="role-form-hint">Use lowercase letters, numbers, and underscores. IDs are used in API and audit records.</small>
                    <label htmlFor="role-label">Display name<input id="role-label" value={form.label} minLength={2} maxLength={60} onChange={(event) => setForm({ ...form, label: event.target.value })} required /></label>
                    <label htmlFor="role-description">Description<textarea id="role-description" value={form.description} maxLength={300} rows={3} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
                    <fieldset className="permission-options"><legend>Permissions</legend>{permissionCatalog.map((permission) => <label key={permission.id}><input type="checkbox" checked={form.permissions.includes(permission.id)} onChange={() => togglePermission(permission.id)} /><span>{permission.label}</span></label>)}</fieldset>
                    <div className="role-form-actions"><button className="button-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : editingName ? 'Save changes' : 'Create role'}</button>{editingName && <button className="resource-edit-button" type="button" onClick={() => { setEditingName(null); setForm(emptyRole); }}>Cancel</button>}</div>
                </form>
            </section>
        </div>
    );
}

function SecurityLogs({ setError }) {
    const [logs, setLogs] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        apiRequest('/logs')
            .then((result) => { setLogs(result.logs); setError(''); })
            .catch((requestError) => setError(requestError.message))
            .finally(() => setLoading(false));
    }, [setError]);

    return (
        <>
            <PageHeading eyebrow="SECURITY / AUDIT TRAIL" title="Security activity." description="A chronological record of sign-ins, content publishing, and access changes." actions={<span className="permission-badge editable">AUDIT LOGGING ACTIVE</span>} />
            <div className="welcome-strip security-notice"><div className="welcome-icon">◈</div><div><strong>Security events are recorded</strong><p>Passwords, authentication tokens, and visitor personal data are never written to these logs.</p></div></div>
            <section className="card table-card"><div className="card-heading"><div><span className="card-eyebrow">LATEST EVENTS</span><h2>Audit trail</h2></div><span className="card-period">Last 100 events</span></div>
                {loading ? <div className="chart-placeholder">Loading security events…</div> : logs.length ? <div className="table-scroll"><table><thead><tr><th>EVENT</th><th>ACTOR</th><th>DETAILS</th><th>TIME</th></tr></thead><tbody>{logs.map((log) => <tr key={log.id}><td><span className={`event-marker ${log.event.startsWith('auth.') ? 'auth' : ''}`} />{log.event.replaceAll('.', ' ')}</td><td>{log.actor_email || 'System / unknown'}</td><td className="log-details">{Object.keys(log.details || {}).length ? JSON.stringify(log.details) : '—'}</td><td>{new Date(log.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</td></tr>)}</tbody></table></div> : <div className="chart-placeholder">No security activity recorded yet.</div>}
            </section>
        </>
    );
}

function DatabaseBackups({ setError, setNotice }) {
    const [downloading, setDownloading] = useState(false);
    const [passphrase, setPassphrase] = useState('');
    const [passphraseConfirmation, setPassphraseConfirmation] = useState('');

    async function downloadBackup(event) {
        event.preventDefault();
        if (passphrase !== passphraseConfirmation) {
            setError('The backup passphrases do not match.');
            return;
        }

        setDownloading(true);
        setError('');
        setNotice('');
        try {
            const backupRequest = apiDownload('/backups/download', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ passphrase }),
            });
            setPassphrase('');
            setPassphraseConfirmation('');
            const { blob, filename } = await backupRequest;
            const objectUrl = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = objectUrl;
            link.download = filename;
            document.body.append(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
            setNotice('Encrypted database backup downloaded. Keep the passphrase separate and safe.');
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setPassphrase('');
            setPassphraseConfirmation('');
            setDownloading(false);
        }
    }

    return (
        <>
            <PageHeading eyebrow="DATABASE / BACKUP" title="Download a database backup." description="Create an on-demand SQL export from the configured PostgreSQL database." actions={<span className="permission-badge editable">SUPER ADMIN ONLY</span>} />
            <div className="welcome-strip security-notice">
                <div className="welcome-icon">!</div>
                <div>
                    <strong>This export can contain private website and administrator data.</strong>
                    <p>The SQL export is encrypted before download and the Render service does not retain a copy. Save the passphrase separately; it cannot be recovered if lost. Automatic backups and restore are not enabled.</p>
                </div>
            </div>
            <section className="card table-card">
                <div className="card-heading">
                    <div><span className="card-eyebrow">ON-DEMAND EXPORT</span><h2>Encrypted PostgreSQL backup</h2></div>
                </div>
                <form className="backup-encryption-form" onSubmit={downloadBackup}>
                    <div className="editor-fields">
                        <label className="field-wide">Backup passphrase<input type="password" autoComplete="new-password" value={passphrase} minLength={16} maxLength={256} required disabled={downloading} onChange={(event) => setPassphrase(event.target.value)} /><small>Use a unique passphrase with at least 16 characters. It is not saved by the server.</small></label>
                        <label className="field-wide">Confirm passphrase<input type="password" autoComplete="new-password" value={passphraseConfirmation} minLength={16} maxLength={256} required disabled={downloading} onChange={(event) => setPassphraseConfirmation(event.target.value)} /></label>
                    </div>
                    <button className="button-primary" type="submit" disabled={downloading}>
                        {downloading ? 'Encrypting backup…' : 'Encrypt and download backup'}
                    </button>
                </form>
                <p className="backup-hint">Only a super administrator can start an export. The request is recorded in the security log.</p>
            </section>
        </>
    );
}
