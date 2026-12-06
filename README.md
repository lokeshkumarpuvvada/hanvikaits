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

The `/tools` speed test also links to the versioned Windows installer. It opens
the online tools page in a dedicated app window and requires internet access.
Build locally with `npm ci --prefix desktop` and
`npm run dist:win --prefix desktop`; tagged releases attach the installer to
GitHub Releases.

## Tests

```sh
npm test
```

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
endpoint every 10 minutes; scheduling begins after it reaches the default
branch.

## Continuous integration

The `CI` GitHub Actions workflow runs `npm run check` and
`npm run admin:build` on every push and on pull requests targeting `main`.
Render's `autoDeployTrigger: checksPass` waits for the linked branch's CI
checks before deploying. This gates deployment, not merging; blocking a merge
still requires branch protection for `main` with pull requests and the
`CI / tests-and-admin-build` status check required.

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
