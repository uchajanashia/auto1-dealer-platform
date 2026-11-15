# Core API — persisted admin authentication and manual vehicles

Java 21 / Spring Boot 3.5.16. Build from root: ./mvnw verify (Windows: .\mvnw.cmd verify).

## Profiles

- standalone (default): no DB/broker, empty public catalog, closed admin/internal endpoints.
- database: MySQL + Flyway + JDBC sessions + manual vehicle management. No RabbitMQ dependency.
- infrastructure: same database functionality plus existing RabbitMQ connection configuration. No importer/event consumer yet.

For database mode set SPRING_PROFILES_ACTIVE=database and DATABASE_URL, DATABASE_USERNAME, DATABASE_PASSWORD. Flyway applies V1 and additive V2, never cleans a schema. Use the service's dedicated database/user.

## First owner

Set AUTO1_BOOTSTRAP_USERNAME and AUTO1_BOOTSTRAP_PASSWORD in private process environment. No default password exists. Only when app_user is empty does startup create one OWNER with BCrypt cost 12. Existing users/passwords are never overwritten. A singleton database row serializes bootstrap.

Username: 3–100 ASCII letters/digits/@/./_/+/-; password: minimum 12 characters, maximum 72 UTF-8 bytes. Missing both variables leaves account creation disabled. Remove the bootstrap password from ongoing runtime configuration after provisioning.

## Browser authentication

1. GET /api/v1/auth/csrf using session cookies returns headerName/token.
2. POST /api/v1/auth/login with form-urlencoded username/password and CSRF header returns username/role.
3. GET /api/v1/auth/me restores browser identity.
4. Refresh CSRF after login/logout; frontend may fetch before each mutation.
5. POST /api/v1/auth/logout with CSRF returns 204, invalidates server session.

Sessions persist through Spring Session JDBC. Cookie is HttpOnly, SameSite=Lax. SESSION_COOKIE_SECURE defaults false only for local HTTP; set true behind production HTTPS. Session fixation changes session ID on login. Spring Security disables response caching.

All writes retain CSRF protection. OWNER/ADMIN/MANAGER may write vehicles; ANALYST may only read management listings. Staff provisioning/role administration and MFA remain future work.

Login limiter: at most 10 attempts per remote address/minute, bounded to 1024 active address buckets. Success resets the address bucket. This is process-local for initial single-instance deployment, not distributed abuse control. Proxy headers are not trusted for client IP.

## Vehicle API

- GET /api/v1/admin/listings?page=0&size=20&q=&status= : pagination (size <=100), text search, status.
- GET /api/v1/admin/listings/{id}
- POST /api/v1/admin/listings : creates DRAFT, never publishes.
- PUT /api/v1/admin/listings/{id} : full editable fields plus current revision.
- POST /api/v1/admin/listings/{id}/publish|hide|delete|restore : JSON revision.

Editable fields: title, make, model, year, price, currency, mileageKm, fuelType, transmission, location, description, imageUrl. Unknown metadata is rejected. Price is nonnegative decimal string with at most two fractional and 12 integer digits; currency required with price. Year nullable or 1900–2100; mileage nullable or 0–2147483647. Image URL nullable or HTTP(S) without embedded credentials; API does not fetch remote images.

Actions use optimistic revision checks (409), parameterized SQL and transactional audit entries. Delete is soft; hide/delete set suppression. Restore returns DRAFT and clears suppression without publishing. Explicit manual publish may publish hidden records. Source-linked publication requires an ACTIVE imported source projection.

Public catalog returns only PUBLISHED records, initially bounded to latest 100 (total reports all published rows). Public pagination/filter UX remains later work. Detail returns 404 for nonpublished records and excludes admin revision/suppression.

## Verification and limits

Core tests include standalone boundaries/domain tests and real HTTP/JDBC/session workflows against isolated H2 MySQL compatibility mode. H2 does not prove MySQL behavior. Separate quality/mysql-admin-smoke.mjs verifies real MySQL lifecycle/restart.

Coverage: login/logout/CSRF, persisted sessions, ANALYST write refusal with valid CSRF, CRUD, publication transitions, optimistic conflicts, audit and invalid/unknown fields.

Production gaps: MFA, staff management, live auction access verification, RabbitMQ event transport, distributed rate limiting, backup/restore and deployment. Health UP never means auction access.

## Manheim source inventory

Database/infrastructure profiles expose source inventory, token proxy and sync controls:

- GET /api/v1/admin/sources/manheim — sanitized connector status plus inventorySyncState.
- PUT /api/v1/admin/sources/manheim/credential — OWNER only; JSON token, CSRF required. Core forwards it but never persists or logs it.
- POST /api/v1/admin/sources/manheim/sync — OWNER/ADMIN; asynchronous connector run.
- GET /api/v1/admin/sources/manheim/runs/{id}.
- GET /api/v1/admin/source-listings?page=0&size=20&q=&source=manheim and /{id}.
- POST /api/v1/admin/source-listings/{id}/publish — expected source revision, OWNER/ADMIN/MANAGER.

Configure MANHEIM_CONNECTOR_URL (HTTPS origin) and MANHEIM_SERVICE_KEY (at least32 characters). For isolated local HTTP only, explicitly set MANHEIM_ALLOW_INSECURE_INTERNAL=true. No URL/key means disabled connector integration and UNCONFIGURED status, not startup network access.

Every five seconds Core pulls up to100 durable connector changes. MANHEIM_POLL_INTERVAL_MS and MANHEIM_POLL_INITIAL_DELAY_MS control cadence. V3 adds a persistent cursor; inbox + projection + cursor updates share one database transaction. Duplicate/stale revisions cannot overwrite current data. Invalid feed pages roll back without advancing the cursor.

Imported inventory never becomes public automatically. Manual source publication creates one linked public listing. Repeating publication cannot duplicate it or restore a hidden/deleted listing; use the normal listing restore/publish workflow. Imported updates refresh source-owned fields but never alter publication state. A dealer edit marks the entire editable snapshot as overridden; later source refreshes preserve those edits. Per-field override reset UI is deferred.

This increment uses authenticated HTTP feed polling, not RabbitMQ. No inferred removal is implemented: missing vehicles, auth expiry and upstream failure never remove current records. Connector access is not verified against live Manheim until a valid authorized token/search scope is supplied.

References: [Spring Security CSRF](https://docs.spring.io/spring-security/reference/servlet/exploits/csrf.html), [Spring Session JDBC](https://docs.spring.io/spring-session/reference/configuration/jdbc.html).
# Inventory rules and bulk management (2026-11-06)

Source inventory supports exact case-insensitive make/model filters, inclusive `yearMin`/`yearMax`, and `excluded=false|true|all` (default false). Public listing management supports the same vehicle filters alongside its existing status/search controls. Unknown years do not match a bounded year filter. Source items expose `managementRevision` separately from upstream `revision`.

`POST /api/v1/admin/source-listings/bulk` accepts `{action,items:[{id,revision,managementRevision}]}`; actions are `PUBLISH`, `EXCLUDE`, `RESTORE`. `POST /api/v1/admin/listings/bulk` accepts `HIDE` or `DELETE` with `{id,revision}` items. Batches contain 1–100 unique IDs. Each item commits independently and returns `{id,success,code,publicListingId}` with total `succeeded`/`failed`; a conflict never silently overwrites newer data. Inventory exclusion survives imports, does not delete an existing public listing, and prevents new publication. Restoring inventory visibility never restores a public listing.

`/api/v1/admin/import-rules` supports GET/POST, PUT/DELETE `/{id}` with optimistic revision, and POST `/preview`. A rule has `name`, `enabled`, singular `make`/`model`, optional `yearMin`/`yearMax`, and `action` (`INVENTORY` default or explicit `PUBLISH`). At least one vehicle filter is required. Preview returns matching active, non-excluded inventory count, the unlinked/eligible subset count and five sample records. Multiple named rules support different make/model combinations; at most 50 undeleted definitions are allowed.

OWNER/ADMIN can change rules. Explicitly enabled `PUBLISH` is a standing owner instruction and is the only automatic publication path. `INVENTORY` leaves imported stock for manual approval; it does not change the upstream search or discard unmatched inventory. Every five seconds the worker evaluates at most 100 candidates per rule, persists its cursor, and repeatedly scans for newly arriving/matching vehicles. Publication rechecks locked source rows and never recreates or changes an already linked public listing. Deleted/hidden states and dealer edits survive. Rule updates/deletes serialize with in-flight batches; an already committed batch is not undone by disabling a rule.

Configuration: `INVENTORY_RULE_INTERVAL_MS` (default 5000) and `INVENTORY_RULE_INITIAL_DELAY_MS` (default 7000). V4 adds exclusion/management revision, an indexed year projection and rule state. Existing source JSON years are indexed on startup in bounded-memory batches. High-volume throughput, queue transport and matching-rule labels are not yet implemented; failures roll the batch back for the next pass. No favorites feature is implemented.

Validation: the 36-test Core suite passes, including six database/HTTP tests covering filters, exclusion durability, partial bulk conflicts, bounded 101-vehicle rule evaluation, explicit-only publication, suppression/dealer preservation and role/CSRF controls. Parent integration separately validates real MySQL and the admin browser.

## Owner/session-bound browser reconnection

Browser reconnection is disabled by default. Enable `MANHEIM_BROWSER_RECONNECT_ENABLED=true` only on the separately configured live Core deployment. GET source status exposes `browserReconnectAvailable=true` only when the setting is enabled, the connector is configured, and its current status explicitly reports `demoMode=false` and `endpointConfigured=true`. A fixture/demo destination or unknown mode fails closed.

- `POST /api/v1/admin/sources/manheim/browser-reconnect` returns `{ticket,expiresAt}`.
- `POST /api/v1/admin/sources/manheim/browser-reconnect/complete` accepts `{ticket,token}` and returns sanitized connector status.

Both routes require OWNER, a current authenticated HTTP session and the existing CSRF header. Tickets are 32 random bytes encoded as Base64URL, expire after 120 seconds and bind to the owner's name and current session. Core stores only the ticket hash and session hash in a bounded 256-entry in-memory map. A new ticket replaces a previous pending ticket for that owner/session. Restart invalidates pending tickets; this is a single-instance handoff, not a distributed persistent grant.

Completion checks session/owner/expiry and consumes the ticket exactly once before checking the current live destination again and forwarding the candidate through the existing credential-validation boundary. Concurrent completion/replay cannot send it twice. Invalid candidates preserve the connector's old active credential, but the consumed ticket cannot be retried; create a fresh attempt. Responses are `Cache-Control: no-store`, and ticket/token values are never logged or retained by Core.

Safe errors: `BROWSER_RECONNECT_INVALID` (400; expired, replaced, wrong session/owner, malformed or replayed), `BROWSER_RECONNECT_UNAVAILABLE` (409; disabled or unsuitable destination), and `BROWSER_RECONNECT_BUSY` (429; pending capacity). Connector validation errors retain their existing sanitized codes.

This API does not itself implement provider login, SMS, token refresh or browser capture. It accepts only a deliberate short-lived handoff from the separately implemented owner-side flow. A browser login does not prove API/search access; the connector still validates the candidate against the configured search before claiming connection.

