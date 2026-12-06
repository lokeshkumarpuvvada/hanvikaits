# Hanvika Admin Panel — Single Source of Truth

> **గమనిక:** ఈ ఫైల్ admin panel లక్ష్యం, features, security rules, setup, deployment,
> మరియు ఇంకా చేయాల్సిన పనులను ఒకేచోట ఉంచుతుంది. భవిష్యత్తులో admin panel మార్చే
> ముందు Copilot‌కి ఈ ఫైల్ చదివి, దీనికి అనుగుణంగా code మరియు documentation update
> చేయమని చెప్పండి.

## Copilot instructions for future changes

Before changing the admin panel, read this entire file and inspect the affected
code. Treat this document as the requirements and operational reference. Keep
it accurate when architecture, permissions, environment variables, deployment,
or editable website content changes. Do not expose, copy, or commit secrets.
Run the relevant tests and build before reporting completion. Do not push or
deploy unless the user explicitly asks. For every user-visible or
security-relevant change, add a dated step to the chronological change history
and refresh the current work handoff. Keep the public website README focused
on the website and link to this document instead of duplicating Admin feature
history.

## Goal

Provide one professional, secure control center for managing the Hanvika IT
Solutions website: review website activity, maintain public service content,
control administrator access, and review security events. The public website
must remain available and keep its existing Render address.

## Architecture and current status

- **Public website:** Express/EJS in the repository root; currently deployed at
  `https://hanvikaits.onrender.com`.
- **Admin frontend:** separate Next.js application in `admin/`.
- **Admin version:** `admin/package.json` is version `2.0.0`; the version is
  shown in the Admin page title and branding.
- **Admin API:** Express endpoints under `/api/admin` on the existing website
  service.
- **Browser URL:** production dashboard is intended to appear at
  `https://hanvikaits.onrender.com/admin`. The Express app proxies
  this path to the separate Next.js service so browser requests and the
  HttpOnly session cookie stay same-origin.
- **Persistent data:** PostgreSQL stores edited content, admin accounts,
  role-linked and separately invited page-client accounts and page grants, pending client revisions,
  page-view totals, audit events, monitored website URLs, check intervals, and
  each target's latest status. Uptime history is not stored.
- **Uptime checks:** GitHub Actions keeps the Hanvika Render service awake.
  The Express service checks admin-configured website targets on their
  selected intervals and stores only the latest result.
- **Current implementation status:** Admin-managed uptime targets and
  migration `010-uptime-targets.sql` are implemented. The Render website
  startup command runs `npm run admin:migrate` before starting the application.
  Production target configuration has not been independently checked.

## Admin panel change history

The following milestones are listed in chronological order. The commit IDs
make the source changes traceable; the feature descriptions below summarize
related commits rather than treating every small fix as a separate feature.

1. **2026-11-29 — Initial sign-in:** Added one-time email-code sign-in, then
   restored password sign-in for eligible non-Super-Admin accounts. Email-code
   and password authentication remain separate supported methods.
   (`faa73b3`, `23361d9`)
2. **2026-12-01 — Admin content and operations:** Added editable website
   content, dynamic explicitly opted-in database resources, secure page
   management, and encrypted database backup downloads.
   (`a8d7162`, `cca9767`)
3. **2026-12-01 — Account security:** Added self-service password and verified
   email changes with account session-version checks. (`03e3545`)
4. **2026-12-02 — Roles, themes, and workflows:** Added custom roles, API
   permission checks, theme controls, safe demo workflows, page publishing
   controls, and a scrollable Admin sidebar. Database backup failures now
   report safe diagnostics and verified TLS uses trusted roots.
   (`48b4276`, `af4010e`, `7131aba`, `d8f12d8`, `d8f6aaa`)
5. **2026-12-03 — Website operations and page layouts:** Added dedicated public
   website routes, configurable uptime monitoring, page subdomains, standalone
   page shells, and CI checks. (`06e17bc`, `1d8a339`, `f5dab8a`, `bd31d14`,
   `069c4f0`)
6. **2026-12-04 — Client portal and page workflow:** Added role-based and
   separately invited client access, page-specific grants, email verification,
   invitation codes, sign-in links, OTP resend, pending edits with Admin
   approval, reusable page templates, and private page-file management.
   (`10e0967`, `47fb06b`, `8e9d016`, `73ee730`, `d7782d1`, `29cdc95`,
   `3d4ce1b`, `d4bf3a2`, `1f08280`)
7. **2026-12-04 — Admin sign-in and editor experience:** Added single-use
   Admin email links/codes, improved the OTP email and paste flow, added
   content-aware theme recommendations, and refined Admin styling.
   (`d11739d`, `364a019`, `18e3f2c`, `081dbc6`, `ff9bd20`, `eda41c4`)
8. **2026-12-04 — Super Admin MFA:** Added protected-account handling,
   sequential email-code and authenticator verification, TOTP enrollment and
   recovery, and hiding protected Super Admin details from other admins.
   (`bcb6cfe`, `90f4664`, `7059ff7`, `8ab9a0e`)
9. **2026-12-05 — Phone approval and device management:** Fixed mobile sign-out,
   added Android push approval, trusted-phone registration/removal, registration
   and approval metadata, and the rule that at least one trusted phone must
   remain. Compatibility with older Service Workers was added to prevent
   approval expiry while existing phones update. (`19c606c`, `e7f9f2b`,
   `74a9ea3`, `b5c7f3e`). Registration and approval events now include device,
   IP, and browser details in Security Logs, visible only to the protected
   Super Admin.
10. **2026-12-05 — Super Admin-only permissions:** Restricted selected
    high-impact permissions to the protected Super Admin and added migration
    `023-super-admin-only-permissions.sql`. (`b5c7f3e`)
11. **2026-12-05 — 2FA Admin v2.0.0:** Bumped the Admin app version and displayed
    “2FA Admin Page” with its version in the page title and brand.
    (`26be3a3`)
12. **2026-12-05 — Session revocation review:** Found and fixed a gap where
    logout, CLI password reset, and account disable/reactivate could leave
    an already-issued JWT valid. Logout and those credential/status changes now
    increment `auth_version`. Commit `af00342` was pushed to `main`.
    `npm test` passed all 79 tests after this change. The production health and
    Admin page were reachable after the push, but those checks do not confirm
    that Render deployed this exact backend commit.
13. **2026-12-06 — Useful tools editor and official project links:** Added
    validated `/tools` page content management for built-in card presentation,
    visibility/order, display-only external cards, and official open-source
    release/source links. Public cards now expand for details; built-in tool
    behavior remains fixed. Added a versioned Windows installer build and
    release workflow. The installer builds locally; publication and production
    database persistence still require deployment/release verification.

## Current work handoff — 2026-12-06

- **Live verification:** The `2FA Admin Page v2.0.0` title/brand was verified
  on the production Admin page. A Super Admin push sign-in was approved and
  the authenticated account page loaded successfully.
- **Pushed changes:** The trusted-phone compatibility/device-management work
  and `2FA Admin Page v2.0.0` branding were pushed to `main`. The
  session-revocation fix and `SECURITY-REVIEW.md` were also pushed in
  `af00342`.
- **Production verification after `af00342`:** `/healthz` returned HTTP 200
  and `/admin` returned HTTP 200 with the v2.0.0 title. These checks confirm
  availability and branding, not the backend commit currently running.
  GitHub Actions status could not be retrieved, and the exact Render deploy
  commit was not independently confirmed. Do not treat the session-revocation
  fix as production-verified until that deployment is confirmed.
- **Security review boundary:** Source review found no other actionable issue
  in the reviewed code. It was not a production penetration test and does not
  verify the live database, environment variables, or proxy configuration.
- **Still unverified with real invitees:** Complete client invitation,
  sign-in-link delivery, assigned-page editing, and Admin approval through a
  real invited email have not been exercised end to end.
- **Tools page work:** The Admin Tools tab now edits the public tools catalog
  and official source/release cards through the existing `content.view` and
  `content.edit` permission model. Local sanitizer, page-render, and layout
  tests pass. The Windows v1.0.0 installer builds locally; no GitHub release
  or production database edit has been verified yet.

## CMS scope

Business/SEO details, phone and WhatsApp numbers, service area/location,
homepage quick links, service navigation labels/titles/summaries/feature
groups, approved illustration selection/alt text, estimator defaults/rates,
the Freelancing section heading, introduction, cards, and contact link label,
and the Useful Tools page catalog and open-source project links are editable.
Built-in tool behavior is not editable; custom cards only link to HTTPS
resources. The Home, Services, Freelancing, Cost Estimator, and Contact pages
have dedicated routes. Their main-menu tabs can be reordered
and individually shown/hidden; hidden content is retained.

Custom-page blocks can also be reordered. The public EJS page renders those
saved values when PostgreSQL is configured. Admins can create pages manually
from editable templates or read a public page's title and section headings to
generate and publish original content at `/pages/<slug>`. Published main-site
pages can optionally appear in public navigation.

### Theme

Authorized editors can set the public site's background, surface, text, and
accent colors. The API accepts only six-digit hex values and serves them
through a same-origin stylesheet; arbitrary CSS is not accepted.

### Database resources

The admin discovers explicitly opted-in PostgreSQL tables and columns at
runtime. It never exposes arbitrary tables by default.

### Database backups

A super administrator can request an AES-256-GCM encrypted SQL export streamed
to the browser. A passphrase-derived key and random salt/nonce are used for
each backup; the passphrase is not stored. The Render service does not retain
the dump. Keep the passphrase separately: a lost passphrase cannot be recovered.
Decrypt a downloaded `.sql.enc` file locally with
`node scripts/decrypt-database-backup.js <backup.sql.enc> <output.sql>`, which
prompts for the passphrase without echoing it and refuses to overwrite an
existing output file. Verified database TLS uses Node's trusted CA roots unless
`DATABASE_SSL_CA` provides an explicit certificate. Scheduled backups,
external backup storage, and restore are not implemented.

### Not included

Uploading arbitrary image files, logging WhatsApp messages as leads (the
current form only opens WhatsApp), and editing fixed interface labels/headings
that remain in EJS are not supported. Automated backups, durable backup
storage, restore, and domain/DNS provisioning are not enabled until their
providers and staging resources are configured.

## Admin sections

### 1. Overview and analytics

- Show total page views for the last 24 hours and 30 days.
- Allow a 7-, 30-, or 90-day chart range.
- Show popular page paths.
- Track the public homepage path and timestamp only; do not store visitor IP
  addresses or identity.
- Analytics require the PostgreSQL database to be configured and migrated.

### 2. Website content management

- Edit business name, SEO description, phone, WhatsApp number, location, and
  service area.
- Edit the homepage's four capability quick links.
- Edit every service's navigation label, section label, title, summary, feature
  headings/details/list items.
- Choose illustrations only from the approved static SVG library and edit
  their accessible descriptions. Arbitrary uploads are not accepted.
- Edit calculator defaults and INR rates; the public estimator uses these
  values when calculating quotes.
- Manage the `/tools` page title, introduction, category labels, and built-in
  cards, including their descriptions, expandable details, category, visibility,
  and display order. Built-in tool behavior and IDs remain fixed in code.
- Add display-only external HTTPS tool cards and manage open-source project
  cards, release/source links, license labels, installation notes, visibility,
  and order. The server rejects non-HTTPS links; custom cards cannot run code.
- Validate content on the server and only accept approved text fields.
- Preserve service IDs, image references, contact links, and other application
  data from mass assignment or arbitrary edits.
- Save content and its audit event in one database transaction.
- Once the database is enabled, edits are rendered by the public EJS website.
- Page management and themes are described in the dedicated sections below.
- **Not implemented:** arbitrary image uploads, managing WhatsApp inquiries
  as stored leads, and editing fixed UI labels/headings.

### 3. Database resources

- The admin discovers base tables in the PostgreSQL `public` schema that have
  an `admin-ui:<label>` table comment and at least one explicitly marked
  column. New opted-in tables and column changes appear in the dashboard
  without an application restart; the navigation refreshes every 60 seconds.
- Columns are hidden unless their comment is `admin-ui:read`,
  `admin-ui:read:<label>`, `admin-ui:write`, or
  `admin-ui:write:<label>`. Unmarked columns are never returned by the API.
- Tables and columns are read-only unless an individual column is marked
  `admin-ui:write:<label>`. Updates require a marked single-column primary
  key, are restricted to `super_admin`, `admin`, and `editor`, and are written
  to the security audit log. The interface does not create/delete records or
  run DDL.
- Only the first 100 rows are shown. System schemas and the core
  `admin_*`, `page_views`, `security_logs`, and `site_content` tables are
  excluded even if someone adds comments to them.
- General database resources remain read/update-only; page creation and
  archiving use the dedicated validated page API, not arbitrary SQL or DDL.
- Example opt-in for a new table:

  ```sql
  COMMENT ON TABLE public.projects IS 'admin-ui:Projects';
  COMMENT ON COLUMN public.projects.id IS 'admin-ui:read:Project ID';
  COMMENT ON COLUMN public.projects.title IS 'admin-ui:write:Title';
  COMMENT ON COLUMN public.projects.description IS 'admin-ui:write:Description';
  ```

- Opt in only data that is appropriate for dashboard users to view. Never
  mark secrets, credentials, authentication tokens, or sensitive personal
  data for display. Keep schema changes in reviewed migrations; comments only
  control which existing fields the dashboard may display/edit.

### 4. Team and role management

- A super administrator can create accounts, assign roles, and disable or
  reactivate other accounts. Roles with `users.manage` can also permanently
  remove accounts; built-in roles grant that permission only to
  `super_admin`.
- Administrators cannot change or remove their own account.
- `ADMIN_SUPER_ADMIN_EMAIL` identifies the sole protected Super Admin account.
  The migration promotes that account, demotes any other Super Admin accounts
  to `admin`, and creates a database uniqueness constraint. The protected
  account cannot be disabled, demoted, have its email changed, or be removed;
  its account actions are omitted from the Team members UI and enforced by the
  API and a PostgreSQL trigger.
- The protected Super Admin must complete phone authenticator-app setup before
  accessing the Admin panel. The first sign-in verifies a one-time email code
  and then an authenticator-app code; no password is required for Super Admin
  sign-in. Afterward, register up to five Android browsers from **My account**
  and allow notifications. Later sign-ins send an approval request to all
  enrolled devices; any one can approve. The API resolves the Super Admin email
  from `ADMIN_SUPER_ADMIN_EMAIL`; the email is not hardcoded in the Admin
  client. TOTP secrets and push subscriptions are encrypted in PostgreSQL;
  authenticator codes are one-time-use within their time window. Ten one-time
  recovery codes are shown once after enrollment and can be replaced in **My
  account**. Save them offline: each can bypass push once if every enrolled
  phone is unavailable. Single-factor email codes and sign-in links cannot
  create a full-access Super Admin session.
  `ADMIN_TOTP_ENCRYPTION_KEY` is a separate persistent secret used for
  authenticator-secret and push-subscription encryption, recovery-code hashing,
  and deterministic VAPID key derivation. Render generates it; local
  environments must configure a random value of at least 32 bytes. Keep it
  stable and backed up securely: changing it makes existing TOTP/recovery data
  unusable and requires re-registering push devices.
- New team invitations send a six-digit code that expires after 10 minutes.
  Invitation codes are hashed in the database, limited to five attempts, and
  rate-limited to three requests per email per 15 minutes.
- Permanent account removal revokes future sign-in. Existing security log
  records are retained; references to a deleted actor are set to null.
- The protected Super Admin is created or reconciled by `npm run admin:migrate`
  using the required `ADMIN_SUPER_ADMIN_EMAIL` configuration, not a public
  registration page.
- Each signed-in admin can update their own password and email from **My
  account**. Existing passwords must be confirmed before changing them;
  accounts that use email-code sign-in can set a password without an existing
  password. New email addresses must be confirmed with a six-digit code sent
  to that address. Codes expire after 10 minutes and allow at most five
  verification attempts. Changing either credential revokes other active
  sessions; the current browser receives a new session.
- Account and team controls include English and Telugu guidance. Passwords and
  email confirmation codes are never written to audit logs.

### 5. Pages and themes

- Pages are stored in the dedicated PostgreSQL `site_pages` table and rendered
  at `/pages/<slug>` only when published.
- Every new page asks whether it is connected to the main website or is a
  standalone/client page. Main-site pages retain the shared Hanvika header,
  footer, and optional navigation tab. Standalone pages render their own brand,
  header template, footer template, and optional section navigation without the
  main site's shared header/footer. Existing pages default to main-site layout.
- Standalone header choices are minimal brand, section navigation, and centered
  brand. Footer choices are simple, contact, and section links. Header/footer
  text and any footer link are bounded and validated; unsafe URLs and arbitrary
  HTML/CSS are rejected.
- Client portal authentication is API-only and uses hashed, single-use email
  sign-in links stored separately from Admin sessions, plus its own token
  issuer and HttpOnly cookie at `/admin/client` in production
  (`http://localhost:3001/client` locally). Admin team email verification and
  client portal sign-in links are separate steps; an Admin session is never
  accepted as a client portal session.
- Admin sign-in codes and Client Portal links expire after 10 minutes. Admin
  codes are consumed when explicitly submitted on the login page; Client Portal
  links are consumed only after the user explicitly continues, so email link
  scanners do not sign in or consume client links automatically.
- Client sign-in uses the same response for eligible and ineligible email
  addresses to prevent account enumeration. If no link arrives, the UI tells
  users to stop retrying and ask an administrator to verify their invitation,
  email verification, and role.
- Newly invited Admin team members are created only after the six-digit
  invitation code is verified. An Admin sign-in code also verifies an older
  account's email when it has not yet been verified. After verification, only
  `super_admin`, `admin`, `editor`, and `viewer` roles with no permissions
  beyond their built-in role grants are added to the client portal whitelist.
  Custom roles and roles with additional grants are excluded.
- Saving an active team account with an unverified email requests a fresh
  verification link. The Admin UI reports whether delivery succeeded, was
  rate-limited, or failed; the role save remains committed if email delivery
  fails.
- Approved team roles see every non-archived page without per-page setup.
  `pages.view` grants read-only access; `pages.edit` enables the client
  submission fields. Client submissions still require approval and do not
  publish directly.
- Separately invited client accounts still require one or more page grants.
  Each grant independently allows page content, standalone header/footer,
  and/or page title/URL editing. The API enforces the grants; header/footer
  access is available only for standalone pages.
- Client saves create a pending revision; the published page is not changed
  until an authorized page publisher approves it. Approval applies only the
  submitted, validated fields and rejects stale revisions if the page changed
  while the client edit was pending. Changing a client's access cancels their
  pending revisions; disabling the client revokes active sessions.
- Client edits do not create or publish pages, change page type, subdomain,
  navigation, publication status, or global site content. Admins retain the
  final publish/archive controls.
- Selecting a manual page template generates a unique subdomain label from the
  template name and page title; the label follows title edits until manually
  changed. Drafts remain private. Once published, everyone can view the page
  at `/pages/<slug>`. Editing is limited by the current role's `pages.edit`
  permission, while publishing and archiving require `pages.publish`.
- A page can reserve one unique subdomain label (for example,
  `service-page-network-support`). Without `CUSTOM_DOMAIN`, pages continue to
  work at `/pages/<slug>` and the label is inactive; choosing a template does
  not provision DNS or hosting by itself. When a custom root domain is
  available, set
  `CUSTOM_DOMAIN` on the website service and attach both the root and wildcard
  domain to that Render service; published pages with labels then resolve at
  `https://<label>.<CUSTOM_DOMAIN>/`. Reserved labels include `admin`, `api`,
  `mail`, and `www`.
- Render's `onrender.com` hostname cannot be used as a parent for custom
  subdomains because its DNS is managed by Render. Keep using page paths until
  you own a domain and configure its wildcard DNS. Render requires the root
  domain to point to the service as well as `*` for wildcard domains.
- The page builder provides 10 templates (blank, landing, service, information,
  contact, FAQ, portfolio, product, event, and course) in
  `admin/app/page-templates/`. Each template creates editable page blocks; its
  prompts are not factual claims. The title generates a URL slug automatically
  unless the editor changes it. All pages use the shared `/pages/<slug>` route
  and existing Render service; no per-page Render services are created.
- **Manage website pages** opens manual create/edit in a keyboard-accessible
  dialog and gives new pages a three-step setup guide. The list shows each
  page's status and URL. Published pages have a public View link; drafts can be
  previewed in a website-style private preview or published directly from the
  list with confirmation. Edit opens the form with Save controls. Successful
  publishing displays a clickable public URL in the editor or below the list,
  depending on where the publish action was started. Users with
  `pages.edit` can edit active pages, while users with
  `pages.publish` can publish drafts or remove them from the active list by
  archiving them. Archiving is reversible through Restore.
- Editors can save a draft for private preview or publish a complete page
  directly. Publishing or unpublishing requires `pages.publish`; built-in
  `editor` does not have this permission. The API rejects arbitrary HTML,
  unsupported block fields/types, oversized content, unsafe URLs, and invalid
  slugs. EJS escapes all rendered text.
- The built-in reader accepts a public HTTP/HTTPS HTML page on a standard port.
  It rejects credentials, query strings, fragments, redirects, non-public DNS
  results, and non-HTML or oversized responses. It extracts only the source
  title and headings, does not import images or full text, and creates original
  editable page copy. Creating from a reference requires both `pages.edit` and
  `pages.publish`, and publishes immediately.
- A blank navigation label keeps a published page out of the header menu.
  Standalone pages are never added to the main website navigation.
- `admin` and `super_admin` can archive and restore pages. Archived pages are
  removed from the public site; restore returns a page to draft, not directly
  to public. Custom roles can do this only if granted `pages.publish`.
- Page changes and archive/restore actions are recorded in the security log
  in the same database transaction.
- Client invitations, page access changes, sign-in link activity, edit submissions, and
  admin approval/rejection are audited. Client email addresses are not copied
  into audit details; client account IDs are used for attribution.
- Theme colors are global. Only background, surface, text, and accent colors
  are configurable; values must be six-digit hex colors. The public site
  applies them through a no-store, same-origin CSS response rather than inline
  CSS or user-supplied stylesheets.

### 6. Security and audit logs

Record:

- Sign-in-code requests, failed verification, and successful sign-ins (never
  record codes or JWTs).
- Website content publishing.
- Database backup download requests.
- Page creation, edits, publishing, archiving, and restoration.
- Admin account creation and role/status changes.
- Account removal and API/agent workflow create, update, delete, and run events.
- Uptime target creation, interval changes, and removal (not individual checks).
- Password changes, email-change requests and completed email changes. Do not
  record passwords, confirmation codes, or email values in event details.

Logs are timestamped, retained in PostgreSQL, and visible to roles with
`logs.view` (granted to the built-in `admin` and `super_admin` roles). Do not
store unnecessary personal data in event details. Trusted-phone registration
and push approval records include their timestamp, device identifier, IP, and
browser/device user agent. These event details are visible only to the protected
Super Admin; other log viewers see the event without its details.

## Roles and permissions

| Role | Analytics | View content | Edit content | Manage pages | Publish/archive | Security logs | Manage team | Workflows |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `super_admin` | Yes | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| `admin` | Yes | Yes | Yes | Yes | Yes | Yes | No | No |
| `editor` | Yes | Yes | Yes | Yes | No | No | No | No |
| `viewer` | Yes | Yes | No | View only | No | No | No | No |

All authenticated roles can update only their own sign-in email and password;
team controls require `users.manage` (granted to the built-in
`super_admin` role).
Enforce permissions in the Express API for every request. Frontend navigation
visibility is only a usability feature, never the authorization boundary.
All authenticated roles can view page records. `pages.edit` permits draft
creation and editing; `pages.publish` permits public status transitions and
archive/restore. `integrations.manage` is granted to `super_admin` by default.
The local page-review demo also requires `pages.view`.
Page clients are not admin roles and are stored separately. Their grants are
page-specific and field-specific; the Admin role matrix does not grant those
client permissions.

### 7. API and agent workflows

- Workflows are stored in PostgreSQL and start disabled. Users with
  `integrations.manage` can add, rename, enable/disable, run, and remove the
  supported demo templates.
- The read-only API demo makes a fixed HTTPS `GET` request to the
  JSONPlaceholder tasks endpoint, rejects redirects, applies a timeout and
  response-size limit, and stores no credentials. It does not send user content
  or perform write actions.
- The page-review agent is a local rule-based demo, not an external AI service.
  It reads a selected page and returns content checks; it does not edit,
  publish, or archive pages. Running it also requires `pages.view`.
- Migration `008-admin-workflows.sql` creates the workflow table, seeds both
  templates disabled, and grants `integrations.manage` to the built-in
  super-administrator role. These workflows require no new environment keys.
- Migration `010-uptime-targets.sql` stores monitored website settings and the
  latest check result without retaining check history.
- Migration `011-page-shells.sql` stores the page type and standalone
  header/footer template settings; existing pages are marked as main-site pages.

### 8. Uptime monitor

- Admins can add up to 25 public HTTP/HTTPS websites, choose an interval from
  5 minutes to 24 hours, check a target immediately, change its interval, or
  remove it. Only roles with `integrations.manage` can change targets;
  `dashboard.view` allows viewing status and checking a target.
- The target list shows each URL, its check interval, and a LIVE or DOWN status;
  check timestamps, response times, and HTTP codes are not displayed there.
- The Express service polls for due targets once per minute. Requests do not
  follow redirects and only connect to public IP addresses; localhost, private
  addresses, credentials, query strings, and URL fragments are rejected.
- PostgreSQL stores each target URL, interval, and latest check status,
  response time, HTTP status, and timestamp. Older checks are overwritten;
  there is no uptime history.
- A GitHub Actions workflow separately requests the Hanvika service's
  `/healthz` endpoint every 10 minutes and retries once to wake Render. This
  keeps the website service active so its interval checks can run; page
  subdomains share that service. The separate Next.js admin service is not
  pinged.
- The GitHub workflow starts after it is pushed to the default branch and
  Actions is enabled. The repository variable `UPTIME_URL` controls the
  keep-alive endpoint and defaults to
  `https://hanvikaits.onrender.com/healthz`.
- Regular pings can prevent idle sleep, but consume Render Free instance hours
  (about 720 hours per month for a continuously warm service). Render shares
  750 free hours across workspace services, including the separate admin
  frontend. Pings cannot prevent platform restarts or guarantee uninterrupted
  uptime.

## Security rules

- Team members can use a six-digit email code verified on the same page.
  Codes are single-use, expire after 10 minutes, are stored as HMAC hashes, and
  allow at most five verification attempts. The API returns a generic response
  for valid email addresses to prevent account enumeration.
- The first protected Super Admin sign-in uses a one-time email code followed
  by a six-digit authenticator-app code. The API sends the email code to the
  address configured in `ADMIN_SUPER_ADMIN_EMAIL`; the Super Admin login form
  does not accept or contain that address. After enrolling Android browser
  notifications in **My account**, later sign-ins require approval on one of
  the registered devices. Email-code-only or authenticator-only steps cannot
  create a full-access session.
- Password sign-in is disabled for the protected Super Admin. Password-like
  database columns are never displayed as generic Admin resources.
- Existing password hashes are preserved but are not used for protected
  Super Admin sign-in. An unconfigured protected account can use its email code
  only to enter a restricted setup session and enroll the authenticator; that
  session cannot access Admin features.
- Code requests and verification are rate-limited; only three codes per account
  may be sent within 15 minutes.
- Passwords are stored as salted scrypt hashes and password sign-in attempts
  are rate-limited. Authenticated admins may change their password in **My
  account** after confirming their current password. Passwords must be 12–128
  characters. Never store plaintext passwords in source control or permanent
  production environment settings.
- The protected Super Admin's authenticator secret is encrypted with
  `ADMIN_TOTP_ENCRYPTION_KEY`; recovery-code hashes and encrypted push
  subscriptions use the same persistent key. Keep it stable and backed up
  securely. TOTP codes are replay-protected. Recovery codes are random,
  single-use, and displayed only once during enrollment or replacement.
- Email changes require a current-password check when the account has a
  password, plus a one-time confirmation code delivered to the proposed new
  email. Codes are HMAC-hashed, single-use, rate-limited, and expire after 10
  minutes. Email/password change actions are recorded without secret values.
- Credential changes increment the account's session version, invalidating
  previously issued admin tokens while refreshing the current browser session.
- Admin role/status changes and CLI password resets also increment
  `auth_version`. Logout verifies the current signed token and increments that
  version before clearing the cookie, invalidating all admin sessions for that
  account. A stale or invalid token cannot revoke a newer session.
- Older database migrations removed the previous password hashes. Those old
  passwords cannot be recovered; set a new password with the setup command.
- JWTs are signed with `JWT_SECRET`, expire after two hours, and are stored only
  in an HttpOnly, SameSite cookie (`Secure` in production).
- Load the user's current active status and role from PostgreSQL on each
  authenticated API request; do not trust a role supplied by the browser.
- Email delivery uses the website/API service's configured SMTP provider.
- Login-code requests use a generic response so the API does not reveal
  whether an email belongs to an active admin.
- Mutating API requests require an exact `Origin` match with `ADMIN_ORIGIN`;
  CORS also allows only that origin.
- Use parameterized SQL, server-side content allowlists, and database
  transactions for content/account changes and their audit records.
- Keep demo integrations disabled until explicitly enabled. Never accept
  browser-supplied API URLs or credentials for the fixed demo, and do not send
  page contents to external AI providers.
- Permanent account removal must reject self-removal, block removal of any
  Super Admin, and retain audit history. The configured sole Super Admin is
  also protected by a database trigger and unique index.
- Page file uploads are private server-side files, not public static assets.
  Admin access requires the `pages.files.manage` Team & roles permission; that
  permission also allows viewing basic page-list metadata to find files, while
  reading page content still requires `pages.view`.
  external clients can only access files for pages assigned to their account.
  Configure `PAGE_FILES_DIR` on a persistent mounted disk in production
  because the default storage directory and Render free filesystems are
  ephemeral. ZIP packaging deletes only the included uploaded files and their
  metadata after the server finishes sending the archive; this does not prove
  the recipient saved it and is not forensic secure erasure.
- Never render admin-authored HTML directly. Validate page blocks and links on
  the server, render text with EJS escaping, and only accept six-digit hex
  values for custom theme colors.
- Do not expose a free-form SQL console or change live database/cloud/domain
  targets from a normal settings save. Any future restore must target a
  separately configured staging database, validate the backup first, and
  require a distinct super-admin confirmation and audit event.
  - Database exports are restricted to `super_admin`, require the configured
    admin origin, use the server-configured `DATABASE_URL`, and never accept
    connection details from the browser. Stream SQL directly to the response;
    never keep backup copies on the Render service's ephemeral filesystem.
- Require HTTPS for production admin/API origins and admin proxy targets.
- `JWT_SECRET`, `DATABASE_URL`, and `ADMIN_APP_URL` are secrets/configuration;
  keep them out of source control. `.env` and `.env.local` are local-only and
  ignored by Git.
- If security rules or auth behavior change, update this section and add
  regression tests.

## Main API routes

- `POST /api/admin/auth/request-code` — rate-limited email-code request.
- `POST /api/admin/auth/verify-code` — rate-limited, single-use code check.
- `POST /api/admin/auth/verify-invitation-code` — verify a new team member's
  single-use invitation code.
- `POST /api/admin/auth/request-link` and
  `POST /api/admin/auth/verify-link` — request and consume a single-use Admin
  sign-in link.
- `POST /api/admin/auth/password` — rate-limited legacy password sign-in for
  non-Super-Admin accounts; password sign-in is disabled for the protected
  Super Admin.
- `POST /api/admin/auth/super-admin/request-code` — send an email code to the
  configured protected Super Admin address without accepting an email from the
  client.
- `POST /api/admin/auth/super-admin/verify-email-code` — verify the first
  Super Admin sign-in factor and create a short-lived restricted challenge.
- `POST /api/admin/auth/super-admin/verify-totp` — complete sign-in with the
  authenticator code or an unused recovery code.
- `POST /api/admin/auth/super-admin/push/request`,
  `/status`, and `/decision` — create, poll, and approve/reject a short-lived
  push sign-in challenge without sending an email address in the request.
- `GET` and `POST /api/admin/auth/super-admin/push/devices`, plus
  `GET /api/admin/auth/super-admin/push/public-key` — read the registered
  device count, enroll a browser push subscription, and obtain the public
  VAPID key.
- `POST /api/admin/auth/super-admin/push/recovery` — consume a single-use
  recovery code when push approval is unavailable.
- `POST /api/admin/auth/totp/recovery-codes` — replace and display the
  protected account's one-time recovery codes.
- `POST /api/admin/auth/totp/setup` and
  `POST /api/admin/auth/totp/verify-setup` — restricted Super Admin
  authenticator enrollment.
- `POST /api/admin/auth/logout` — revoke sessions for the current valid token's
  account by incrementing `auth_version`, then clear the session cookie.
- `GET /api/admin/auth/me` — current active user and role.
- `POST /api/admin/profile/password` — update the signed-in user's password.
- `POST /api/admin/profile/email/request-code` and
  `POST /api/admin/profile/email/verify-code` — verify and update the
  signed-in user's email address.
- `GET /api/admin/dashboard?days=7|30|90` — analytics.
- `GET /api/admin/content` and `PUT /api/admin/content` — view/publish website
  settings, quick links, services, approved images, estimator values, theme
  colors, and homepage section visibility.
- `GET /api/admin/pages` — list pages for authenticated users.
- `GET /api/admin/pages/:id` — read a page for editors and administrators.
- `GET|POST /api/admin/pages/:id/files` — list or upload private files for a
  page; requires `pages.files.manage`.
- `GET /api/admin/pages/:id/files/package` — download a page ZIP and remove
  successfully transferred included files and metadata; requires
  `pages.files.manage`.
- `GET /api/admin/page-files/:slug` — download one page file by its private
  URL slug; requires `pages.files.manage`.
- `POST /api/admin/pages` and `PATCH /api/admin/pages/:id` — create or edit pages
  for roles with `pages.edit`; publishing requires `pages.publish`.
- `POST /api/admin/pages/from-reference` — read a public page and generate and
  publish an original page; requires both `pages.edit` and `pages.publish`.
- `GET|POST /api/admin/page-clients`, `PUT /api/admin/page-clients/:id/access`,
  `PATCH|DELETE /api/admin/page-clients/:id` — invite external page clients and
  manage assigned pages, allowed fields, and account status; requires
  `users.manage`.
- `GET /api/admin/page-client-edits` and
  `POST /api/admin/page-client-edits/:id/review` — review client submissions;
  requires `pages.publish`.
- `POST /api/admin/client/auth/request-link` and
  `POST /api/admin/client/auth/verify-link` — check the client portal whitelist
  and perform separate single-use email-link sign-in.
  `GET /api/admin/client/pages` lists role-authorized pages for verified Admin
  team accounts or assigned pages for external clients.
  `GET /api/admin/client/pages/:id/files` and
  `GET /api/admin/client/page-files/:slug` list or download files only for
  pages assigned to the client; Admin team access also requires
  `pages.view` and `pages.files.manage`.
  `POST /api/admin/client/pages/:id/submit` submits permitted changes for approval.
- `DELETE /api/admin/pages/:id` — archive a page; `POST
  /api/admin/pages/:id/restore` — restore it as a draft. Both are restricted
  to `super_admin` and `admin`.
- `GET /pages/:slug` — render a published public page.
- `GET /site-theme.css` — serve validated public theme colors.
- `POST /api/admin/backups/download` — stream a passphrase-encrypted SQL
  database export to `super_admin`; record the request without logging the
  passphrase.
- `GET /api/admin/resources` and `GET /api/admin/resources/:resourceId` —
  list opted-in database resources and view their approved columns.
- `PUT /api/admin/resources/:resourceId/:rowId` — update explicitly writable
  fields on an opted-in record.
- `GET /api/admin/logs` — latest security events.
- `GET /api/admin/users`, `POST /api/admin/users`, `PATCH /api/admin/users/:id`,
  and `DELETE /api/admin/users/:id` — team controls for roles with
  `users.manage`; built-in roles grant this only to `super_admin`.
- `GET /api/admin/workflows`, `POST /api/admin/workflows`,
  `PATCH|DELETE /api/admin/workflows/:id`, and
  `POST /api/admin/workflows/:id/run` — safe demo workflow management and
  manual execution for roles with `integrations.manage`.
- `GET /api/admin/uptime/targets` — view current target settings and status.
- `POST /api/admin/uptime/targets` — add a public website and check interval.
- `POST /api/admin/uptime/targets/:id/check` — check now and replace the
  target's latest status.
- `PATCH /api/admin/uptime/targets/:id` — update the check interval.
- `DELETE /api/admin/uptime/targets/:id` — stop monitoring a target.

Apply migrations before deploying code that depends on them; Render runs
`npm run admin:migrate` before application startup. For manual environments,
run it against the configured PostgreSQL database.
Set `ADMIN_SUPER_ADMIN_EMAIL` to the protected account in local and deployment
environment settings before running the migration. The migration reconciles
the database account roles and must be run only against the intended database.
Migrations `005-admin-email-change.sql` and
`006-admin-session-version.sql` respectively create the email-change
verification table and enable token revocation when credentials change.
Migration `008-admin-workflows.sql` creates the safe demo workflow registry and
adds its permission to the built-in super-administrator role.
Migration `010-uptime-targets.sql` creates the monitored website configuration
and latest-status table.
Migration `011-page-shells.sql` adds the main/standalone page type and
standalone header/footer settings. Migration `012-page-clients.sql` creates
the client accounts, legacy OTP challenges, page grants, and approval queue.
Migration `013-admin-client-portal-role-auth.sql` adds Admin email verification
and links eligible team accounts to role-based client portal access.
Migration `016-page-client-login-links.sql` adds single-use client sign-in links.
Migration `017-admin-login-links.sql` adds single-use Admin sign-in links.
Migration `019-admin-invitation-otp-and-super-admin.sql` adds invitation-code
storage and database-level protection for the configured Super Admin account.
Migration `020-admin-totp-mfa.sql` adds encrypted authenticator storage and
single-use recovery-code records. Migration `021-admin-push-approval.sql` adds
encrypted trusted-device subscriptions and short-lived push login challenges.
Migration `022-admin-push-device-metadata.sql` records the IP address and
browser/device user agent used when each trusted phone is registered and when it
approves a sign-in. Super Admins can remove phones, but at least one trusted
phone must remain registered.
Migration `023-super-admin-only-permissions.sql` removes Super Admin-only
permissions from other roles; the API also filters and rejects those
permissions so custom roles cannot regain them.

## Environment variables

| Variable | Used by | Purpose |
|---|---|---|
| `DATABASE_URL` | Express/API and setup scripts | PostgreSQL connection string |
| `DATABASE_SSL=true` | Express/API and setup scripts | Enable verified TLS; database backups use Node's trusted CA roots |
| `DATABASE_SSL_CA` | Express/API and setup scripts | Optional provider CA certificate for verified TLS |
| `JWT_SECRET` | Express/API | Random signing key of at least 32 bytes |
| `ADMIN_ORIGIN` | Express/API | Exact browser origin allowed to sign in and make admin changes |
| `ADMIN_APP_URL` | Express website | HTTPS origin of the separately deployed Next.js service |
| `NEXT_PUBLIC_API_URL` | Next.js build/runtime | Public website/API origin; use `http://localhost:3000` locally |
| `NEXT_BASE_PATH` | Next.js build/runtime | `/admin` in production; leave empty for local port 3001 |
| `ADMIN_EMAIL` | Bootstrap script | Initial admin email |
| `ADMIN_SUPER_ADMIN_EMAIL` | Express/API and migration | Required email for the protected sole Super Admin |
| `ADMIN_TOTP_ENCRYPTION_KEY` | Express/API | Persistent random secret (at least 32 bytes) for TOTP, recovery codes, encrypted push subscriptions, and derived VAPID keys |
| `ADMIN_PASSWORD` | Password setup script | Temporary password for `admin:set-password`; remove after use |
| `ADMIN_EMAIL_PROVIDER` | Express/API | `smtp` (default) or `gmail-api` |
| `GOOGLE_OAUTH_CLIENT_ID` | Express/API | Google OAuth client ID |
| `GOOGLE_OAUTH_CLIENT_SECRET` | Express/API | Google OAuth client secret; keep secret |
| `GOOGLE_OAUTH_REFRESH_TOKEN` | Express/API | Gmail API refresh token; keep secret |
| `GMAIL_FROM` | Express/API | Authorized Gmail sender address |
| `SMTP_HOST` | Express/API | SMTP server hostname when using SMTP |
| `SMTP_PORT` | Express/API | SMTP port (typically 465 or 587) |
| `SMTP_SECURE` | Express/API | `true` for implicit TLS (usually port 465); otherwise STARTTLS (usually 587) |
| `SMTP_USER` | Express/API | SMTP account username |
| `SMTP_PASSWORD` | Express/API | SMTP credential or provider app password; keep secret |
| `SMTP_FROM` | Express/API | Authorized sender name and email address when using SMTP |
| `UPTIME_URL` | GitHub Actions repository variable | Optional public HTTPS `/healthz` endpoint to ping; defaults to the Render website |

Generate independent signing and authenticator-encryption secrets locally with:

```sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Use the command twice and keep `JWT_SECRET` and
`ADMIN_TOTP_ENCRYPTION_KEY` different.

## Local setup

Database backup requires PostgreSQL client tools matching the database server's
major version. The configured Neon database uses PostgreSQL 18. On Windows,
install PostgreSQL 18 or set `PG_DUMP_PATH` to its absolute `pg_dump.exe` path.

1. Install root dependencies. Fill in the ignored `.env.local` file in the
   repository root (copy `.env.example` there if it is missing). The root
   service and admin setup scripts load `.env.local` first, then `.env`;
   existing process environment variables take precedence.
2. Set `DATABASE_URL`, `DATABASE_SSL` as needed, `JWT_SECRET`,
   `ADMIN_TOTP_ENCRYPTION_KEY` to a separate random secret,
   `ADMIN_ORIGIN=http://localhost:3001`, `ADMIN_EMAIL`, and
   `ADMIN_SUPER_ADMIN_EMAIL` to the same protected account in `.env.local`.
3. For Gmail delivery, enable two-step verification, then create an App
   Password in the Google Account's **Security → App passwords** settings.
   Copy the generated value privately; do not use your regular Gmail password.
4. Add these SMTP settings to the repository-root `.env.local`, replacing
   both email placeholders and the app-password placeholder locally:

   ```dotenv
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=465
   SMTP_SECURE=true
   SMTP_USER=your-address@gmail.com
   SMTP_PASSWORD=your-google-app-password
   SMTP_FROM="Hanvika Admin <your-address@gmail.com>"
   ```

   Do not paste the app password into chat or commit `.env.local`. For another
   provider, use its SMTP hostname, port, TLS mode, username, password, and an
   authorized sender address.

   Render Free web services block outbound SMTP traffic on ports 25, 465, and
   587. To keep the Free plan and send through Google, use Gmail API over HTTPS:

   ```dotenv
   ADMIN_EMAIL_PROVIDER=gmail-api
   GOOGLE_OAUTH_CLIENT_ID=your-google-oauth-client-id
   GOOGLE_OAUTH_CLIENT_SECRET=your-google-oauth-client-secret
   GOOGLE_OAUTH_REFRESH_TOKEN=your-google-oauth-refresh-token
   GMAIL_FROM=your-address@gmail.com
   ```

   In Google Cloud, enable the Gmail API, create an OAuth client, and authorize
   the `https://www.googleapis.com/auth/gmail.send` scope for the sending
   account to obtain a refresh token. Keep all OAuth credentials private and
   store them only in environment settings.
5. Run `npm run admin:migrate` to create/update the schema and seed current
   website content.
6. Run `npm run admin:create-user` to create the initial admin account if it
   does not already exist. The email must be able to receive sign-in codes.
7. If a password is needed for account maintenance,
   temporarily set
   `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the ignored repository-root
   `.env.local`, then run `npm run admin:set-password`. Choose a new password
   of 12–128 characters. Remove `ADMIN_PASSWORD` from `.env.local` afterward.
   The command hashes the password before saving it. Passwords removed by an
   older migration cannot be restored; choose a new one.
8. In another terminal, enter `admin/`, install its dependencies, copy
   `admin/.env.example` to `admin/.env.local`, and run `npm run dev`.
9. Open `http://localhost:3001` for the dashboard and
   `http://localhost:3000` for the public site.

The root `server.js` and setup scripts load the ignored root `.env.local` (or
`.env`); Next.js loads `admin/.env.local` (or `admin/.env`). Without `DATABASE_URL`, the public site uses its checked-in
content and admin API requests report the missing database configuration.

### Database URL troubleshooting

If `npm run admin:migrate` reports a missing password or URL, set the complete
Neon connection string in `DATABASE_URL` inside the repository-root
`.env.local`. Copy it from Neon **Connect → Connection string**; do not copy
only the `psql` command, host, or sample placeholder. Keep the string private.
The migration command validates the URL before connecting and reports a
non-secret setup error when required parts are missing.

## Render deployment and free-account guidance

Free plans, quotas, and product terms change; verify current availability before
creating accounts or services. GitHub hosts the source repository; Render hosts
the website/admin services; a PostgreSQL provider such as Neon may provide the
database.

Render's native Node runtime includes `postgresql-client` at build time and
runtime, including `pg_dump` and `pg_restore`; no extra install step is needed
for those commands on Render.

1. **Render account:** visit `https://render.com/`, choose **Get Started**, and
   sign in with the GitHub account that can access this repository. Approve
   repository access if prompted. Keep the existing
   `hanvika-it-solutions` Node service.
2. **PostgreSQL account:** create a free account with a PostgreSQL provider
   whose current plan meets the project's needs (for example
   `https://neon.tech/`), verify the email, create a project, and copy its
   private connection string. Never add that string to GitHub.
3. **Initialize the database first:** set its connection string, required TLS
   options, `ADMIN_EMAIL`, and `ADMIN_SUPER_ADMIN_EMAIL` (the protected
   account's email) in local `.env.local`, then run `npm run admin:migrate`.
   `npm run admin:create-user` can be used afterward to ensure that protected
   account exists.
4. **Create the Next.js service in Render:** select this repository and branch,
   set **Root Directory** to `admin`, **Build Command** to
   `npm ci && npm run build`, and **Start Command** to `node server.js`. Use a
   free plan if currently available. Set
   `NEXT_PUBLIC_API_URL=https://hanvikaits.onrender.com` and
   `NEXT_BASE_PATH=/admin`; deploy and copy the new service's HTTPS origin.
5. **Configure the existing website/API service:** set `DATABASE_URL`,
   `DATABASE_SSL=true` when needed, a newly generated `JWT_SECRET` and
   persistent `ADMIN_TOTP_ENCRYPTION_KEY` (the repository blueprint generates
   this key),
   `ADMIN_ORIGIN=https://hanvikaits.onrender.com`, `ADMIN_APP_URL`
   to the new admin service's HTTPS origin, `ADMIN_SUPER_ADMIN_EMAIL` to the
   protected account's email, and the Gmail API OAuth variables listed above.
   These email settings belong on the website/API service, not only the
   Next.js service.
6. Save and redeploy both services. Open
   `https://hanvikaits.onrender.com/admin`. The domain remains the
   existing Render subdomain; no purchased custom domain is required.

To enable page subdomains after purchasing a domain, add the root domain and
its wildcard (`*.example.com`) to the existing website service in Render,
configure the DNS records Render provides (including the wildcard CNAME), set
`CUSTOM_DOMAIN=example.com` on that service (and locally in `.env.local` when
testing), and redeploy. Do not set
`CUSTOM_DOMAIN` to the service's `onrender.com` address.

To enable the scheduled uptime ping, push `.github/workflows/uptime-ping.yml`
to the repository's default branch and ensure GitHub Actions is enabled. No
extra GitHub secret is required. Admin-managed target settings require the
migrated PostgreSQL database; the configured Render startup command applies
migrations before starting the uptime scheduler. GitHub sends workflow failure
notifications according to the repository owner's notification settings.

If GitHub is not used as the code host, create an account with a platform that
supports GitLab or deployable builds, connect/upload the repository, and use
the same build commands and environment variables. Free private-repository
support and quotas vary; check the provider's current account and plan screens.

## Change checklist

For any future admin feature:

1. Update this document first if the requested behavior changes the agreed
   scope, access rules, data, or deployment.
2. Implement the API permission check and input validation before relying on
   the UI.
3. Persist important settings/events in PostgreSQL; avoid ephemeral memory.
4. Keep public website rendering consistent with editable content.
5. Add focused tests for authorization, validation, persistence, and failure
   behavior.
6. Run `npm run check`, `npm run admin:build`, and `npm audit`.
7. Update this file so the next Copilot session has the complete context.
8. Do not push/deploy or set production secrets without the user's explicit
   instruction and approval.
