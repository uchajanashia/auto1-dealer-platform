# Manheim inventory connector

Independent Java 21/Spring Boot service. It stores source inventory and a durable ordered changes feed, never publishes vehicles on AUTO1 itself.

## Owner connection and provider limitation

The current verified local owner connection uses the owner-initiated Chrome helper and `MANHEIM_API_MODE=onesearch`. Authentication is validated server-side before encrypted credential replacement; inventory is fetched by this service. See [the OneSearch boundary](../../ARCHITECTURE.md) and [the restored live connection](../../VERIFICATION.md). Browser access alone does not establish server access, a complete snapshot, or a supported automatic session refresh.

The separate legacy password login uses Manheim's Resource Owner Password Credentials grant at `https://api.manheim.com/oauth2/token.oauth2`. This requires an approved application with operator-configured Mashery client ID/secret and assigned scopes, plus the owner's username/password. [Official authentication reference](https://developer.manheim.com/pages/authentication.html).

The owner does not copy tokens. If operator setup is absent, status returns `loginAvailable=false` and login fails closed before sending a password. After OAuth authentication, the configured search is checked before replacing the encrypted access credential. Failed login or inaccessible search preserves the previous connection. User passwords are never persisted.

The legacy API is not the website's interactive sign-in. No SMS challenge endpoint or browser redirect protocol is invented. Interactive sign-in stays on Manheim in the owner's browser. After the fixed upstream accepts a JWT, the connector stores a hash of its issuer/subject against the configured account scope and rejects a different identity with `ACCOUNT_SCOPE_MISMATCH`, preserving the existing credential. These claims are metadata, never a substitute for upstream validation. Opaque credentials cannot establish verified account identity; switching a known binding to an unidentifiable credential is rejected. Fixture login does not establish compatibility with a real account.

The public docs do not define a refresh-token exchange contract. User passwords and returned refresh tokens are not stored. Optional `expires_in` and accepted JWT expiry are honored using the earlier bound; opaque credentials without expiry remain unknown until upstream401. Expiry pauses scheduled imports and asks the owner to sign in again. A future provider-approved interactive/refresh flow can extend this boundary.

## Supported upstream protocol and limitation

In legacy mode the adapter executes an **existing** Manheim search using documented POST /searches/execute/id/{id}, JSON start/limit/includeImages/includeAllFields/beforeAuctionEndTime. OneSearch mode uses the current verified website BFF contract described above. Both read items and totalCount and follow pages with bounded requests.

This is not an invented browser endpoint and does not create searches, bid, purchase or modify vehicles. A Manheim browser token may lack API search permission. New customers cannot onboard to this legacy API; Manheim directs them to the replacement Listings Search API. Actual account/token capability must be tested before claiming live inventory access.

Official reference: https://developer.manheim.com/apis/marketplace/searches.html (Execute a Search).

MANHEIM_SEARCH_ID must be an existing authorized search UUID supplied by the operator. A token alone is insufficient if that search access is absent. Live OneSearch ingestion was verified on 2026-11-07; legacy API access is a separate capability.

## Configuration

Use database profile for MySQL without RabbitMQ, or infrastructure for the existing broker configuration.

- DATABASE_URL, DATABASE_USERNAME, DATABASE_PASSWORD — dedicated connector database.
- MySQL JDBC URLs must align session time with the driver, for example `connectionTimeZone=UTC&forceConnectionTimeZoneToSession=true`. Declaring only `serverTimezone=UTC` does not set the MySQL session zone and can shift database-generated schedule timestamps on non-UTC hosts.
- Local/Compose connector URLs enable `rewriteBatchedStatements=true` for bounded prepared JDBC batches. Each page performs one account-scoped lookup, batched changed rows/feed entries, and one timestamp write for unchanged rows, atomically with its checkpoint.
- MANHEIM_SERVICE_KEY — at least 32 characters, shared only with Core internal HTTP client.
- MANHEIM_TOKEN_KEY_BASE64 — Base64 of exactly 32 random bytes, AES-256-GCM key; keep outside DB/repo.
- MANHEIM_SEARCH_ID — existing UUID, required before token validation/import.
- MANHEIM_API_BASE_URL — defaults https://api.manheim.com; production allows only that HTTPS origin, port443.
- MANHEIM_ACCOUNT_SCOPE — stable operator-defined account identity, default default. Do not reuse a scope for another account.
- MANHEIM_PAGE_SIZE — default 100, range 1..500.
- A nonterminal short first page reduces the effective size before lookahead starts. The live 500-record probe returned 250 records; local operation remains configured at250. A later isolated short page only rebuilds lookahead from its actual length.
- MANHEIM_MAX_PAGES — default 1000, range 1..10000. Limit exhaustion is LIMIT_REACHED, never a completed snapshot.
- MANHEIM_FETCH_CONCURRENCY — default 2, range 1..4. First page authorizes serially; later pages use bounded waves with ordered commits. Use 1 for serial diagnosis. Provider rate-limit/authentication failures stop without automatic retries.
- MANHEIM_PAGE_OVERLAP — default 25 in OneSearch, 0 in legacy, range 0..100; effective overlap is capped at a quarter of the current page size. Adjacent pages overlap to reduce omissions from moving offset boundaries; IDs are deduplicated within the run. This cannot guarantee an immutable snapshot. The local launcher accepts an override from private `.env`.
- Successful but unexpectedly empty pages are retried at the same offset at most twice per run (250/500ms delay). An unresolved empty tail after progress is `PARTIAL / INCOMPLETE_RESPONSE`; auth, rate-limit and network errors are not retried. No partial result removes inventory.
- MANHEIM_CURRENCY — default USD; applies only to buyNowPrice from the configured market. Set the correct market currency; auction bids are never treated as buy-now prices.
- MANHEIM_OAUTH_CLIENT_ID, MANHEIM_OAUTH_CLIENT_SECRET — approved application credentials, injected server-side only; never exposed in admin/repo.
- MANHEIM_OAUTH_SCOPE — optional operator-assigned space-separated scopes.
- MANHEIM_SCHEDULE_POLL_MS / MANHEIM_SCHEDULE_INITIAL_DELAY_MS — internal scheduler wake interval, default30000ms. Saved owner schedules are independently bounded5..1440minutes.

The fixture profile permits only HTTP at literal 127.0.0.1 with an explicit valid port for local integration testing; it rejects the live Manheim origin, including the default. Nonfixture mode permits only the trusted live HTTPS origin and rejects loopback HTTP. This separation applies to both search and password exchange. Never enable fixture in production. No arbitrary URL is accepted from the browser, and upstream redirects are never followed.

## Internal API

All /internal/v1/manheim/** routes require X-Service-Key; missing/short configured key fails closed. No browser session is used. Deploy private credential-bearing HTTP over TLS before nonlocal deployment.

- GET /status — state, credentialConfigured, credentialVersion, lastValidatedAt, endpointConfigured, lastRun, loginAvailable, loginMode(PASSWORD/UNAVAILABLE), demoMode, connected, authExpiresAt, schedule(enabled,intervalMinutes,nextRunAt).
- POST /connect, body username/password — OAuth login, search validation, encrypted access replacement. No password storage/return.
- POST /disconnect — clear access/expiry and disable schedule, retaining inventory. Active jobs return409 SYNC_BUSY; disconnect after completion.
- PUT /schedule, body enabled/intervalMinutes — persisted periodic import configuration, defaultoff/15min, valid5..1440min. Enabling requires connection. Next run is calculated from config save/manual or scheduled run start. Disabled/offline schedule nextRunAt=null.
- POST /credential, body token — validate candidate with limit1 upstream execution, then atomically replace encrypted credential. Invalid candidates leave the active credential untouched.
- POST /sync — start a persistent asynchronous run, 202 response.
- GET /runs/{id} — id/state/seen/stored/errorCode/startedAt/completedAt.
- POST /runs/{id}/stop — 202 current run; requests a stop between bounded upstream requests/pages, preserving committed inventory. Terminal runs are unchanged. Stopped runs finish `INTERRUPTED`; the request does not change the saved schedule.
- POST /runs/{id}/retry — 202 new run from offset zero, linked by durable `retry_of`; preserves the previous run and checkpoint. QUEUED/RUNNING/COMPLETED runs cannot be retried (`RUN_NOT_RETRYABLE`). Run lookup/actions and last-run status are restricted to the configured account scope.
- GET /changes?after=0&limit=100 — items sequence/eventId/sourceId/revision/data and nextCursor.

Credential responses never include token/ciphertext. Credential change while a run is QUEUED/RUNNING returns409. Service stores nonce+ciphertext+authentication tag, never plaintext. Losing/changing the encryption key requires entering a new token; key rotation tooling is not implemented.

## Processing and recovery

One worker and one active run per database; deploy one connector replica in this increment. Every page is normalized and atomically upserted with change rows. Same normalized data is a no-op; real changes increment revision. External listing ID plus account scope determines identity; VIN does not.

Output includes title, make/model/year, buy-now price/currency, mileage converted only with known units, fuel/transmission/location/description and first actual image URL. Images are not downloaded. Unknown values remain null or empty. Source objects returned by the configured active search are ACTIVE; no sold/removal claim is inferred from disappearance.

Lean search also requests optional verified VIN, engine description/displacement, exterior/interior colors, condition grade, door count and drive type. `specifications` preserves supplied displacement units and omits invalid or oversized optional values; VIN is uppercased and validated. `priceType` is BUY_NOW only when buyNowPrice is present, otherwise UNKNOWN. No bid price, inferred damage status, cylinder count or equipment hydration is introduced.

Run states: QUEUED/RUNNING; COMPLETED, PARTIAL, FAILED, AUTH_REQUIRED, PERMISSION_DENIED, RATE_LIMITED, INTERRUPTED, LIMIT_REACHED. 401 and403 require signing in again. Network failures retry at the configured schedule or manually; success restores READY. 429 retry has a60-second cooldown. Search requests have a20-second deadline/8MiB limit; OAuth requests10seconds/64KiB. Scheduling defaults off, is durable, refuses overlapping jobs and pauses on auth failure. Private /credential remains compatibility support, not the owner UI.

Checkpoint stores the last processed start offset, but restart does not blindly resume an unstable search snapshot. Startup marks interrupted runs INTERRUPTED; manual retry starts at zero with idempotent upserts. Existing inventory remains. This version never emits removal events and always keeps complete_snapshot=false.

Moving offset results may overlap. Novel IDs on a mixed page are committed once per run. A nonempty page containing only already-seen IDs no longer stops the scan by itself: the result set may move before later offsets reveal novel IDs. Offsets continue advancing to the highest observed provider end or the configured page budget. Authentication/rate-limit/network errors stop immediately; reaching the observed end with a unique-ID shortfall remains partial. This can avoid an early stop near the tail, but does not prove a complete provider snapshot.

The changes feed is durable polling transport, not yet RabbitMQ delivery. Retention/compaction requires consumer watermark planning before it is added.

## Verification

Build from root: .\mvnw.cmd -pl services/connector-manheim -am test package.

Tests cover closed boundaries, no upstream startup call, candidate preservation/encryption, fixture HTTP pagination, normalization, duplicate/changed revisions, authentication failure without deletion and successful recovery after upstream failure. Tests use isolated H2 MySQL compatibility mode; separate parent integration uses real MySQL with a local fixture. These do not prove live Manheim account access.

Owner-flow tests additionally cover real fixture HTTP password OAuth, rejected login preservation, trusted endpoint boundaries, persisted scheduling/due execution, disconnect and expiry without deletion.
