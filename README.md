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

## Tests

```sh
npm test
```

## Render

The public website is deployed at
[`https://hanvikaits.onrender.com`](https://hanvikaits.onrender.com).
The root `render.yaml` contains the Node web service and health-check settings.
Its build installs PostgreSQL 18 client tools so database backups can use
`pg_dump`.
The repository includes a GitHub Actions workflow to ping the public health
endpoint every 10 minutes; scheduling begins after it reaches the default
branch. The Admin Uptime tab can also monitor public websites on configurable
5-minute-to-24-hour intervals and shows each site's latest status without
keeping check history.

## Continuous integration

The `CI` GitHub Actions workflow runs `npm run check` and
`npm run admin:build` on every push and on pull requests targeting `main`.
Render's `autoDeployTrigger: checksPass` waits for the linked branch's CI
checks before deploying. This gates deployment, not merging; blocking a merge
still requires branch protection for `main` with pull requests and the
`CI / tests-and-admin-build` status check required.

## Website structure

- `/` — landing page
- `/services`, `/freelancing`, `/estimator`, `/contact` — dedicated website pages
- `src/routes` and `src/controllers` — website routes and page rendering
- `src/data` — business details, services, and estimator values
- `views` — EJS pages and shared website layout
- `public` — CSS, JavaScript, images, and site metadata
