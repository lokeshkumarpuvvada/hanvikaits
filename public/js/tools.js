(() => {
    const configElement = document.getElementById('tools-page-config');
    if (!configElement) return;
    const toolsPageConfig = JSON.parse(configElement.dataset.toolsConfig);
    const tools = toolsPageConfig.tools;
    const customCards = toolsPageConfig.customCards;
    const illustrations = {
        ip: '<circle cx="32" cy="32" r="20"/><path d="M12 32h40M32 12c8 8 8 32 0 40M32 12c-8 8-8 32 0 40"/><circle cx="62" cy="20" r="5"/><path d="M52 22l5-1M62 25v8"/>',
        speed: '<path d="M12 46a22 22 0 1 1 40 0"/><path d="M32 35l13-14M17 37h5M42 37h5M32 15v5"/><circle cx="32" cy="35" r="3"/>',
        website: '<rect x="10" y="12" width="44" height="36" rx="5"/><path d="M10 22h44M17 17h1M22 17h1M28 17h1M19 38l7-7 6 5 7-8 7 10"/>',
        ssl: '<path d="M32 9 50 16v13c0 12-7 21-18 27-11-6-18-15-18-27V16z"/><path d="m23 32 6 6 13-14"/>',
        dns: '<circle cx="32" cy="17" r="6"/><circle cx="16" cy="45" r="6"/><circle cx="48" cy="45" r="6"/><path d="M29 22 19 40M35 22l10 18M22 45h20"/>',
        'port-reference': '<path d="M13 21h34M13 21l8-8M13 21l8 8M51 43H17M51 43l-8-8M51 43l-8 8"/><circle cx="32" cy="32" r="7"/>',
        subnet: '<rect x="26" y="10" width="12" height="10" rx="2"/><rect x="10" y="42" width="12" height="10" rx="2"/><rect x="26" y="42" width="12" height="10" rx="2"/><rect x="42" y="42" width="12" height="10" rx="2"/><path d="M32 20v12M16 32h32M16 32v10M32 32v10M48 32v10"/>',
        headers: '<path d="M12 17h40M12 27h30M12 37h40M12 47h25"/><path d="m45 24 7 3-7 3M37 34l7 3-7 3"/>',
        mac: '<rect x="17" y="17" width="30" height="30" rx="5"/><path d="M23 23h18v18H23zM25 10v7M32 10v7M39 10v7M25 47v7M32 47v7M39 47v7M10 25h7M10 32h7M10 39h7M47 25h7M47 32h7M47 39h7"/>',
        password: '<circle cx="23" cy="30" r="11"/><path d="m31 38 18 18 5-5-4-4 4-4-7-7M19 30h1"/>',
        leak: '<path d="M32 9 50 16v13c0 12-7 21-18 27-11-6-18-15-18-27V16z"/><path d="M24 28h16M24 35h12M24 42h7"/>',
        hash: '<path d="m24 16-12 16 12 16M40 16l12 16-12 16M36 12l-8 40"/>',
        qr: '<path d="M12 12h16v16H12zM36 12h16v16H36zM12 36h16v16H12z"/><path d="M17 17h6v6h-6zM41 17h6v6h-6zM17 41h6v6h-6zM36 36h6v6h-6zM46 36h6v6h-6zM36 46h6v6h-6zM47 47h5"/>',
        shorten: '<path d="M25 39 20 44a10 10 0 0 1-14-14l10-10a10 10 0 0 1 14 0M39 25l5-5a10 10 0 0 1 14 14L48 44a10 10 0 0 1-14 0M22 34h20"/>',
        json: '<path d="M24 15h-4a5 5 0 0 0-5 5v6a6 6 0 0 1-5 6 6 6 0 0 1 5 6v6a5 5 0 0 0 5 5h4M40 15h4a5 5 0 0 1 5 5v6a6 6 0 0 0 5 6 6 6 0 0 0-5 6v6a5 5 0 0 1-5 5h-4"/>',
        base64: '<rect x="12" y="16" width="40" height="32" rx="5"/><path d="M20 26h8M20 34h8M20 42h8M35 26h10M35 34h10M35 42h10"/>',
        image: '<rect x="10" y="12" width="44" height="40" rx="5"/><circle cx="23" cy="25" r="4"/><path d="m13 46 13-13 8 7 8-9 10 14"/>',
        words: '<path d="M15 17h34M15 26h28M15 35h34M15 44h22"/><path d="m44 40 5 5 7-9"/>',
        uuid: '<path d="M32 9v46M9 32h46M16 16l32 32M48 16 16 48"/><circle cx="32" cy="32" r="7"/>',
        timestamp: '<circle cx="32" cy="32" r="22"/><path d="M32 18v15l11 6M25 7h14"/>',
    };
    const categoryNames = toolsPageConfig.categoryNames;
    const SPEED_GAUGE_MAX_MBPS = 1000;
    const SPEED_GAUGE_PATH_LENGTH = 300;
    const speedGaugeScaleMarks = [
        { value: 0, label: '0', labelRadius: 68 },
        { value: 5, label: '5', labelRadius: 64 },
        { value: 10, label: '10', labelRadius: 68 },
        { value: 20, label: '20', labelRadius: 74 },
        { value: 30, label: '30', labelRadius: 82 },
        { value: 50, label: '50', labelRadius: 68 },
        { value: 100, label: '100', labelRadius: 68 },
        { value: 250, label: '250', labelRadius: 68 },
        { value: 500, label: '500', labelRadius: 76 },
        { value: 750, label: '750', labelRadius: 80 },
        { value: SPEED_GAUGE_MAX_MBPS, label: '1k', labelRadius: 60 },
    ];
    const speedGaugeProgress = (speedMbps) => (
        Number.isFinite(speedMbps) && speedMbps > 0
            ? Math.min(1, Math.log10(speedMbps + 1) / Math.log10(SPEED_GAUGE_MAX_MBPS + 1))
            : 0
    );
    const speedGaugeScaleMarkup = () => speedGaugeScaleMarks.map(({ value, label, labelRadius }) => {
        const progress = speedGaugeProgress(value);
        const angle = Math.PI * (1 - progress);
        const pointAt = (radius) => ({
            x: (120 + radius * Math.cos(angle)).toFixed(1),
            y: (125 - radius * Math.sin(angle)).toFixed(1),
        });
        const inner = pointAt(88);
        const outer = pointAt(102);
        const labelPoint = pointAt(labelRadius);
        return `<path class="speed-test-gauge-tick" d="M ${inner.x} ${inner.y} L ${outer.x} ${outer.y}"></path><text class="speed-test-gauge-label" x="${labelPoint.x}" y="${labelPoint.y}">${label}</text>`;
    }).join('');
    const speedChartGridMarkup = () => {
        const xTicks = [0, 2, 4, 6, 8, 10];
        const yTicks = [0, 0.25, 0.5, 0.75, 1];
        return [
            ...yTicks.map((fraction) => {
                const y = 16 + (1 - fraction) * 136;
                const initialLabel = fraction === 0 ? '0' : fraction.toFixed(1);
                return `<line class="speed-test-chart-grid-line" x1="48" x2="630" y1="${y}" y2="${y}"></line><text class="speed-test-chart-axis-label" x="42" y="${y + 3}" text-anchor="end" data-chart-y="${fraction}">${initialLabel}</text>`;
            }),
            ...xTicks.map((seconds) => {
                const x = 48 + seconds / 10 * 582;
                return `<line class="speed-test-chart-grid-line speed-test-chart-grid-line--vertical" x1="${x}" x2="${x}" y1="16" y2="152"></line><text class="speed-test-chart-axis-label" x="${x}" y="174" text-anchor="middle">${seconds}s</text>`;
            }),
        ].join('');
    };
    const grid = document.getElementById('tools-grid');
    const dialog = document.getElementById('tool-dialog');
    const content = document.getElementById('tool-dialog-content');
    const search = document.getElementById('tools-search');
    const count = document.getElementById('tools-count');
    const empty = document.getElementById('tools-empty');
    if (!grid || !dialog || !content || !search || !count || !empty) return;

    let activeCategory = 'all';
    const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    })[character]);
    const cardMarkup = (tool) => {
        const isCustom = Boolean(tool.url);
        const artwork = illustrations[tool.id] || '<path d="M18 32h28M32 18v28"/>';
        const categoryLabel = tool.extra ? 'Extra utility' : categoryNames[tool.category];
        const actionMarkup = isCustom
            ? `<a class="tool-card-open" href="${escapeHtml(tool.url)}" target="_blank" rel="noopener noreferrer">Open resource <span aria-hidden="true">↗</span></a>`
            : '<button class="tool-card-open" type="button" data-tool-id="' + escapeHtml(tool.id) + '">Open tool</button>';
        return `
            <article class="tool-card" data-tool-card-id="${escapeHtml(tool.id)}">
                <span class="tool-card-art" aria-hidden="true"><svg viewBox="0 0 64 64">${artwork}</svg></span>
                <strong>${escapeHtml(tool.title)}</strong>
                <small>${escapeHtml(tool.description)}</small>
                <span class="tool-card-category">${escapeHtml(categoryLabel)}</span>
                <details class="tool-card-details">
                    <summary>More information</summary>
                    <p>${escapeHtml(tool.details || 'This custom card links to an external tool. It does not add new functionality to this website.')}</p>
                </details>
                ${actionMarkup}
            </article>`;
    };

    function renderTools() {
        const query = search.value.trim().toLowerCase();
        const visibleTools = [
            ...tools.filter((tool) => tool.visible !== false),
            ...customCards.filter((tool) => tool.visible).map((tool) => ({ ...tool, extra: false })),
        ];
        const filtered = visibleTools.filter((tool) => (
            (activeCategory === 'all' || tool.category === activeCategory)
            && `${tool.title} ${tool.description} ${tool.details || ''}`.toLowerCase().includes(query)
        ));
        grid.innerHTML = filtered.map(cardMarkup).join('');
        count.textContent = `${filtered.length} ${filtered.length === 1 ? 'tool' : 'tools'}`;
        empty.hidden = filtered.length !== 0;
    }

    function resultMarkup() {
        return `<div class="tool-result" id="tool-result" hidden>
            <div class="tool-result-heading"><span>Result</span><button class="tool-copy" type="button" data-copy-result>Copy result</button></div>
            <pre id="tool-result-text" aria-live="polite"></pre>
            <div id="tool-result-extra"></div>
        </div>
        <p class="tool-status" id="tool-status" role="status" aria-live="polite"></p>`;
    }

    function controlsFor(tool) {
        const runButton = (label = 'Run tool') => `<button class="tool-action" type="submit" data-tool-run>${label}</button>`;
        switch (tool.id) {
            case 'ip':
                return `<p class="tool-note">Your IP and approximate location are requested from ipwho.is. That service receives your request.</p>${runButton('Find my IP')}`;
            case 'speed':
                return `<section class="speed-test-panel" aria-label="Internet speed test">
                    <div class="speed-test-server-bar"><span>HANVIKA SPEED TEST</span><span>Test server <strong id="speedtest-server">Cloudflare edge · automatic routing</strong></span></div>
                    <div class="speed-test-primary-metrics" aria-label="Primary test results">
                        <div class="speed-test-metric"><span>IDLE PING</span><strong id="speedtest-ping">--</strong><small>ms</small></div>
                        <div class="speed-test-metric"><span>DOWNLOAD</span><strong id="speedtest-download">--</strong><small>Mbps</small></div>
                        <div class="speed-test-metric"><span>UPLOAD</span><strong id="speedtest-upload">--</strong><small>Mbps</small></div>
                        <button class="tool-action speed-test-go" type="submit" data-tool-run>GO</button>
                    </div>
                    <div class="speed-test-visuals">
                        <div class="speed-test-gauge" aria-live="polite">
                            <svg viewBox="0 0 240 145" role="img" aria-label="Internet speed gauge with logarithmic ticks at 0, 5, 10, 20, 30, 50, 100, 250, 500, 750, and 1000 Mbps">
                                <defs>
                                    <linearGradient id="speedtest-gauge-gradient" x1="0" y1="0" x2="1" y2="0">
                                        <stop offset="0" stop-color="#56f0da"></stop>
                                        <stop offset="1" stop-color="#0bb9f4"></stop>
                                    </linearGradient>
                                </defs>
                                <path class="speed-test-gauge-track" pathLength="${SPEED_GAUGE_PATH_LENGTH}" d="M 28 125 A 92 92 0 0 1 212 125"></path>
                                <path class="speed-test-gauge-value" id="speedtest-gauge-value" pathLength="${SPEED_GAUGE_PATH_LENGTH}" d="M 28 125 A 92 92 0 0 1 212 125" stroke-dasharray="0 ${SPEED_GAUGE_PATH_LENGTH}"></path>
                                <g class="speed-test-gauge-scale" aria-hidden="true">${speedGaugeScaleMarkup()}</g>
                                <g class="speed-test-gauge-needle" id="speedtest-gauge-needle" transform="rotate(0 120 125)" aria-hidden="true">
                                    <path d="M 120 125 L 55 125"></path>
                                    <circle cx="120" cy="125" r="4.5"></circle>
                                </g>
                            </svg>
                            <div class="speed-test-gauge-reading">
                                <span id="speedtest-phase">Ready</span>
                                <strong id="speedtest-reading">--</strong>
                                <small>Mbps</small>
                            </div>
                        </div>
                        <section class="speed-test-chart" aria-label="Speed over time">
                            <div class="speed-test-chart-heading">
                                <strong>Speed over time</strong>
                                <span id="speedtest-chart-phase">Waiting for test</span>
                            </div>
                            <div class="speed-test-chart-legend" aria-hidden="true">
                                <span><i class="speed-test-chart-key speed-test-chart-key--download"></i>Download</span>
                                <span><i class="speed-test-chart-key speed-test-chart-key--upload"></i>Upload</span>
                            </div>
                            <svg id="speedtest-chart" viewBox="0 0 640 184" role="img" aria-label="Download and upload throughput in megabits per second over each 10-second test">
                                <text class="speed-test-chart-axis-label" x="48" y="12">Mbps</text>
                                <g class="speed-test-chart-grid" aria-hidden="true">${speedChartGridMarkup()}</g>
                                <path class="speed-test-chart-area speed-test-chart-area--download" id="speedtest-download-area"></path>
                                <path class="speed-test-chart-area speed-test-chart-area--upload" id="speedtest-upload-area"></path>
                                <path class="speed-test-chart-line speed-test-chart-line--download" id="speedtest-download-line"></path>
                                <path class="speed-test-chart-line speed-test-chart-line--upload" id="speedtest-upload-line"></path>
                            </svg>
                        </section>
                    </div>
                    <div class="speed-test-secondary-metrics" aria-label="Additional test results">
                        <div class="speed-test-metric"><span>DOWNLOAD RTT</span><strong id="speedtest-download-latency">--</strong><small>ms under load</small></div>
                        <div class="speed-test-metric"><span>UPLOAD RTT</span><strong id="speedtest-upload-latency">--</strong><small>ms under load</small></div>
                        <div class="speed-test-metric"><span>JITTER</span><strong id="speedtest-jitter">--</strong><small>ms</small></div>
                        <div class="speed-test-metric"><span>HTTP PROBE LOSS</span><strong id="speedtest-probe-loss">--</strong><small>HTTP only, not IP packet loss</small></div>
                        <div class="speed-test-rating" aria-live="polite"><span>CONNECTION RATING</span><strong id="speedtest-rating">Not rated</strong><small id="speedtest-rating-note">Run the test for an estimate</small></div>
                    </div>
                    <div class="speed-test-info-row" aria-label="Network details">
                        <div class="speed-test-info"><span>PUBLIC IP</span><strong id="speedtest-ip">After test</strong></div>
                        <div class="speed-test-info"><span>ISP / PROVIDER</span><strong id="speedtest-isp">Lookup off</strong></div>
                        <div class="speed-test-info"><span>APPROX. LOCATION</span><strong id="speedtest-location">Lookup off</strong></div>
                        <div class="speed-test-info"><span>CLOUDFLARE EDGE PoP</span><strong id="speedtest-edge">Not exposed</strong></div>
                    </div>
                    <div class="speed-test-options">
                        <label class="tool-checkbox"><input name="lookupIsp" type="checkbox"> ISP / location lookup (sends IP to ipwho.is)</label>
                        <div class="speed-test-plan-copy">
                            <details class="speed-test-plan">
                                <summary>Compare with my ISP plan</summary>
                                <div class="speed-test-plan-fields">
                                    <label>Plan download (Mbps)<input name="planDownload" type="number" min="1" max="100000" placeholder="e.g. 100"></label>
                                    <label>Plan upload (Mbps)<input name="planUpload" type="number" min="1" max="100000" placeholder="e.g. 40"></label>
                                </div>
                            </details>
                            <button class="tool-copy speed-test-copy" type="button" data-copy-result data-speedtest-copy aria-label="Copy full report" title="Copy full report" disabled>Copy</button>
                            <a class="tool-copy speed-test-download" href="https://github.com/lokeshkumarpuvvada/hanvikaits/releases/latest" target="_blank" rel="noopener noreferrer">Desktop Website (legacy)</a>
                        </div>
                        <p class="tool-note">10s each way · ~250 MB at 100 Mbps; unmetered internet recommended.</p>
                        <details class="speed-test-disclosure">
                            <summary>Server and privacy details</summary>
                            <p>Cloudflare automatically routes to an edge; there are no independently selectable city/ISP servers here. Cloudflare sees your public IP during the test. Enabling ISP lookup also shares it with ipwho.is.</p>
                        </details>
                    </div>
                </section>`;
            case 'website':
                return `<label>Same-origin URL<input name="url" type="url" value="${location.origin}/healthz" required></label><p class="tool-note">For safety and browser privacy, this checker only requests pages on this website. It does not proxy requests to other hosts.</p>${runButton('Check website')}`;
            case 'ssl':
                return `<label>Website URL<input name="url" type="url" value="${location.origin}" required></label><p class="tool-note">Browsers do not expose certificate issuer or expiry to page scripts. This checks HTTPS reachability for this website only.</p>${runButton('Check HTTPS')}`;
            case 'dns':
                return `<label>Domain<input name="domain" type="text" placeholder="example.com" autocomplete="off" required maxlength="253"></label><p class="tool-note">DNS requests go to Cloudflare DNS over HTTPS. WHOIS opens ICANN Lookup in a new tab.</p>${runButton('Look up DNS')}`;
            case 'port-reference':
                return `<label>Filter by port, protocol, or service<input name="portFilter" type="search" placeholder="Try 443, TCP, or HTTPS" autocomplete="off"></label><div class="port-reference-list" id="port-reference-list" aria-live="polite"></div>`;
            case 'subnet':
                return `<div class="tool-form-row"><label>IPv4 address<input name="ip" type="text" placeholder="192.168.1.25" required></label><label>CIDR prefix<input name="prefix" type="number" min="0" max="32" value="24" required></label></div>${runButton('Calculate subnet')}`;
            case 'headers':
                return `<label>Same-origin URL<input name="url" type="url" value="${location.origin}/healthz" required></label><p class="tool-note">Browser security only permits inspecting headers from this website here.</p>${runButton('Inspect response')}`;
            case 'mac':
                return `<label>MAC address<input name="mac" type="text" placeholder="00:1A:2B:3C:4D:5E" required maxlength="17"></label><p class="tool-note">The MAC address is sent to api.macvendors.com for a vendor lookup.</p>${runButton('Find vendor')}`;
            case 'password':
                return `<div class="tool-form-row"><label>Length<input name="length" type="number" min="8" max="128" value="20" required></label></div>
                    <label><span><input name="upper" type="checkbox" checked> Include uppercase letters</span></label>
                    <label><span><input name="numbers" type="checkbox" checked> Include numbers</span></label>
                    <label><span><input name="symbols" type="checkbox" checked> Include symbols</span></label>${runButton('Generate password')}`;
            case 'leak':
                return `<label>Password<input name="password" type="password" autocomplete="new-password" required maxlength="256"></label><p class="tool-note">Leak check uses the Have I Been Pwned k-anonymity API: only the first 5 characters of a SHA-1 hash are sent, never the password or full hash.</p><div id="password-strength" class="tool-status" aria-live="polite"></div>${runButton('Check strength & leaks')}`;
            case 'hash':
                return `<label>Text to hash<textarea name="text" maxlength="8192" required placeholder="Enter text (up to 8 KB)"></textarea></label>${runButton('Generate hashes')}`;
            case 'qr':
                return `<label>Content type<select name="qrType"><option value="text">Text or URL</option><option value="wifi">Wi-Fi network</option></select></label>
                    <label class="qr-text-input">Text or URL<input name="text" type="text" maxlength="1500" placeholder="https://example.com" required></label>
                    <div class="qr-wifi-input" hidden><label>Network name<input name="ssid" type="text" maxlength="128"></label><label>Password<input name="wifiPassword" type="password" maxlength="128"></label><label>Security<select name="wifiSecurity"><option value="WPA">WPA / WPA2</option><option value="WEP">WEP</option><option value="">No password</option></select></label></div>
                    <p class="tool-note">QR generation uses api.qrserver.com; content you enter is sent to that service. Do not enter sensitive Wi-Fi credentials.</p>${runButton('Generate QR code')}`;
            case 'shorten':
                return `<label>Long URL<input name="url" type="url" placeholder="https://example.com/page" required maxlength="2000"></label><p class="tool-note">The URL is sent to is.gd to create a short link.</p>${runButton('Shorten URL')}`;
            case 'json':
                return `<label>JSON input<textarea name="text" required placeholder='{"name":"Hanvika"}'></textarea></label><label>Action<select name="action"><option value="pretty">Format / validate</option><option value="minify">Minify</option></select></label>${runButton('Process JSON')}`;
            case 'base64':
                return `<label>Text<input name="text" type="text" required placeholder="Enter UTF-8 text"></label><label>Action<select name="action"><option value="encode">Encode</option><option value="decode">Decode</option></select></label>${runButton('Convert')}`;
            case 'image':
                return `<label>Choose an image<input name="image" type="file" accept="image/jpeg,image/png,image/webp" required></label><div class="tool-form-row"><label>Max width (px)<input name="width" type="number" min="64" max="4000" value="1600"></label><label>JPEG quality<input name="quality" type="range" min="35" max="95" value="80"></label></div><p class="tool-note">Images are processed locally in your browser and are not uploaded.</p>${runButton('Compress & resize')}`;
            case 'words':
                return `<label>Text<textarea name="text" placeholder="Paste or type text here..."></textarea></label><p class="tool-note" id="word-live-count" aria-live="polite">Start typing to see counts.</p>`;
            case 'uuid':
                return `${runButton('Generate UUID')}`;
            case 'timestamp':
                return `<label>Unix timestamp (seconds or milliseconds) or ISO date<input name="value" type="text" placeholder="1735689600 or 2025-01-01T00:00:00Z" required></label>${runButton('Convert date/time')}`;
            default:
                return `<p class="tool-note">This tool is unavailable.</p>`;
        }
    }

    function openTool(tool) {
        document.getElementById('tool-dialog-title').textContent = tool.title;
        document.getElementById('tool-dialog-category').textContent = tool.disabled
            ? 'Not available'
            : (tool.extra ? 'Extra utility' : categoryNames[tool.category]);
        const isSpeedTest = tool.id === 'speed';
        content.classList.toggle('tool-dialog-content--speed', isSpeedTest);
        content.innerHTML = `${isSpeedTest ? '' : '<section class="tool-intro"><p class="tool-intro-summary"></p><p class="tool-intro-details"></p></section>'}
            <form data-tool-form data-tool-id="${tool.id}">${controlsFor(tool)}</form>${resultMarkup()}`;
        if (!isSpeedTest) {
            content.querySelector('.tool-intro-summary').textContent = tool.description;
            content.querySelector('.tool-intro-details').textContent = tool.details;
        }
        dialog.showModal();
        content.querySelector('[name="text"]')?.focus();
        const qrType = content.querySelector('[name="qrType"]');
        if (qrType) qrType.addEventListener('change', updateQrFields);
        const passwordInput = content.querySelector('[name="password"]');
        if (tool.id === 'leak' && passwordInput) {
            passwordInput.addEventListener('input', () => {
                const strength = passwordStrength(passwordInput.value);
                content.querySelector('#password-strength').textContent = strength.message;
            });
        }
        if (tool.id === 'words') {
            const text = content.querySelector('[name="text"]');
            text.addEventListener('input', () => {
                const stats = wordStats(text.value);
                content.querySelector('#word-live-count').textContent = stats;
                showResult(stats);
            });
            text.focus();
        }
        if (tool.id === 'port-reference') {
            const filter = content.querySelector('[name="portFilter"]');
            filter.addEventListener('input', () => renderPortReference(filter.value));
            renderPortReference('');
        }
    }

    function updateQrFields() {
        const isWifi = content.querySelector('[name="qrType"]').value === 'wifi';
        content.querySelector('.qr-text-input').hidden = isWifi;
        content.querySelector('.qr-wifi-input').hidden = !isWifi;
        content.querySelector('[name="text"]').required = !isWifi;
        content.querySelector('[name="ssid"]').required = isWifi;
    }

    function showResult(text) {
        const result = content.querySelector('#tool-result');
        result.hidden = false;
        content.querySelector('#tool-result-text').textContent = text;
        content.querySelector('#tool-result-extra').replaceChildren();
    }

    function setStatus(message) {
        content.querySelector('#tool-status').textContent = message;
    }

    function updateSpeedTest(form, phase, values = {}) {
        const setMetric = (id, value, digits = 1) => {
            const element = form.querySelector(`#${id}`);
            if (element && value !== undefined) element.textContent = value === null ? '--' : Number(value).toFixed(digits);
        };
        const setText = (id, value) => {
            const element = form.querySelector(`#${id}`);
            if (element && value !== undefined) element.textContent = value;
        };
        const phaseElement = form.querySelector('#speedtest-phase');
        if (phaseElement) phaseElement.textContent = phase;
        const chartPhaseElement = form.querySelector('#speedtest-chart-phase');
        if (chartPhaseElement) chartPhaseElement.textContent = phase;
        if (values.current !== undefined) {
            const reading = form.querySelector('#speedtest-reading');
            const gauge = form.querySelector('#speedtest-gauge-value');
            const needle = form.querySelector('#speedtest-gauge-needle');
            const currentSpeed = Number(values.current);
            const hasCurrentSpeed = values.current !== null && Number.isFinite(currentSpeed) && currentSpeed >= 0;
            const progress = hasCurrentSpeed ? speedGaugeProgress(currentSpeed) : 0;
            if (reading) reading.textContent = hasCurrentSpeed ? currentSpeed.toFixed(1) : '--';
            if (gauge) {
                gauge.setAttribute('stroke-dasharray', `${(progress * SPEED_GAUGE_PATH_LENGTH).toFixed(1)} ${SPEED_GAUGE_PATH_LENGTH}`);
            }
            if (needle) needle.setAttribute('transform', `rotate(${(progress * 180).toFixed(1)} 120 125)`);
        }
        setMetric('speedtest-download', values.download, 2);
        setMetric('speedtest-upload', values.upload, 2);
        setMetric('speedtest-ping', values.ping, 0);
        setMetric('speedtest-download-latency', values.downloadLatency, 0);
        setMetric('speedtest-upload-latency', values.uploadLatency, 0);
        setMetric('speedtest-jitter', values.jitter, 0);
        setMetric('speedtest-probe-loss', values.probeLoss, 1);
        setText('speedtest-ip', values.ip);
        setText('speedtest-isp', values.isp);
        setText('speedtest-location', values.location);
        setText('speedtest-edge', values.edge);
        setText('speedtest-server', values.server);
        if (values.rating) {
            setText('speedtest-rating', values.rating.label);
            setText('speedtest-rating-note', values.rating.note);
        }
    }

    function renderSpeedTestChart(form, downloadSamples, uploadSamples) {
        const allSamples = [...downloadSamples, ...uploadSamples]
            .filter((sample) => Number.isFinite(sample.mbps) && sample.mbps >= 0);
        const targetMaximum = Math.max(1, ...allSamples.map((sample) => sample.mbps * 1.1));
        const magnitude = 10 ** Math.floor(Math.log10(targetMaximum));
        const normalized = targetMaximum / magnitude;
        const chartMaximum = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
        const chartGrid = form.querySelector('.speed-test-chart-grid');
        chartGrid.querySelectorAll('[data-chart-y]').forEach((label) => {
            const value = chartMaximum * Number(label.dataset.chartY);
            label.textContent = value === 0 ? '0' : value >= 10 ? value.toFixed(0) : value.toFixed(1);
        });

        const linePath = (samples) => samples.map((sample, index) => {
            const x = 48 + Math.min(10, Math.max(0, sample.seconds)) / 10 * 582;
            const y = 152 - Math.min(1, sample.mbps / chartMaximum) * 136;
            return `${index === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
        }).join(' ');
        const areaPath = (samples) => {
            if (samples.length < 2) return '';
            const points = linePath(samples).replace(/^M /, 'L ');
            const firstX = (48 + Math.min(10, Math.max(0, samples[0].seconds)) / 10 * 582).toFixed(1);
            const lastX = (48 + Math.min(10, Math.max(0, samples[samples.length - 1].seconds)) / 10 * 582).toFixed(1);
            return `M ${firstX} 152 ${points} L ${lastX} 152 Z`;
        };
        [
            ['speedtest-download-line', linePath(downloadSamples)],
            ['speedtest-upload-line', linePath(uploadSamples)],
            ['speedtest-download-area', areaPath(downloadSamples)],
            ['speedtest-upload-area', areaPath(uploadSamples)],
        ].forEach(([id, path]) => {
            form.querySelector(`#${id}`).setAttribute('d', path);
        });
    }

    function recordSpeedChartSample(samples, progress, bytes, seconds) {
        const elapsed = seconds - progress.seconds;
        if (!Number.isFinite(bytes) || !Number.isFinite(seconds) || elapsed < 0.2) return;
        const speed = (bytes - progress.bytes) * 8 / elapsed / 1_000_000;
        if (!Number.isFinite(speed) || speed < 0) return;
        samples.push({ seconds: Math.min(10, seconds), mbps: speed });
        progress.bytes = bytes;
        progress.seconds = seconds;
    }

    function passwordStrength(password) {
        if (!password) return { message: 'Enter a password to estimate strength.', score: 0 };
        let pool = 0;
        if (/[a-z]/.test(password)) pool += 26;
        if (/[A-Z]/.test(password)) pool += 26;
        if (/\d/.test(password)) pool += 10;
        if (/[^A-Za-z0-9]/.test(password)) pool += 33;
        const entropy = password.length * Math.log2(Math.max(pool, 1));
        const score = entropy < 40 ? 1 : entropy < 60 ? 2 : entropy < 80 ? 3 : 4;
        const labels = ['Very weak', 'Weak', 'Fair', 'Strong', 'Very strong'];
        return { message: `${labels[score]} — approximately ${Math.round(entropy)} bits of character-pool entropy.`, score };
    }

    function wordStats(text) {
        const words = text.trim() ? text.trim().split(/\s+/u) : [];
        const sentences = text.trim() ? (text.trim().match(/[^.!?]+[.!?]*/gu) || []).filter((part) => part.trim()).length : 0;
        const characters = Array.from(text).length;
        return `${words.length} words · ${characters} characters · ${sentences} sentences · about ${Math.ceil(words.length / 200)} min reading`;
    }

    function renderPortReference(query) {
        const ports = [
            { port: '20–21', protocol: 'TCP', service: 'FTP', purpose: 'Legacy file transfer; avoid exposing without a secure configuration.' },
            { port: '22', protocol: 'TCP', service: 'SSH', purpose: 'Secure remote shell and file transfer.' },
            { port: '25', protocol: 'TCP', service: 'SMTP', purpose: 'Mail server transfer between mail systems.' },
            { port: '53', protocol: 'TCP/UDP', service: 'DNS', purpose: 'Domain name lookups and DNS zone transfers.' },
            { port: '80', protocol: 'TCP', service: 'HTTP', purpose: 'Unencrypted web traffic; commonly redirected to HTTPS.' },
            { port: '110', protocol: 'TCP', service: 'POP3', purpose: 'Legacy email retrieval.' },
            { port: '143', protocol: 'TCP', service: 'IMAP', purpose: 'Email access and mailbox synchronization.' },
            { port: '443', protocol: 'TCP', service: 'HTTPS', purpose: 'Encrypted web traffic.' },
            { port: '465', protocol: 'TCP', service: 'SMTPS', purpose: 'SMTP over implicit TLS.' },
            { port: '587', protocol: 'TCP', service: 'SMTP submission', purpose: 'Authenticated email submission, typically with STARTTLS.' },
            { port: '993', protocol: 'TCP', service: 'IMAPS', purpose: 'IMAP over TLS.' },
            { port: '995', protocol: 'TCP', service: 'POP3S', purpose: 'POP3 over TLS.' },
            { port: '3306', protocol: 'TCP', service: 'MySQL', purpose: 'MySQL database connections; normally keep private.' },
            { port: '5432', protocol: 'TCP', service: 'PostgreSQL', purpose: 'PostgreSQL database connections; normally keep private.' },
            { port: '6379', protocol: 'TCP', service: 'Redis', purpose: 'Redis service; do not expose publicly without a secure design.' },
            { port: '8080', protocol: 'TCP', service: 'HTTP alternate', purpose: 'Common alternate web/application port.' },
        ];
        const normalizedQuery = query.trim().toLowerCase();
        const matches = ports.filter((entry) => (
            `${entry.port} ${entry.protocol} ${entry.service} ${entry.purpose}`.toLowerCase().includes(normalizedQuery)
        ));
        const visibleMatches = matches.slice(0, 2);
        const list = content.querySelector('#port-reference-list');
        list.replaceChildren();
        visibleMatches.forEach((entry) => {
            const row = document.createElement('article');
            row.className = 'port-reference-row';
            const heading = document.createElement('div');
            heading.className = 'port-reference-heading';
            const port = document.createElement('strong');
            port.textContent = entry.port;
            const service = document.createElement('span');
            service.textContent = `${entry.service} · ${entry.protocol}`;
            const description = document.createElement('p');
            description.textContent = entry.purpose;
            heading.append(port, service);
            row.append(heading, description);
            list.append(row);
        });
        if (!matches.length) {
            const emptyMessage = document.createElement('p');
            emptyMessage.className = 'tool-note';
            emptyMessage.textContent = 'No common ports match that search.';
            list.append(emptyMessage);
        } else if (matches.length > visibleMatches.length) {
            const moreMessage = document.createElement('p');
            moreMessage.className = 'tool-note';
            moreMessage.textContent = `Showing 2 of ${matches.length} matches. Refine the search to narrow the results.`;
            list.append(moreMessage);
        }
    }

    async function fetchTimed(url, options = {}, timeoutMs = 12000) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), timeoutMs);
        try {
            return await fetch(url, { ...options, signal: controller.signal });
        } finally {
            clearTimeout(timeout);
        }
    }

    async function fetchMeasuredBody(url, options = {}, timeoutMs = 20000) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), timeoutMs);
        let reader;
        try {
            const requestStartedAt = performance.now();
            const response = await fetch(url, { ...options, signal: controller.signal });
            if (!response.ok) throw new Error(`Speed-test server returned HTTP ${response.status}.`);
            const requestSeconds = (performance.now() - requestStartedAt) / 1000;
            const startedAt = performance.now();
            let bytes = 0;
            if (response.body?.getReader) {
                reader = response.body.getReader();
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    bytes += value.byteLength;
                }
            } else {
                bytes = (await response.arrayBuffer()).byteLength;
            }
            const seconds = (performance.now() - startedAt) / 1000;
            if (bytes <= 0 || seconds <= 0) throw new Error('Speed-test download returned no measurable data.');
            return { bytes, seconds, requestSeconds, metadata: cloudflareMetadata(response.headers) };
        } finally {
            clearTimeout(timeout);
            if (reader) reader.releaseLock();
        }
    }

    function cloudflareMetadata(headers) {
        const read = (...names) => names.map((name) => headers.get(name)).find((value) => value?.trim())?.trim() || '';
        const decode = (value) => {
            try {
                return decodeURIComponent(value.replace(/\+/gu, ' '));
            } catch {
                return value;
            }
        };
        return {
            ip: read('cf-meta-ip'),
            colo: read('cf-meta-colo'),
            city: decode(read('cf-meta-city')),
            region: decode(read('cf-meta-region')),
            country: decode(read('cf-meta-country')),
        };
    }

    function rateConnection(download, upload, ping, jitter, downloadLatency, uploadLatency) {
        const observedLatencies = [ping, downloadLatency, uploadLatency].filter(Number.isFinite);
        const worstLatency = Math.max(...observedLatencies);
        if (download >= 100 && upload >= 20 && worstLatency <= 50 && jitter <= 20) {
            return { label: 'Excellent', note: 'At least 100/20 Mbps, latency ≤50 ms, jitter ≤20 ms' };
        }
        if (download >= 25 && upload >= 5 && worstLatency <= 100 && jitter <= 30) {
            return { label: 'Good', note: 'At least 25/5 Mbps, latency ≤100 ms, jitter ≤30 ms' };
        }
        if (download >= 5 && upload >= 1 && worstLatency <= 150 && jitter <= 50) {
            return { label: 'Fair', note: 'At least 5/1 Mbps, latency ≤150 ms, jitter ≤50 ms' };
        }
        return { label: 'Needs improvement', note: 'Below the Fair guide for speed, latency, or jitter' };
    }

    function median(values) {
        if (!values.length) throw new Error('No speed-test samples were collected.');
        const ordered = [...values].sort((left, right) => left - right);
        const middle = Math.floor(ordered.length / 2);
        return ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2;
    }

    function adaptiveTransferBytes(speedMbps, maximumBytes) {
        if (!Number.isFinite(speedMbps) || speedMbps <= 0) {
            throw new Error('Could not estimate transfer speed for the next sample.');
        }
        const targetBytes = speedMbps * 1_000_000 * 1.5 / 8;
        return Math.min(maximumBytes, Math.max(64_000, Math.round(targetBytes)));
    }

    function randomTransferData(byteLength) {
        const data = new Uint8Array(byteLength);
        for (let offset = 0; offset < data.length; offset += 65536) {
            crypto.getRandomValues(data.subarray(offset, Math.min(offset + 65536, data.length)));
        }
        return data;
    }

    function measureUploadSample(byteLength) {
        const data = randomTransferData(byteLength);
        return new Promise((resolve, reject) => {
            const request = new XMLHttpRequest();
            request.open('POST', 'https://speed.cloudflare.com/__up');
            request.timeout = 20000;
            let uploadFinishedAt;
            request.upload.addEventListener('loadend', () => {
                uploadFinishedAt = performance.now();
            });
            const startedAt = performance.now();
            request.addEventListener('load', () => {
                if (request.status < 200 || request.status >= 300) {
                    reject(new Error(`Speed-test upload returned HTTP ${request.status}.`));
                    return;
                }
                const seconds = ((uploadFinishedAt ?? performance.now()) - startedAt) / 1000;
                if (seconds <= 0) {
                    reject(new Error('Upload timing was too short to measure.'));
                    return;
                }
                resolve({ bytes: data.byteLength, seconds });
            });
            request.addEventListener('error', () => reject(new Error('Upload test could not reach Cloudflare.')));
            request.addEventListener('timeout', () => reject(new Error('Upload test timed out. Please try again.')));
            request.addEventListener('abort', () => reject(new Error('Upload test was cancelled.')));
            request.send(data);
        });
    }

    async function measureTimedDownload(durationMs, chunkBytes, onProgress) {
        const controller = new AbortController();
        const startedAt = performance.now();
        const deadline = startedAt + durationMs;
        const metadata = { ip: '', colo: '', city: '', region: '', country: '' };
        let bytes = 0;
        let requestNumber = 0;
        let stopped = false;
        let failure;
        const stop = (error) => {
            if (error && !failure) failure = error;
            if (stopped) return;
            stopped = true;
            controller.abort();
        };
        const timeout = setTimeout(() => stop(), durationMs);
        const onVisibilityChange = () => {
            if (document.visibilityState === 'hidden') {
                stop(new Error('The test was stopped because this tab became hidden. Keep it visible and try again.'));
            }
        };
        document.addEventListener('visibilitychange', onVisibilityChange);

        const worker = async () => {
            while (!stopped) {
                let reader;
                try {
                    const url = `https://speed.cloudflare.com/__down?bytes=${chunkBytes}&test=${Date.now()}-${requestNumber}`;
                    requestNumber += 1;
                    const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
                    if (!response.ok) throw new Error(`Speed-test server returned HTTP ${response.status}.`);
                    const responseMetadata = cloudflareMetadata(response.headers);
                    Object.keys(metadata).forEach((key) => {
                        if (responseMetadata[key]) metadata[key] = responseMetadata[key];
                    });
                    if (!response.body?.getReader) throw new Error('This browser cannot stream the speed-test response.');
                    reader = response.body.getReader();
                    while (!stopped) {
                        const { done, value } = await reader.read();
                        if (done) break;
                        bytes += value.byteLength;
                        const elapsedSeconds = (performance.now() - startedAt) / 1000;
                        onProgress(bytes, elapsedSeconds);
                        if (performance.now() >= deadline) stop();
                    }
                } catch (error) {
                    if (!stopped || error.name !== 'AbortError') stop(error);
                } finally {
                    if (reader) reader.releaseLock();
                }
            }
        };

        try {
            const workers = await Promise.allSettled([worker(), worker(), worker()]);
            if (failure) throw failure;
            const failedWorker = workers.find((result) => result.status === 'rejected');
            if (failedWorker) throw failedWorker.reason;
            const seconds = (performance.now() - startedAt) / 1000;
            if (bytes <= 0 || seconds <= 0) throw new Error('Speed-test download returned no measurable data.');
            return { bytes, seconds, metadata };
        } finally {
            clearTimeout(timeout);
            document.removeEventListener('visibilitychange', onVisibilityChange);
            stop();
        }
    }

    async function measureTimedUpload(durationMs, chunkBytes, onProgress) {
        const data = randomTransferData(chunkBytes);
        const startedAt = performance.now();
        const deadline = startedAt + durationMs;
        const requests = new Set();
        let bytes = 0;
        let requestNumber = 0;
        let stopped = false;
        let failure;
        const stop = (error) => {
            if (error && !failure) failure = error;
            if (stopped) return;
            stopped = true;
            Array.from(requests).forEach((request) => request.abort());
        };
        const timeout = setTimeout(() => stop(), durationMs);
        const onVisibilityChange = () => {
            if (document.visibilityState === 'hidden') {
                stop(new Error('The test was stopped because this tab became hidden. Keep it visible and try again.'));
            }
        };
        document.addEventListener('visibilitychange', onVisibilityChange);

        const sendChunk = () => new Promise((resolve, reject) => {
            const request = new XMLHttpRequest();
            let lastLoaded = 0;
            const removeRequest = () => requests.delete(request);
            try {
                request.open('POST', `https://speed.cloudflare.com/__up?test=${Date.now()}-${requestNumber}`);
                request.timeout = durationMs + 5000;
                requestNumber += 1;
                requests.add(request);
                request.upload.addEventListener('progress', (event) => {
                    bytes += Math.max(0, event.loaded - lastLoaded);
                    lastLoaded = event.loaded;
                    onProgress(bytes, (performance.now() - startedAt) / 1000);
                });
                request.addEventListener('load', () => {
                    removeRequest();
                    if (request.status < 200 || request.status >= 300) {
                        reject(new Error(`Speed-test upload returned HTTP ${request.status}.`));
                    } else {
                        resolve();
                    }
                });
                request.addEventListener('error', () => {
                    removeRequest();
                    reject(new Error('Upload test could not reach Cloudflare.'));
                });
                request.addEventListener('timeout', () => {
                    removeRequest();
                    reject(new Error('Upload test timed out. Please try again.'));
                });
                request.addEventListener('abort', () => {
                    removeRequest();
                    if (stopped) resolve();
                    else reject(new Error('Upload test was cancelled.'));
                });
                request.send(data);
            } catch (error) {
                removeRequest();
                reject(error);
            }
        });

        const worker = async () => {
            try {
                while (!stopped) {
                    await sendChunk();
                    if (performance.now() >= deadline) stop();
                }
            } catch (error) {
                stop(error);
            }
        };

        try {
            await Promise.all([worker(), worker()]);
            if (failure) throw failure;
            const seconds = (performance.now() - startedAt) / 1000;
            if (bytes <= 0 || seconds <= 0) throw new Error('Speed-test upload returned no measurable data.');
            return { bytes, seconds };
        } finally {
            clearTimeout(timeout);
            document.removeEventListener('visibilitychange', onVisibilityChange);
            stop();
        }
    }

    async function measurePingsDuring(durationMs, label, measurePing) {
        const offsets = Array.from({ length: 5 }, (_, index) => Math.floor(durationMs * index / 5));
        const results = await Promise.allSettled(offsets.map(async (offset, index) => {
            if (offset) await new Promise((resolve) => setTimeout(resolve, offset));
            if (document.visibilityState === 'hidden') {
                throw new Error('The tab became hidden during the latency measurement.');
            }
            return measurePing(`${label}-${index}`);
        }));
        return {
            samples: results.filter((result) => result.status === 'fulfilled').map((result) => result.value),
            warnings: results.filter((result) => result.status === 'rejected')
                .map((result) => `${label} latency: ${result.reason.message || 'measurement failed'}`),
        };
    }

    function allowedSameOriginUrl(value) {
        const url = new URL(value, location.origin);
        if (url.origin !== location.origin) {
            throw new Error('Only URLs on this website can be checked from this page.');
        }
        return url;
    }

    function ipv4Number(ip) {
        const parts = ip.split('.');
        if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part) || Number(part) > 255)) {
            throw new Error('Enter a valid IPv4 address.');
        }
        return parts.reduce((value, part) => (value << 8n) | BigInt(Number(part)), 0n);
    }

    function ipv4String(value) {
        return [24n, 16n, 8n, 0n].map((shift) => Number((value >> shift) & 255n)).join('.');
    }

    function calculateSubnet(ip, prefixValue) {
        const address = ipv4Number(ip);
        const prefix = Number(prefixValue);
        if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) throw new Error('CIDR prefix must be between 0 and 32.');
        const mask = prefix === 0 ? 0n : (0xffffffffn << BigInt(32 - prefix)) & 0xffffffffn;
        const network = address & mask;
        const broadcast = network | (0xffffffffn ^ mask);
        const total = 2 ** (32 - prefix);
        const first = total <= 2 ? network : network + 1n;
        const last = total <= 2 ? broadcast : broadcast - 1n;
        return `Network: ${ipv4String(network)}/${prefix}\nSubnet mask: ${ipv4String(mask)}\nBroadcast: ${ipv4String(broadcast)}\nUsable range: ${ipv4String(first)} – ${ipv4String(last)}\nTotal addresses: ${total.toLocaleString()}\nUsable hosts: ${Math.max(0, total - (prefix < 31 ? 2 : 0)).toLocaleString()}`;
    }

    function randomInteger(max) {
        const limit = Math.floor(0x100000000 / max) * max;
        const buffer = new Uint32Array(1);
        do {
            crypto.getRandomValues(buffer);
        } while (buffer[0] >= limit);
        return buffer[0] % max;
    }

    function makePassword(form) {
        const length = Number(form.querySelector('[name="length"]').value);
        if (!Number.isInteger(length) || length < 8 || length > 128) throw new Error('Choose a length from 8 to 128.');
        const groups = ['abcdefghijklmnopqrstuvwxyz'];
        if (form.elements.upper.checked) groups.push('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
        if (form.elements.numbers.checked) groups.push('0123456789');
        if (form.elements.symbols.checked) groups.push('!@#$%^&*()-_=+[]{}:,.?');
        if (groups.length === 1 && !form.elements.upper.checked
            && !form.elements.numbers.checked && !form.elements.symbols.checked) {
            throw new Error('Select at least one additional character set.');
        }
        const alphabet = groups.join('');
        const chars = groups.map((group) => group[randomInteger(group.length)]);
        while (chars.length < length) chars.push(alphabet[randomInteger(alphabet.length)]);
        for (let index = chars.length - 1; index > 0; index -= 1) {
            const other = randomInteger(index + 1);
            [chars[index], chars[other]] = [chars[other], chars[index]];
        }
        return chars.join('');
    }

    async function sha1Hex(value) {
        const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(value));
        return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
    }

    async function handleSubmit(form, button) {
        const tool = tools.find((entry) => entry.id === form.dataset.toolId);
        const data = new FormData(form);
        const value = (key) => String(data.get(key) || '');
        const setLoading = (loading) => {
            button.disabled = loading;
            button.textContent = loading ? 'Working…' : button.dataset.label;
        };
        if (!button.dataset.label) button.dataset.label = button.textContent;
        setLoading(true);
        setStatus('');

        try {
            switch (tool.id) {
                case 'ip': {
                    const response = await fetchTimed('https://ipwho.is/');
                    if (!response.ok) throw new Error('IP lookup service returned an error.');
                    const info = await response.json();
                    if (!info.success) throw new Error(info.message || 'IP lookup failed.');
                    showResult(`IP address: ${info.ip}\nISP: ${info.connection?.isp || 'Unavailable'}\nCity: ${info.city || 'Unavailable'}\nRegion: ${info.region || 'Unavailable'}\nCountry: ${info.country || 'Unavailable'}\nLocation is approximate.`);
                    break;
                }
                case 'speed': {
                    if (document.visibilityState === 'hidden') {
                        throw new Error('Keep this tab visible before starting for a reliable result.');
                    }
                    form.querySelector('[data-speedtest-copy]').disabled = true;
                    const testStartedAt = performance.now();
                    const phaseDurationMs = 10_000;
                    const serverName = 'Cloudflare edge · automatic routing';
                    const downloadChartSamples = [{ seconds: 0, mbps: 0 }];
                    const uploadChartSamples = [{ seconds: 0, mbps: 0 }];
                    const downloadChartProgress = { bytes: 0, seconds: 0 };
                    const uploadChartProgress = { bytes: 0, seconds: 0 };
                    renderSpeedTestChart(form, downloadChartSamples, uploadChartSamples);
                    updateSpeedTest(form, 'Starting test', {
                        current: null,
                        download: null,
                        upload: null,
                        ping: null,
                        downloadLatency: null,
                        uploadLatency: null,
                        jitter: null,
                        probeLoss: null,
                        ip: 'Reading test-server metadata…',
                        isp: form.elements.lookupIsp.checked ? 'Lookup pending' : 'Not checked',
                        location: form.elements.lookupIsp.checked ? 'Lookup pending' : 'Not checked',
                        edge: 'Checking edge metadata…',
                        server: serverName,
                        rating: { label: 'Measuring', note: 'Based on measured speed, latency, and jitter' },
                    });
                    const latencyWarnings = [];
                    const metadata = { ip: '', colo: '', city: '', region: '', country: '' };
                    let transferredBytes = 0;
                    const recordMetadata = (sample) => {
                        Object.keys(metadata).forEach((key) => {
                            if (sample.metadata?.[key]) metadata[key] = sample.metadata[key];
                        });
                    };
                    const ensureVisible = () => {
                        if (document.visibilityState === 'hidden') {
                            throw new Error('The test was paused because this tab became hidden. Keep it visible and try again.');
                        }
                    };
                    const downloadUrl = (bytes, sample) => `https://speed.cloudflare.com/__down?bytes=${bytes}&test=${Date.now()}-${sample}`;
                    const pingUrl = (sample) => `https://speed.cloudflare.com/__down?bytes=1&ping=${Date.now()}-${sample}`;
                    const measurePing = async (sample) => {
                        const result = await fetchMeasuredBody(pingUrl(sample), { cache: 'no-store' }, 5000);
                        recordMetadata(result);
                        return result.requestSeconds * 1000;
                    };
                    const cloudflareEdge = () => metadata.colo
                        ? `Cloudflare edge · ${metadata.colo}`
                        : serverName;
                    const cloudflareLocation = () => [metadata.city, metadata.region, metadata.country]
                        .filter(Boolean)
                        .join(', ');

                    setStatus('Warming up the Cloudflare download connection…');
                    const downloadWarmup = await fetchMeasuredBody(downloadUrl(64_000, 'warmup'), { cache: 'no-store' });
                    recordMetadata(downloadWarmup);
                    transferredBytes += downloadWarmup.bytes;
                    const downloadChunkBytes = adaptiveTransferBytes(
                        downloadWarmup.bytes * 8 / downloadWarmup.seconds / 1_000_000,
                        25_000_000,
                    );

                    setStatus('Measuring idle Cloudflare edge latency…');
                    await measurePing('idle-warmup');
                    const pings = [];
                    for (let index = 0; index < 5; index += 1) {
                        ensureVisible();
                        setStatus(`Measuring idle latency (${index + 1} of 5)…`);
                        pings.push(await measurePing(`idle-${index}`));
                    }
                    const ping = median(pings);
                    const jitter = median(pings.slice(1).map((sample, index) => Math.abs(sample - pings[index])));

                    ensureVisible();
                    setStatus('Measuring download speed for 10 seconds…');
                    let lastDownloadUpdate = 0;
                    const [downloadResult, downloadPingResult] = await Promise.allSettled([
                        measureTimedDownload(phaseDurationMs, downloadChunkBytes, (bytes, seconds) => {
                            if (performance.now() - lastDownloadUpdate < 400) return;
                            lastDownloadUpdate = performance.now();
                            recordSpeedChartSample(downloadChartSamples, downloadChartProgress, bytes, seconds);
                            renderSpeedTestChart(form, downloadChartSamples, uploadChartSamples);
                            const current = bytes * 8 / seconds / 1_000_000;
                            updateSpeedTest(form, `Download ${Math.min(10, Math.floor(seconds))}/10 s`, {
                                current,
                                download: current,
                                ping,
                                jitter,
                                edge: cloudflareEdge(),
                                ip: metadata.ip || 'Not exposed by test response',
                            });
                            setStatus(`Download test: ${Math.min(10, seconds).toFixed(0)} / 10 seconds…`);
                        }),
                        measurePingsDuring(phaseDurationMs, 'download', measurePing),
                    ]);
                    if (downloadResult.status === 'rejected') throw downloadResult.reason;
                    if (downloadPingResult.status === 'rejected') throw downloadPingResult.reason;
                    const downloadTest = downloadResult.value;
                    recordSpeedChartSample(downloadChartSamples, downloadChartProgress, downloadTest.bytes, downloadTest.seconds);
                    renderSpeedTestChart(form, downloadChartSamples, uploadChartSamples);
                    recordMetadata({ metadata: downloadTest.metadata });
                    transferredBytes += downloadTest.bytes;
                    const downloadSpeed = downloadTest.bytes * 8 / downloadTest.seconds / 1_000_000;
                    const downloadLatencies = downloadPingResult.value.samples;
                    latencyWarnings.push(...downloadPingResult.value.warnings);
                    const downloadLatency = downloadLatencies.length ? median(downloadLatencies) : null;
                    updateSpeedTest(form, 'Download complete', {
                        current: downloadSpeed,
                        download: downloadSpeed,
                        ping,
                        downloadLatency,
                        jitter,
                        edge: cloudflareEdge(),
                        ip: metadata.ip || 'Not exposed by test response',
                    });

                    ensureVisible();
                    setStatus('Warming up the Cloudflare upload connection…');
                    const uploadWarmup = await measureUploadSample(64_000);
                    transferredBytes += uploadWarmup.bytes;
                    const uploadChunkBytes = adaptiveTransferBytes(
                        uploadWarmup.bytes * 8 / uploadWarmup.seconds / 1_000_000,
                        25_000_000,
                    );

                    ensureVisible();
                    setStatus('Measuring upload speed for 10 seconds…');
                    let lastUploadUpdate = 0;
                    const [uploadResult, uploadPingResult] = await Promise.allSettled([
                        measureTimedUpload(phaseDurationMs, uploadChunkBytes, (bytes, seconds) => {
                            if (performance.now() - lastUploadUpdate < 400) return;
                            lastUploadUpdate = performance.now();
                            recordSpeedChartSample(uploadChartSamples, uploadChartProgress, bytes, seconds);
                            renderSpeedTestChart(form, downloadChartSamples, uploadChartSamples);
                            const current = bytes * 8 / seconds / 1_000_000;
                            updateSpeedTest(form, `Upload ${Math.min(10, Math.floor(seconds))}/10 s`, {
                                current,
                                download: downloadSpeed,
                                upload: current,
                                ping,
                                downloadLatency,
                                jitter,
                                edge: cloudflareEdge(),
                                ip: metadata.ip || 'Not exposed by test response',
                            });
                            setStatus(`Upload test: ${Math.min(10, seconds).toFixed(0)} / 10 seconds…`);
                        }),
                        measurePingsDuring(phaseDurationMs, 'upload', measurePing),
                    ]);
                    if (uploadResult.status === 'rejected') throw uploadResult.reason;
                    if (uploadPingResult.status === 'rejected') throw uploadPingResult.reason;
                    const uploadTest = uploadResult.value;
                    recordSpeedChartSample(uploadChartSamples, uploadChartProgress, uploadTest.bytes, uploadTest.seconds);
                    renderSpeedTestChart(form, downloadChartSamples, uploadChartSamples);
                    transferredBytes += uploadTest.bytes;
                    const uploadSpeed = uploadTest.bytes * 8 / uploadTest.seconds / 1_000_000;
                    const uploadLatencies = uploadPingResult.value.samples;
                    latencyWarnings.push(...uploadPingResult.value.warnings);
                    const uploadLatency = uploadLatencies.length ? median(uploadLatencies) : null;
                    const totalHttpProbes = pings.length
                        + downloadLatencies.length
                        + uploadLatencies.length
                        + latencyWarnings.length;
                    const httpProbeLoss = totalHttpProbes
                        ? latencyWarnings.length / totalHttpProbes * 100
                        : null;
                    const rating = rateConnection(downloadSpeed, uploadSpeed, ping, jitter, downloadLatency, uploadLatency);
                    updateSpeedTest(form, 'Finishing', {
                        current: downloadSpeed,
                        download: downloadSpeed,
                        upload: uploadSpeed,
                        ping,
                        downloadLatency,
                        uploadLatency,
                        jitter,
                        probeLoss: httpProbeLoss,
                        rating,
                        edge: cloudflareEdge(),
                        ip: metadata.ip || 'Not exposed by test response',
                    });
                    const planDownload = Number(value('planDownload'));
                    const planUpload = Number(value('planUpload'));
                    const comparison = [];
                    if (planDownload > 0) comparison.push(`Download vs plan: ${(downloadSpeed / planDownload * 100).toFixed(0)}% of ${planDownload} Mbps`);
                    if (planUpload > 0) comparison.push(`Upload vs plan: ${(uploadSpeed / planUpload * 100).toFixed(0)}% of ${planUpload} Mbps`);
                    let ispName = 'Not looked up';
                    let location = cloudflareLocation() || 'Not exposed by test response';
                    let ispIp = '';
                    let lookupWarning = '';
                    if (form.elements.lookupIsp.checked) {
                        setStatus('Looking up ISP name…');
                        try {
                            const ispResponse = await fetchTimed('https://ipwho.is/', {}, 12000);
                            if (!ispResponse.ok) throw new Error(`ISP lookup returned HTTP ${ispResponse.status}.`);
                            const ispInfo = await ispResponse.json();
                            if (!ispInfo.success) throw new Error(ispInfo.message || 'ISP lookup failed.');
                            ispName = ispInfo.connection?.isp || 'Unavailable';
                            ispIp = ispInfo.ip || '';
                            location = [ispInfo.city, ispInfo.region, ispInfo.country].filter(Boolean).join(', ') || location;
                        } catch (error) {
                            ispName = 'Unavailable';
                            location = 'Unavailable';
                            lookupWarning = error.name === 'AbortError'
                                ? 'ISP lookup timed out.'
                                : error.message || 'ISP lookup failed.';
                        }
                    }
                    updateSpeedTest(form, 'Test complete', {
                        current: downloadSpeed,
                        download: downloadSpeed,
                        upload: uploadSpeed,
                        ping,
                        downloadLatency,
                        uploadLatency,
                        jitter,
                        probeLoss: httpProbeLoss,
                        isp: ispName,
                        ip: metadata.ip || ispIp || 'Unavailable',
                        location,
                        edge: metadata.colo || 'PoP not exposed by response',
                        server: cloudflareEdge(),
                        rating,
                    });
                    const formatLatency = (latency) => Number.isFinite(latency) ? `${latency.toFixed(0)} ms` : 'Unavailable';
                    const edgeLocation = metadata.colo || 'Not exposed by test response';
                    const peakSampledSpeed = (samples) => {
                        const measuredSamples = samples.slice(1).map((sample) => sample.mbps);
                        return measuredSamples.length ? Math.max(...measuredSamples) : null;
                    };
                    const formatPeak = (samples) => {
                        const peak = peakSampledSpeed(samples);
                        return Number.isFinite(peak) ? `${peak.toFixed(2)} Mbps` : 'Unavailable';
                    };
                    const report = [
                        `Connection rating: ${rating.label} — ${rating.note}`,
                        `Average download: ${downloadSpeed.toFixed(2)} Mbps (${downloadTest.seconds.toFixed(1)}-second timed test)`,
                        `Peak sampled download: ${formatPeak(downloadChartSamples)} (from measured progress windows)`,
                        `Average upload: ${uploadSpeed.toFixed(2)} Mbps (${uploadTest.seconds.toFixed(1)}-second timed test)`,
                        `Peak sampled upload: ${formatPeak(uploadChartSamples)} (from measured progress windows)`,
                        `Idle ping: ${ping.toFixed(0)} ms (median of 5 samples)`,
                        `Download-loaded latency: ${formatLatency(downloadLatency)} (median of ${downloadLatencies.length} samples)`,
                        `Upload-loaded latency: ${formatLatency(uploadLatency)} (median of ${uploadLatencies.length} samples)`,
                        `Jitter: ${jitter.toFixed(0)} ms (median consecutive idle-ping variation)`,
                        `HTTP probe loss: ${latencyWarnings.length}/${totalHttpProbes} requests failed (${Number.isFinite(httpProbeLoss) ? `${httpProbeLoss.toFixed(1)}%` : 'unavailable'}); this is not IP packet loss.`,
                        `Public IP: ${metadata.ip || ispIp || 'Unavailable'}`,
                        `ISP / provider: ${ispName}`,
                        `Approximate location: ${location}`,
                        `Test server: Cloudflare speed.cloudflare.com`,
                        `Cloudflare edge PoP: ${edgeLocation}`,
                        `Measured download/upload data: ${(transferredBytes / 1_000_000).toFixed(2)} MB`,
                        `Test duration: ${((performance.now() - testStartedAt) / 1000).toFixed(1)} seconds`,
                        'Server selection: Cloudflare routes automatically to an edge; independent city/ISP servers are not available in this tool.',
                        ...comparison,
                        '',
                        'Rating guide: Excellent ≥100/20 Mbps, ≤50 ms latency, ≤20 ms jitter; Good ≥25/5 Mbps, ≤100 ms, ≤30 ms; Fair ≥5/1 Mbps, ≤150 ms, ≤50 ms.',
                        'Cloudflare edge estimate, not a direct measurement of your ISP plan. Wi-Fi, device load, routing, and the test server affect results.',
                        ...latencyWarnings,
                        ...(lookupWarning ? [`ISP lookup warning: ${lookupWarning}`] : []),
                    ];
                    showResult(report.join('\n'));
                    form.querySelector('[data-speedtest-copy]').disabled = false;
                    setStatus(lookupWarning ? `Speed test complete; ISP lookup failed: ${lookupWarning}` : '');
                    button.dataset.label = 'Test again';
                    break;
                }
                case 'website': {
                    const url = allowedSameOriginUrl(value('url'));
                    const start = performance.now();
                    const response = await fetchTimed(url, { cache: 'no-store' });
                    showResult(`Status: ${response.status} ${response.statusText}\nResult: ${response.ok ? 'Online' : 'Responding with an error status'}\nResponse time: ${(performance.now() - start).toFixed(0)} ms\nFinal URL: ${response.url}`);
                    break;
                }
                case 'ssl': {
                    const url = allowedSameOriginUrl(value('url'));
                    if (url.protocol !== 'https:') throw new Error('Enter an HTTPS URL.');
                    const response = await fetchTimed(url, { method: 'HEAD', cache: 'no-store' });
                    showResult(`Browser TLS validation: ${response.ok ? 'HTTPS connection succeeded' : `HTTPS responded with ${response.status}`}\nHost: ${url.hostname}\nCertificate details: Browsers do not expose issuer or expiry to website scripts.`);
                    break;
                }
                case 'dns': {
                    const domain = value('domain').trim().replace(/\.$/u, '');
                    if (!/^(?=.{1,253}$)(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?)(?:\.(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?))*$/iu.test(domain)) {
                        throw new Error('Enter a valid domain name.');
                    }
                    const records = [];
                    for (const type of ['A', 'MX', 'NS']) {
                        const url = new URL('https://cloudflare-dns.com/dns-query');
                        url.searchParams.set('name', domain);
                        url.searchParams.set('type', type);
                        const response = await fetchTimed(url, { headers: { accept: 'application/dns-json' } });
                        if (!response.ok) throw new Error(`DNS service returned ${response.status}.`);
                        const result = await response.json();
                        const answers = (result.Answer || []).filter((answer) => answer.type === ({ A: 1, MX: 15, NS: 2 })[type]);
                        records.push(`${type} records:\n${answers.length ? answers.map((answer) => `  ${answer.data}`).join('\n') : '  No records found'}`);
                    }
                    showResult(`${domain}\n\n${records.join('\n\n')}`);
                    const whoisLink = document.createElement('a');
                    whoisLink.href = `https://lookup.icann.org/en/lookup?name=${encodeURIComponent(domain)}`;
                    whoisLink.target = '_blank';
                    whoisLink.rel = 'noopener noreferrer';
                    whoisLink.textContent = 'Open ICANN WHOIS / RDAP lookup';
                    content.querySelector('#tool-result-extra').append(whoisLink);
                    break;
                }
                case 'subnet':
                    showResult(calculateSubnet(value('ip').trim(), value('prefix')));
                    break;
                case 'headers': {
                    const url = allowedSameOriginUrl(value('url'));
                    const response = await fetchTimed(url, { method: 'GET', cache: 'no-store', redirect: 'follow' });
                    const headers = Array.from(response.headers.entries()).map(([name, headerValue]) => `${name}: ${headerValue}`).join('\n');
                    showResult(`Status: ${response.status} ${response.statusText}\nRedirected: ${response.redirected ? 'Yes' : 'No'}\nFinal URL: ${response.url}\n\nBrowser-visible response headers:\n${headers || 'No readable headers.'}`);
                    break;
                }
                case 'mac': {
                    const mac = value('mac').trim();
                    if (!/^(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/iu.test(mac)) throw new Error('Enter a valid MAC address.');
                    const response = await fetchTimed(`https://api.macvendors.com/${encodeURIComponent(mac)}`);
                    const vendor = await response.text();
                    if (!response.ok) throw new Error(response.status === 404 ? 'No vendor found for that address.' : 'Vendor lookup failed.');
                    showResult(`MAC address: ${mac}\nVendor: ${vendor}`);
                    break;
                }
                case 'password': {
                    const password = makePassword(form);
                    showResult(`${password}\n\n${passwordStrength(password).message}`);
                    break;
                }
                case 'leak': {
                    const password = value('password');
                    const strength = passwordStrength(password);
                    const digest = await sha1Hex(password);
                    const prefix = digest.slice(0, 5);
                    const response = await fetchTimed(`https://api.pwnedpasswords.com/range/${prefix}`, {
                        headers: { 'Add-Padding': 'true' },
                    });
                    if (!response.ok) throw new Error('Leak-check service is unavailable. Strength estimate is still shown.');
                    const suffix = digest.slice(5);
                    const match = (await response.text()).split(/\r?\n/u)
                        .map((line) => line.split(':'))
                        .find(([hash]) => hash?.toUpperCase() === suffix);
                    showResult(`${strength.message}\nLeak status: ${match ? `Found ${Number(match[1]).toLocaleString()} times in known breaches` : 'No match in the service database'}\n\nOnly hash prefix ${prefix} was sent; the password and full hash were not sent.`);
                    break;
                }
                case 'hash': {
                    const response = await fetchTimed('/api/tools/hash', {
                        method: 'POST',
                        headers: { 'content-type': 'application/json' },
                        body: JSON.stringify({ text: value('text') }),
                    });
                    const result = await response.json();
                    if (!response.ok) throw new Error(result.error || 'Hash generation failed.');
                    showResult(`MD5 (legacy, not secure): ${result.md5}\n\nSHA-256: ${result.sha256}\n\nSHA-512: ${result.sha512}`);
                    break;
                }
                case 'qr': {
                    let qrValue = value('text');
                    if (value('qrType') === 'wifi') {
                        const escapeWifi = (text) => text.replace(/([\\;,:"])/gu, '\\$1');
                        const security = value('wifiSecurity');
                        qrValue = `WIFI:T:${security};S:${escapeWifi(value('ssid'))};P:${escapeWifi(value('wifiPassword'))};;`;
                    }
                    const url = new URL('https://api.qrserver.com/v1/create-qr-code/');
                    url.searchParams.set('size', '280x280');
                    url.searchParams.set('format', 'png');
                    url.searchParams.set('data', qrValue);
                    const image = document.createElement('img');
                    image.className = 'tool-qr-image';
                    image.alt = 'Generated QR code';
                    image.src = url.toString();
                    image.referrerPolicy = 'no-referrer';
                    showResult(`QR code generated. Content is sent to api.qrserver.com.\n${qrValue}`);
                    content.querySelector('#tool-result-extra').append(image);
                    break;
                }
                case 'shorten': {
                    const url = new URL(value('url'));
                    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Use an HTTP or HTTPS URL.');
                    const api = new URL('https://is.gd/create.php');
                    api.searchParams.set('format', 'json');
                    api.searchParams.set('url', url.toString());
                    const response = await fetchTimed(api);
                    const result = await response.json();
                    if (!response.ok || result.errorcode) throw new Error(result.errormessage || 'Could not shorten that URL.');
                    showResult(`Short URL: ${result.shorturl}`);
                    break;
                }
                case 'json': {
                    const parsed = JSON.parse(value('text'));
                    showResult(value('action') === 'minify' ? JSON.stringify(parsed) : JSON.stringify(parsed, null, 2));
                    break;
                }
                case 'base64': {
                    if (value('action') === 'encode') {
                        const bytes = new TextEncoder().encode(value('text'));
                        let binary = '';
                        bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
                        showResult(btoa(binary));
                    } else {
                        const binary = atob(value('text').trim());
                        const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
                        showResult(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
                    }
                    break;
                }
                case 'image': {
                    const file = form.elements.image.files[0];
                    if (!file || file.size > 10 * 1024 * 1024) throw new Error('Choose an image smaller than 10 MB.');
                    const bitmap = await createImageBitmap(file);
                    const maxWidth = Math.min(4000, Math.max(64, Number(value('width')) || 1600));
                    const scale = Math.min(1, maxWidth / bitmap.width);
                    const canvas = document.createElement('canvas');
                    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
                    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
                    const context = canvas.getContext('2d');
                    context.fillStyle = '#fff';
                    context.fillRect(0, 0, canvas.width, canvas.height);
                    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
                    bitmap.close();
                    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', Math.min(.95, Math.max(.35, Number(value('quality')) / 100))));
                    if (!blob) throw new Error('Browser could not encode this image.');
                    const downloadUrl = URL.createObjectURL(blob);
                    showResult(`Processed locally: ${canvas.width} × ${canvas.height}\nOriginal size: ${(file.size / 1024).toFixed(1)} KB\nCompressed size: ${(blob.size / 1024).toFixed(1)} KB`);
                    const link = document.createElement('a');
                    link.className = 'tool-download';
                    link.href = downloadUrl;
                    link.download = `${file.name.replace(/\.[^.]+$/u, '') || 'image'}-compressed.jpg`;
                    link.textContent = 'Download compressed image';
                    content.querySelector('#tool-result-extra').append(link);
                    break;
                }
                case 'words':
                    showResult(wordStats(value('text')));
                    break;
                case 'uuid':
                    showResult(crypto.randomUUID());
                    break;
                case 'timestamp': {
                    const input = value('value').trim();
                    const numeric = /^-?\d{10,13}$/u.test(input);
                    const timestamp = numeric
                        ? Number(input) * (input.replace('-', '').length === 10 ? 1000 : 1)
                        : Date.parse(input);
                    if (!Number.isFinite(timestamp) || Number.isNaN(new Date(timestamp).getTime())) throw new Error('Enter a valid Unix timestamp or ISO date.');
                    const date = new Date(timestamp);
                    showResult(`UTC: ${date.toISOString()}\nLocal: ${date.toLocaleString()}\nUnix seconds: ${Math.floor(timestamp / 1000)}\nUnix milliseconds: ${timestamp}`);
                    break;
                }
                default:
                    throw new Error('This tool is not available.');
            }
        } catch (error) {
            setStatus(error.name === 'AbortError'
                ? 'The request timed out. Please try again.'
                : error.message || 'Tool request failed. Please try again.');
        } finally {
            if (tool.id === 'speed') {
                const needle = form.querySelector('#speedtest-gauge-needle');
                if (needle) needle.setAttribute('transform', 'rotate(0 120 125)');
            }
            setLoading(false);
        }
    }

    grid.addEventListener('click', (event) => {
        const card = event.target.closest('[data-tool-id]');
        if (!card) return;
        const tool = tools.find((entry) => entry.id === card.dataset.toolId);
        if (tool) openTool(tool);
    });

    document.querySelectorAll('[data-tool-category]').forEach((tab) => {
        tab.addEventListener('click', () => {
            activeCategory = tab.dataset.toolCategory;
            document.querySelectorAll('[data-tool-category]').forEach((item) => {
                const active = item === tab;
                item.classList.toggle('is-active', active);
                item.setAttribute('aria-selected', String(active));
            });
            renderTools();
        });
    });

    search.addEventListener('input', renderTools);
    content.addEventListener('submit', (event) => {
        event.preventDefault();
        const form = event.target.closest('[data-tool-form]');
        const button = form?.querySelector('[data-tool-run]');
        if (form && button) handleSubmit(form, button);
    });
    content.addEventListener('click', async (event) => {
        if (!event.target.closest('[data-copy-result]')) return;
        const text = content.querySelector('#tool-result-text')?.textContent || '';
        try {
            await navigator.clipboard.writeText(text);
            setStatus('Result copied to clipboard.');
        } catch {
            setStatus('Clipboard access is unavailable in this browser.');
        }
    });

    document.querySelectorAll('[data-close-tool]').forEach((button) => {
        button.addEventListener('click', () => dialog.close());
    });
    dialog.addEventListener('click', (event) => {
        if (event.target === dialog) dialog.close();
    });

    const toolsPage = document.querySelector('.tools-page');
    const themeButtons = document.querySelectorAll('[data-tools-theme-toggle]');
    const savedTheme = localStorage.getItem('hanvika-tools-theme');
    if (savedTheme === 'light') toolsPage.dataset.toolsTheme = 'light';
    const updateThemeButtons = () => {
        const isLight = toolsPage.dataset.toolsTheme === 'light';
        themeButtons.forEach((button) => {
            button.textContent = isLight ? '☾' : '☼';
            button.setAttribute('aria-label', `Switch to ${isLight ? 'dark' : 'light'} mode`);
        });
    };
    themeButtons.forEach((button) => button.addEventListener('click', () => {
        if (toolsPage.dataset.toolsTheme === 'light') delete toolsPage.dataset.toolsTheme;
        else toolsPage.dataset.toolsTheme = 'light';
        localStorage.setItem('hanvika-tools-theme', toolsPage.dataset.toolsTheme || 'dark');
        updateThemeButtons();
    }));

    updateThemeButtons();
    renderTools();
})();
