# Hanvika IT Solutions

## Deploy to Render

This repository includes a Render Blueprint in `render.yaml`. In Render, choose
**New + > Blueprint**, connect this GitHub repository, and deploy the
`hanvika-it-solutions` web service. Render will install the dependencies, run
`npm start`, and use `/` for its health check.

To run locally, use `npm install` followed by `npm start`; the site is served at
`http://localhost:3000`.

## Custom domain

The Render Blueprint is configured for `hanvikaitsolutions.com`. Register the
domain, add it under the service's **Settings > Custom Domains** in Render, then
configure the DNS records Render provides and verify the domain.
