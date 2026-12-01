'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from './lib/api';

const navigation = [
    { id: 'overview', label: 'Overview', icon: '◫' },
    { id: 'content', label: 'Website content', icon: '▤' },
    { id: 'users', label: 'Team & roles', icon: '♙', roles: ['super_admin'] },
    { id: 'logs', label: 'Security logs', icon: '◈', roles: ['super_admin', 'admin'] },
];

const roleDescriptions = {
    super_admin: 'Full access, including user and role management.',
    admin: 'View analytics and security events; manage website content.',
    editor: 'View analytics and update website content.',
    viewer: 'Read-only access to analytics and content.',
};

const numberFormat = new Intl.NumberFormat('en-IN');

export default function AdminPage() {
    const [user, setUser] = useState(null);
    const [resources, setResources] = useState([]);
    const [activeSection, setActiveSection] = useState('overview');
    const [loading, setLoading] = useState(true);
    const [notice, setNotice] = useState('');
    const [error, setError] = useState('');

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
        if (!user) {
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
    }, [user?.id, user?.role]);

    const allowedNavigation = useMemo(() => {
        const items = [
            ...navigation,
            ...resources.map((resource) => ({
                id: `resource:${resource.id}`,
                label: resource.label,
                icon: '▦',
            })),
        ];
        return items.filter((item) => !item.roles || item.roles.includes(user?.role));
    }, [resources, user]);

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
                onLogin={setUser}
                notice={notice}
                error={error}
                setError={setError}
            />
        );
    }

    return (
        <main className="app-shell">
            <aside className="sidebar">
                <a className="brand" href="#" aria-label="Hanvika admin home">
                    <span className="brand-mark">H</span>
                    <span><strong>HANVIKA</strong><small>CONTROL CENTER</small></span>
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
                        <span className="profile-details"><strong>{user.email}</strong><small>{user.role.replace('_', ' ')}</small></span>
                        <span className="signout-icon" aria-hidden="true">↗</span>
                    </button>
                </div>
            </aside>

            <section className="main-area">
                <header className="topbar">
                    <div className="breadcrumbs"><span>Hanvika</span><i>/</i><strong>{allowedNavigation.find((item) => item.id === activeSection)?.label || 'Overview'}</strong></div>
                    <div className="topbar-right">
                        <span className="secure-label"><span className="status-indicator" /> SECURE ADMIN</span>
                        <span className="topbar-divider" />
                        <span className="today-label">{new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                    </div>
                </header>
                <div className="page-content">
                    {notice && <div className="toast success" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss">×</button></div>}
                    {error && <div className="toast error" role="alert">{error}<button onClick={() => setError('')} aria-label="Dismiss">×</button></div>}
                    {activeSection === 'overview' && <Overview user={user} setError={setError} />}
                    {activeSection === 'content' && <ContentManager user={user} setError={setError} setNotice={setNotice} />}
                    {activeSection === 'users' && user.role === 'super_admin' && <UserManager setError={setError} setNotice={setNotice} />}
                    {activeSection === 'logs' && ['super_admin', 'admin'].includes(user.role) && <SecurityLogs setError={setError} />}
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

function LoginScreen({ onLogin, notice, error, setError }) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [method, setMethod] = useState('password');
    const [code, setCode] = useState('');
    const [codeRequested, setCodeRequested] = useState(false);
    const [message, setMessage] = useState('');
    const [submitting, setSubmitting] = useState(false);

    async function submit(event) {
        event.preventDefault();
        setSubmitting(true);
        setError('');
        try {
            if (method === 'password') {
                const result = await apiRequest('/auth/password', {
                    method: 'POST',
                    body: JSON.stringify({ email, password }),
                });
                onLogin(result.user);
                return;
            }

            if (!codeRequested) {
                const result = await apiRequest('/auth/request-code', {
                    method: 'POST',
                    body: JSON.stringify({ email }),
                });
                setCodeRequested(true);
                setMessage(result.message);
                return;
            }

            const result = await apiRequest('/auth/verify-code', {
                method: 'POST',
                body: JSON.stringify({ email, code }),
            });
            onLogin(result.user);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSubmitting(false);
        }
    }

    async function resendCode() {
        setSubmitting(true);
        setError('');
        setMessage('');
        try {
            const result = await apiRequest('/auth/request-code', {
                method: 'POST',
                body: JSON.stringify({ email }),
            });
            setCode('');
            setMessage(result.message);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSubmitting(false);
        }
    }

    function useAnotherEmail() {
        setCodeRequested(false);
        setCode('');
        setMessage('');
        setError('');
    }

    function chooseMethod(nextMethod) {
        setMethod(nextMethod);
        setPassword('');
        setCodeRequested(false);
        setCode('');
        setMessage('');
        setError('');
    }

    return (
        <main className="login-shell">
            <div className="login-orbit orbit-a" /><div className="login-orbit orbit-b" />
            <section className="login-card">
                <a className="brand login-brand" href="#"><span className="brand-mark">H</span><span><strong>HANVIKA</strong><small>CONTROL CENTER</small></span></a>
                <div className="login-eyebrow"><span className="status-indicator" /> PRIVATE ADMINISTRATOR ACCESS</div>
                <h1>Welcome back<span>.</span></h1>
                <p className="login-description">Choose password or email-code sign-in.</p>
                {(message || notice) && <div className="form-message success" role="status">{message || notice}</div>}
                {error && <div className="form-message error" role="alert">{error}</div>}
                <div className="login-methods" aria-label="Sign-in method">
                    <button className={method === 'password' ? 'active' : ''} type="button" aria-pressed={method === 'password'} onClick={() => chooseMethod('password')} disabled={submitting}>Password</button>
                    <button className={method === 'email-code' ? 'active' : ''} type="button" aria-pressed={method === 'email-code'} onClick={() => chooseMethod('email-code')} disabled={submitting}>Email code</button>
                </div>
                <form className="login-form" onSubmit={submit}>
                    <label htmlFor="email">Email address</label>
                    <input id="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required maxLength={254} disabled={method === 'email-code' && codeRequested} />
                    {method === 'password' && (
                        <>
                            <label htmlFor="sign-in-password">Password</label>
                            <input id="sign-in-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required maxLength={128} />
                        </>
                    )}
                    {method === 'email-code' && codeRequested && (
                        <>
                            <label htmlFor="sign-in-code">Email verification code</label>
                            <input id="sign-in-code" type="text" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} required pattern="[0-9]{6}" maxLength={6} />
                            <div className="login-code-actions">
                                <button className="login-text-button" type="button" onClick={resendCode} disabled={submitting}>Resend code</button>
                                <button className="login-text-button" type="button" onClick={useAnotherEmail}>Use another email</button>
                            </div>
                        </>
                    )}
                    <button className="button-primary" type="submit" disabled={submitting}>{submitting ? (method === 'password' ? 'Signing in…' : (codeRequested ? 'Verifying code…' : 'Sending code…')) : (method === 'password' ? 'Sign in with password' : (codeRequested ? 'Verify code' : 'Send sign-in code'))} <span aria-hidden="true">→</span></button>
                </form>
                <div className="login-foot"><span>◈</span> Access is monitored and protected.</div>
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
            <div className="welcome-strip"><div className="welcome-icon">✳</div><div><strong>Your workspace is ready</strong><p>{roleDescriptions[user.role]}</p></div><span className="role-pill">{user.role.replace('_', ' ')}</span></div>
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
                <section className="card security-card"><div className="security-shield">◈</div><div><span className="card-eyebrow">ACCESS CONTROL</span><h2>Role-based permissions</h2><p>Your <strong>{user.role.replace('_', ' ')}</strong> role controls the sections and actions available to you.</p></div></section>
            </div>
        </>
    );
}

function MetricCard({ label, value, icon, tone, trend }) {
    return <article className="metric-card"><div className={`metric-icon ${tone}`}>{icon}</div><div className="metric-label">{label}</div><div className="metric-value">{value}</div><div className="metric-trend"><span>•</span> {trend}</div></article>;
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
    const canEdit = ['super_admin', 'admin', 'editor'].includes(user.role);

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
    const canEdit = ['super_admin', 'admin', 'editor'].includes(user.role);
    const tabs = [
        { id: 'site', label: 'Site details' },
        { id: 'overview', label: 'Quick links' },
        { id: 'services', label: 'Services & images' },
        { id: 'estimator', label: 'Cost estimator' },
    ];

    useEffect(() => {
        apiRequest('/content')
            .then((result) => { setContent(result.content); setError(''); })
            .catch((requestError) => setError(requestError.message))
            .finally(() => setLoading(false));
    }, [setError]);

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
            <PageHeading eyebrow="WEBSITE / CONTENT MANAGEMENT" title="Manage your website." description="Maintain business details, service content, approved illustrations, and public cost-estimator settings." actions={<span className={`permission-badge ${canEdit ? 'editable' : ''}`}>{canEdit ? 'EDIT ACCESS' : 'READ ONLY'}</span>} />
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
                <div className="save-bar"><span><span className="save-dot" /> Changes are saved to the live website.</span>{canEdit && <button className="button-primary save-button" type="submit" disabled={saving}>{saving ? 'Publishing…' : 'Save & publish'} <span>→</span></button>}</div>
            </form>
        </>
    );
}

function UserManager({ setError, setNotice }) {
    const [users, setUsers] = useState([]);
    const [form, setForm] = useState({ email: '', role: 'editor' });
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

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

    useEffect(() => { loadUsers(); }, [loadUsers]);

    async function createUser(event) {
        event.preventDefault();
        setSaving(true);
        setError('');
        setNotice('');
        try {
            await apiRequest('/users', { method: 'POST', body: JSON.stringify(form) });
            setForm({ email: '', role: 'editor' });
            setNotice('Team member created. They can sign in with a code sent to their work email.');
            await loadUsers();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSaving(false);
        }
    }

    async function updateUser(user, changes) {
        setError('');
        setNotice('');
        try {
            await apiRequest(`/users/${user.id}`, { method: 'PATCH', body: JSON.stringify(changes) });
            setNotice('Team member permissions updated.');
            await loadUsers();
        } catch (requestError) {
            setError(requestError.message);
        }
    }

    return (
        <>
            <PageHeading eyebrow="ACCESS / TEAM & ROLES" title="Manage your team." description="Create admin accounts and assign the minimum access each person needs." />
            <div className="dashboard-grid user-grid">
                <section className="card user-create-card"><div className="card-heading"><div><span className="card-eyebrow">INVITE A TEAM MEMBER</span><h2>Create account</h2></div><span className="mini-arrow">♙</span></div>
                    <form className="user-create-form" onSubmit={createUser}>
                        <label htmlFor="new-email">Work email</label><input id="new-email" type="email" value={form.email} maxLength={254} onChange={(event) => setForm({ ...form, email: event.target.value })} required />
                        <label htmlFor="new-role">Access role</label><select id="new-role" value={form.role} onChange={(event) => setForm({ ...form, role: event.target.value })}>{['admin', 'editor', 'viewer'].map((role) => <option key={role} value={role}>{role.replace('_', ' ')}</option>)}</select>
                        <p className="role-help">{roleDescriptions[form.role]}</p>
                        <button className="button-primary" disabled={saving}>{saving ? 'Creating account…' : 'Create team account'} <span>→</span></button>
                    </form>
                </section>
                <section className="card role-guide"><span className="card-eyebrow">ROLE PERMISSIONS</span><h2>Right access for the right people.</h2>{['super_admin', 'admin', 'editor', 'viewer'].map((role) => <div className="role-guide-row" key={role}><span className={`role-dot ${role}`} /><strong>{role.replace('_', ' ')}</strong><span>{roleDescriptions[role]}</span></div>)}</section>
            </div>
            <section className="card table-card"><div className="card-heading"><div><span className="card-eyebrow">AUTHORIZED ACCOUNTS</span><h2>Team members</h2></div><span className="card-period">{users.length} accounts</span></div>
                {loading ? <div className="chart-placeholder">Loading team…</div> : <div className="table-scroll"><table><thead><tr><th>ACCOUNT</th><th>ROLE</th><th>STATUS</th><th>ACCESS ACTION</th></tr></thead><tbody>{users.map((user) => <tr key={user.id}><td><span className="table-avatar">{user.email.slice(0, 1).toUpperCase()}</span>{user.email}</td><td><span className={`role-pill small ${user.role}`}>{user.role.replace('_', ' ')}</span></td><td><span className={`account-status ${user.active ? '' : 'inactive'}`}><i />{user.active ? 'Active' : 'Disabled'}</span></td><td><select aria-label={`Change role or status for ${user.email}`} value={user.active ? user.role : 'disabled'} onChange={(event) => { const value = event.target.value; if (value === 'disabled') updateUser(user, { active: false }); else updateUser(user, { active: true, role: value }); }}><option value="disabled">Disable account</option>{['super_admin', 'admin', 'editor', 'viewer'].map((role) => <option key={role} value={role}>{role.replace('_', ' ')}</option>)}</select></td></tr>)}</tbody></table></div>}
            </section>
        </>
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
