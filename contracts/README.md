# AUTO1 contracts

Catalog v1 is the Core HTTP response shape. Database-backed authentication and manual vehicle management are described in [ADMIN-API.md](ADMIN-API.md). Source event v1 remains the wire contract target for a subsequent integration step: domain tests alone do not establish a working RabbitMQ pipeline.

- GET /api/v1/catalog → catalog.schema.json. Database mode returns published vehicles; standalone remains empty.
- Public filtering, sorting and pagination: [PUBLIC-CATALOG.md](PUBLIC-CATALOG.md). Published-only filter options follow catalog-options.schema.json.
- GET /api/v1/catalog/{id} → published detail or 404.
- Admin vehicle endpoints require a database-backed session; source/internal endpoints remain closed.
- admin-listing.schema.json and auth-user.schema.json describe vehicle and session-identity responses.
- manheim-run-history.schema.json describes the paginated, authenticated import history; see [MANHEIM-API.md](MANHEIM-API.md#persistent-import-history).
- source-event.schema.json defines upsert/removal evidence, identity and revision semantics.
- Fixtures are synthetic and must never be presented as real auction inventory.

Run: npm ci then npm test from this folder.

Producer identity must also be enforced by broker permissions at runtime. JSON Schema cannot prove source completeness or authenticity; the connector's reconciliation policy and consumer tests must enforce those semantics.

## Site statistics (V13)

`GET /api/v1/site-statistics` returns only `{vehicles,visitorsToday,day,timezone,updatedAt}` with no-store. `vehicles` counts PUBLISHED Core listings with a15-second server cache; draft/hidden/deleted/source-only records do not contribute. `day` uses Asia/Tbilisi. The public web refreshes every60seconds while visible, resumes on visibility, and does not block server-rendered page content. On failure it shows an unavailable/stale indicator instead of an invented zero.

`POST /api/v1/site-statistics/visit` accepts `{visitorId,day}`: a random UUIDv4 and the current server-provided day, with session CSRF. Invalid ID400, mismatched day409, success204. The Next proxy enforces same-origin JSON,16KiB, and relays user-agent for common crawler filtering. An independent6000/min immediate-address backstop accommodates the shared Next proxy address; it is not a production distributed bot defense. Public forms retain their30/min limits.

The site stores one random daily browser ID plus acknowledgment in localStorage, coordinates supported browsers with Web Locks, and sends only until acknowledged. No visit is recorded with blocked storage, DNT, browser automation, or a recognized crawler user-agent. The server stores SHA-256(day + browser UUID), never raw IDs/IP/URLs/user-agents. A unique(day,hash) insert and aggregate increment share a transaction. Old dedup rows expire after2calendar days, via hourly cleanup; anonymous daily totals persist. Counts survive service restart.

This is an approximate daily browser count, not verified people: separate browsers/devices, storage clearing, disabled JS/storage, blocking, sophisticated bots and local testing affect it. It starts with this installation; no historical or production traffic was imported. The public label explains daily/browser/Tbilisi semantics. Tests cover concurrent retries, different browsers, midnight, cache expiration/publication changes, cleanup, CSRF/bots/privacy, MySQL restart, and the built web proxy.

## Vehicle details and explicit costs (V14)

Public catalog adds optional `priceType`: UNKNOWN, FIXED, BUY_NOW, CURRENT_BID or ESTIMATE. Admin and public detail add nullable specifications/pricing and updatedAt. Specifications include VIN, engine, displacement, colors, condition/grade, cylinders, doors, drive type and up to60 equipment items. Only verified source values are populated; no missing technical specification is guessed. Dealer edits remain protected against source refresh.

Pricing uses non-negative decimal strings (up to12 integer digits and2 decimal places), a single declared currency, fixed and/or percentage markup (0–100), inland/ocean transport, insurance, customs and other fees. Null means unknown; explicit0 means a known zero. The quote exposes knownSubtotal and missing components, with total null until all components are provided. Confirmation additionally requires fixed/buy-now semantics. Public arithmetic uses integer cents; server arithmetic uses BigDecimal half-up. This does not fetch tariffs, perform FX conversion or make a payment request. Existing authenticated CRM calculator remains the tariff source for staff; its private role adjustments are not copied.

## Site content (V15)

GET `/api/v1/site-content` is a public no-store response `{values,revision,updatedAt}`. GET `/api/v1/admin/site-content` requires OWNER/ADMIN/MANAGER and returns `{content,fields}`. PUT to that admin path requires OWNER/ADMIN plus CSRF and a complete allowlisted `{values,revision}` document. Invalid text/URLs/coordinates return400; concurrent stale revisions409. Successful publish increments revision and creates an audit entry transactionally.

The37 plain-text fields cover company/services/home title/positioning/contact/social/map values. Original Georgian copy is the fallback; original logo and blue/red colors remain assets, not arbitrary HTML. The public server renders published values, uses a bounded1200ms upstream timeout and30second revalidation where the route permits caching; request-dynamic routes may read more frequently. Layout rendering is deferred to runtime so a built artifact does not freeze another environment's content. The admin supports preview, revision-conflict protection, publishing and (V17) revision history with snapshot comparison and draft restore. A separate media page lists orphaned uploaded photos and lets staff copy their URL; it is not a general CMS asset/video manager. There is no arbitrary HTML or multilingual editor.
