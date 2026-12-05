# Security Review Summary

Date: 2026-12-05

## Scope and limitations

Reviewed the admin authentication and 2FA flows, session validation and logout, trusted-device handling, role and permission enforcement, client portal and file access, API responses, public-page rendering, and security-related configuration.

This was a source-code review with local automated tests. No credentials were used, no exploit reproduction or production penetration testing was performed, and the live deployment's database, environment variables, proxy, and deployed code were not independently verified.

## Finding

### Medium: existing admin sessions were not consistently revoked

An admin JWT can remain usable until its two-hour expiry when an account is disabled and then reactivated, when the CLI password-reset script changes the password, or after logout if a copy of the token exists. The middleware checks the account's `auth_version`, but these paths did not always increment it.

**Status: fixed in the current worktree.**

- Admin role/status changes now increment `auth_version` when the values change.
- CLI password resets increment `auth_version`.
- Logout verifies a signed, unexpired token and conditionally increments `auth_version` before clearing the cookie. This revokes all current admin sessions for that account, not only the browser's session.
- Regression tests cover logout, disable/reactivation, and CLI password-reset revocation.

## Review outcome

No other actionable issue was identified in the reviewed source. The trusted-device safeguard that prevents removing the final registered device remains in place.

Validation after the fix: `npm test` passed, 79 tests total.

The fix was pushed to `main` in commit `af00342`. After the push, `/healthz`
and `/admin` returned HTTP 200, but these checks do not confirm which backend
commit Render is running. The exact production deployment and the fix's live
session-revocation behavior remain unverified.
