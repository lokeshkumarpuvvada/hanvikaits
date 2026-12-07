# Hanvika IT Solutions

Responsive IT services website for Hanvika IT Solutions in Guntur, built with
Node.js, Express, and EJS.

## Requirements

- Node.js 20.9 or newer
- npm

## Run locally

```sh
npm ci
npm start
```

Open `http://localhost:3000`. For automatic restarts during development, run
`npm run dev`.

The `/tools` page includes browser-based utilities and links to selected
self-hostable networking and hardware projects. Some utilities contact their
named third-party provider; public-host port scanning is intentionally disabled.
Open-source project licenses and free-host resource limits still apply.

The `/tools` speed test links to GitHub Releases for the portable Windows
speed-test app and Android APK. The Windows app opens only the speed test; it
does not install a browser wrapper or load the full website. The old v1.0.0
Electron setup is 116 MB and opens the website, so use the native executable
from a newer release instead. The native apps require internet access and send
test traffic to Cloudflare. Their speed, latency, jitter, and HTTP-probe results
are estimates that vary with the device and network. HTTP probe failures are
not a measure of IP packet loss, and a Cloudflare edge code is not an exact
physical location.

Build the native Windows app with
`powershell -ExecutionPolicy Bypass -File native/windows/build.ps1`. It uses
the Windows .NET Framework compiler and writes
`native/windows/dist/Hanvika-Speed-Test.exe`. Build the Android APK with
Android Studio or Gradle from `native/android` using JDK 17+ and Android SDK 35.
Tagged releases build and attach both native apps. The `desktop/` Electron
wrapper is legacy and is no longer included in releases.
Android sideloading can expose users to tampered or malicious APKs: install
only from a trusted source, verify the publisher and checksum, and do not
ignore Android or Play Protect warnings.

## Tests

```sh
npm test
```

Run the complete local quality gate with `npm run check` to include ESLint,
syntax validation, and the unit-test coverage thresholds.

## Versioning

The root application follows Semantic Versioning (`MAJOR.MINOR.PATCH`):

- **PATCH** for backward-compatible fixes.
- **MINOR** for backward-compatible features.
- **MAJOR** for breaking changes.

When preparing a release, update the root `package.json` and
`package-lock.json` versions together.

## Render

The public website is deployed at
[`https://hanvikaits.onrender.com`](https://hanvikaits.onrender.com).
The root `render.yaml` contains the Node web service and health-check settings.
Its build installs PostgreSQL 18 client tools so database backups can use
`pg_dump`.
The repository includes a GitHub Actions workflow to ping the public health
endpoint every 10 minutes, offset from the start of each hour; scheduling
begins after it reaches the default branch. GitHub may delay scheduled runs
during periods of high Actions load.

## Continuous integration

The `CI` GitHub Actions workflow runs ESLint, the Node.js unit tests, server
syntax validation, and the Admin production build on every push and on pull
requests targeting `main`. Unit-test coverage must meet 70% line, 60% branch,
and 75% function thresholds. The detailed coverage report includes uncovered
lines and is attached to the workflow run.

The `CodeQL` workflow scans JavaScript and TypeScript with extended security
queries, uploads SARIF findings to GitHub Code Scanning, and fails on
medium-or-higher security findings or error-level results. The `Dependency
audit` workflow checks both npm lockfiles and attaches the full audit report
to each run.

## Automated releases

Update the root `package.json` and `package-lock.json` versions together, then
push a matching `v<version>` tag (for example, `v1.0.1`). The `Release`
workflow verifies the tag, runs the quality checks, builds the Admin app, and
publishes a GitHub Release with generated release notes, the portable Windows
speed-test executable, and the Android APK. It does not publish to npm or
deploy to Render.

Render's `autoDeployTrigger: checksPass` waits for the linked branch's CI
checks before deploying. This gates deployment, not merging. To enforce these
gates on pull requests, configure branch protection for `main` to require
`CI / tests-and-admin-build`, `CodeQL / sast-and-security-gate`, and
`Dependency audit / audit-root` plus `Dependency audit / audit-admin`.

## Dependency security

The `Dependency audit` workflow runs `npm audit` against both lockfiles on every
push, on pull requests targeting `main`, and every Monday at 08:00 India time.
A finding fails the relevant check; GitHub sends failure notifications according
to repository notification settings. Dependabot checks root npm, Admin npm,
and GitHub Actions dependencies weekly and opens update pull requests.

To receive Dependabot vulnerability alerts and automatic security-fix pull
requests, enable the dependency graph, Dependabot alerts, and Dependabot
security updates in the repository’s **Settings → Code security and analysis**.
These repository settings are required in addition to the checked-in
Dependabot configuration.

## Website structure

- `/` — landing page
- `/services`, `/freelancing`, `/estimator`, `/contact` — dedicated website pages
- `src/routes` and `src/controllers` — website routes and page rendering
- `src/data` — business details, services, and estimator values
- `views` — EJS pages and shared website layout
- `public` — CSS, JavaScript, images, and site metadata

## Admin panel documentation

The Admin panel's features, security rules, setup, and chronological change
history are maintained separately in
[docs/admin-panel.md](docs/admin-panel.md).

## Desktop and mobile app shortcut

On a supported desktop or mobile browser, open the HTTPS website and choose
**Install app** or **Add to Home Screen** from the browser menu. In desktop
Chrome or Edge, use the install icon in the address bar or choose **Install
page as app** from the browser menu. The shortcut uses the site manifest and
Hanvika icon; the service worker keeps the public home page and site assets
available when offline. This does not create a separately signed Android
application.
