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
[`https://hanvika-it-solutions.onrender.com`](https://hanvika-it-solutions.onrender.com).
The root `render.yaml` contains the Node web service and health-check settings.

## Website structure

- `src/routes` and `src/controllers` — website routes and page rendering
- `src/data` — business details, services, and estimator values
- `views` — EJS pages and shared website layout
- `public` — CSS, JavaScript, images, and site metadata
