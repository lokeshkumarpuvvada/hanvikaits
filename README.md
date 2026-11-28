# Hanvika IT Solutions

Production website built with Node.js, Express, and EJS.

## Requirements

- Node.js 20 or newer
- npm

## Run locally

```sh
npm ci
npm start
```

Open `http://localhost:3000`. For automatic restarts during development, use
`npm run dev`.

## Tests

```sh
npm test
```

## Architecture

- `src/routes` defines HTTP routes.
- `src/controllers` handles page and health-check requests.
- `src/data` contains business, service, gallery, and estimator data.
- `views` contains the EJS pages and shared partials.
- `public` contains CSS, JavaScript, images, sitemap, and verification files.

## Render deployment

The root `render.yaml` configures the Node web service, health check, and
deployment commands. Connect this repository to Render as a Blueprint; Render
runs `npm ci` and `npm start`.
