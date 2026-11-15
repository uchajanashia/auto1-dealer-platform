# Admin authentication and vehicle management v1

The database profile adds authentication and persistent manual listings. Standalone remains a closed, empty foundation environment.

## Session and CSRF

1. GET /api/v1/auth/csrf → {headerName, token}. Keep the token in memory only.
2. POST /api/v1/auth/login, form URL encoded username/password, with the supplied CSRF header and same-origin cookies.
3. Success 200 → auth-user.schema.json; invalid credentials 401. Rate-limited attempts return 429.
4. Fetch a fresh CSRF token after login; Spring changes session identity and invalidates the old token.
5. GET /api/v1/auth/me returns the current identity or 401.
6. POST /api/v1/auth/logout with CSRF → 204. Fetch a new token before the next login.

Passwords and session identifiers must never be placed in URL parameters or browser storage. Session cookies are HttpOnly; Secure is enabled for HTTPS deployment. Invalid/missing CSRF receives 403 even when a write request is anonymous.

## Administrative listings

All routes below start /api/v1/admin/listings and require an authenticated session.

| Method | Path | Result |
| --- | --- | --- |
| GET | ?page=0&size=20&q=&status= | {items, total, page, size}; each item admin-listing.schema.json |
| GET | /{id} | Listing or 404 |
| POST | / | Create editable fields, return 201 DRAFT |
| PUT | /{id} | Replace editable fields with expected revision, return updated listing |
| POST | /{id}/publish | {revision}, return PUBLISHED |
| POST | /{id}/hide | {revision}, return HIDDEN with suppression |
| POST | /{id}/delete | {revision}, soft delete with suppression |
| POST | /{id}/restore | {revision}, restore to DRAFT, not PUBLISHED |

Editable fields: title, make, model, year, price, currency, mileageKm, fuelType, transmission, location, description, imageUrl.

Create/update cannot set identity, source ownership, status or suppression directly. Price is a decimal string, not a JS floating-point amount. Unknown price/currency may be null. Images are URLs only in this milestone, not uploaded files. Text is rendered as text, not trusted HTML.

OWNER/ADMIN/MANAGER can mutate; ANALYST can read. Conflicting revision returns 409; validation returns 400; missing listing returns 404. Soft-deleted listings are visible in authorized administrative searches, not the public API. Restore precedes any new publish.

## Public read side

GET /api/v1/catalog keeps catalog.schema.json. Only PUBLISHED records are visible. GET /api/v1/catalog/{id} returns full vehicle fields, lowercase status published, without administrative revision; nonpublic and missing records return 404.

## Deferred work

User administration/recovery/MFA, image uploads, source imports, bulk operations and persistent distributed login throttling are separate increments. This milestone has no default username/password and no registration endpoint.
