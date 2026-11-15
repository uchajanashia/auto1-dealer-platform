# Manheim source inventory

For current owner login, scheduling, bulk operations and explicitly enabled automatic publication, see [OWNER-WORKFLOW.md](OWNER-WORKFLOW.md). Token submission below remains a protected compatibility API, not an owner UI feature.

This increment uses a separately deployed connector and a durable HTTP changes feed. It does not claim an operational RabbitMQ delivery pipeline. Only the connector contacts Manheim; Core never stores the auction token.

## Administration

All writes use the existing session/CSRF mechanism.

| Method | Path | Permission |
| --- | --- | --- |
| GET | /api/v1/admin/sources/manheim | OWNER/ADMIN/MANAGER/ANALYST |
| PUT | /api/v1/admin/sources/manheim/credential | OWNER |
| POST | /api/v1/admin/sources/manheim/sync | OWNER/ADMIN |
| GET | /api/v1/admin/sources/manheim/runs/{id} | authorized read |
| GET | /api/v1/admin/sources/manheim/runs?limit=20&before= | authorized read |
| GET | /api/v1/admin/source-listings?page=0&size=20&q=&source=manheim | authorized read |
| GET | /api/v1/admin/source-listings/{id} | authorized read |
| POST | /api/v1/admin/source-listings/{id}/publish | OWNER/ADMIN/MANAGER |

Credential body: {token}. Input is cleared immediately, never persisted by the browser. Candidate validation precedes encrypted replacement. A failed candidate does not erase the existing credential. Changing credentials during an active run is rejected.

Publish body: {revision}. It requires an ACTIVE source projection at the expected revision. Publication is explicit, unique per source listing and never caused by ingestion. Already published returns the existing listing; hidden/deleted entries must use the existing administrative restoration workflow and cannot be silently resurrected.

## Connection and run state

Connection response: state, credentialConfigured, credentialVersion, lastValidatedAt, endpointConfigured, lastRun. No token, encrypted token, external error body or encryption key is returned.

Run response: id, state, seen, stored, errorCode, startedAt, completedAt.

Active runs: QUEUED, RUNNING. Terminal states: COMPLETED, PARTIAL, FAILED, AUTH_REQUIRED, PERMISSION_DENIED, RATE_LIMITED, INTERRUPTED, LIMIT_REACHED.

### Persistent import history

The history GET returns `{items:Run[],nextCursor:string|null}` (see `manheim-run-history.schema.json`). The private connector exposes the same path under `/internal/v1/manheim/runs`, protected by its service key; Core is the only browser gateway. OWNER/ADMIN/MANAGER/ANALYST can read history with an authenticated session. Responses are `Cache-Control: no-store`; GET never starts or retries an import.

`limit` defaults to 20 and accepts 1–100. `before` is an opaque, bounded Base64URL cursor; omit it for the newest page. Out-of-range limits and invalid cursors return 400 `INVALID_PAGE`; noninteger limits are rejected with HTTP400 by request binding. Rows belong to the connector's current configured account scope and sort by immutable `(startedAt DESC,id DESC)`. A next cursor is returned only when an older row exists. New runs inserted while browsing do not shift older pages; refreshing the newest page includes them. This is a live history, not a frozen result snapshot: active counters and final states may advance between reads. No exact total count is promised.

Each item uses the existing run response. Only allowlisted run fields and safe error codes cross Core; credentials, checkpoints and raw upstream responses are excluded. `seen` counts scanned rows including duplicates; `stored` counts new/changed source records for that run, not the entire inventory. COMPLETED means that the configured search traversal finished; it does not prove a deletion-safe provider snapshot. Partial/failed runs preserve previously imported inventory. History survives service restart in the connector database; interrupted active runs retain the existing `PROCESS_RESTARTED` recovery behavior.

An import error does not mean the vehicles disappeared. This increment has no inferred-removal logic and no claim that absence proves sale. Expired credentials stop source work, preserving the previous inventory.

OneSearch pages overlap by up to 25 records by default (capped at one quarter of the current page size). Repeated IDs count toward `seen` but not new changes. A successful, unexpectedly empty page receives at most two same-offset retries per run; an unresolved tail after progress returns `PARTIAL / INCOMPLETE_RESPONSE`. No automatic retry is made for authentication, permission, rate-limit or network errors. Reaching the end with fewer distinct IDs than the highest observed provider total is also `PARTIAL`. Even `COMPLETED` leaves `complete_snapshot=false`: a mutable offset search is not evidence for removals.

Page writes and progress commit in one transaction. The private checkpoint additionally records unique IDs, duplicate count, latest/highest observed totals, effective overlap, empty-page retries, and accumulated fetch/store time. These diagnostics are not added to the public run response.

## Changes feed between services

Private connector endpoints live under /internal/v1/manheim and use X-Service-Key. They are never exposed directly to the browser.

GET /changes?after=0&limit=100 returns:

~~~json
{
  "items": [
    {
      "sequence": 1,
      "eventId": "opaque-event-id",
      "sourceId": "stable-source-uuid",
      "revision": 1,
      "data": {
        "externalListingId": "OVE.EXAMPLE.123",
        "title": "Example vehicle",
        "make": "Toyota",
        "model": "Camry",
        "year": 2021,
        "price": "12000.00",
        "currency": "USD",
        "mileageKm": 16093,
        "fuelType": "Gasoline",
        "transmission": "Automatic",
        "location": "Atlanta",
        "description": "",
        "imageUrl": null,
        "sourceState": "ACTIVE"
      }
    }
  ],
  "nextCursor": 1
}
~~~

Core persists cursor, inbox and projection atomically. Restart/re-delivery must not duplicate either projection or publication. Dealer overrides, manual publication state and suppression are not overwritten by source updates.

## Upstream adapter

In legacy mode the configured existing search is executed through documented POST /searches/execute/id/{id}, with start/limit and requested fields. The current verified local mode is OneSearch, using its fixed website BFF contract and an existing authorized search; see [transport verification](../ARCHITECTURE.md). Both are inventory reads, without bidding or purchasing.

The legacy external origin is https://api.manheim.com; OneSearch is restricted to https://onesearch-api.manheim.com. No arbitrary URL is accepted from the admin. HTTP loopback is allowed only in a fixture profile for automated tests; redirects are not followed with a bearer token.

The legacy Searches API is closed to new onboarding, according to [Manheim documentation](https://developer.manheim.com/apis/marketplace/searches.html). New access may require the replacement Listings Search API. Until tested with the actual account, successful local fixtures do not prove that a copied browser token can access this search.

## Cooperative recovery (connector V5)

Authenticated OWNER/ADMIN may POST `/api/v1/admin/sources/manheim/runs/{id}/stop` or `/retry`, both requiring session CSRF and returning202 with an allowlisted Run. Core forwards to the matching service-key protected `/internal/v1/manheim/runs/{id}/...` route. Other roles cannot mutate recovery state.

Stop records a cooperative cancellation, completes the current bounded upstream operation and preserves committed pages. A terminal stop is idempotent. It does not disable the saved schedule. Retry rejects active or COMPLETED runs with409 RUN_NOT_RETRYABLE; it creates a new linked run from offset zero, retaining history, inventory and publication decisions. Resuming a stale numeric offset against a moving provider search would risk omissions. Run lookup is bound to configured account scope.

After the provider accepts a candidate credential, recognized JWT expiry and a hashed issuer/subject binding are retained. Known identity mismatch is rejected without replacing the old credential. Opaque credentials have no inferred verified principal. This is not independent JWT signature validation or proof of a complete inventory snapshot. Tokens remain private/encrypted and are never emitted in run responses.

Normalized records may include bounded `specifications` and `priceType` (BUY_NOW or UNKNOWN from verified Manheim fields). Missing fields remain unknown. No per-vehicle request was introduced. Existing HTTP changes feed remains the runtime integration; the source-event JSON schema is still the future broker contract.


## Legacy album enrichment (2026-11-10)

Imports enrich each novel listing before its page is committed. With a `disclosureId`,
the connector requests the legacy disclosure report and its Fyuse `mediaAssets` album,
excluding `damages` categories. Missing/empty albums fall back to the legacy Listings
VIN endpoint. Only that Listings request receives the Manheim Bearer credential.
Fixed upstream origins, no redirects, bounded response bodies and request timeouts apply.
401/403 from Listings and 429 stop the run; other photo failures retain card images
and previously stored galleries. Photos are ordered, deduplicated HTTP(S) URLs, capped
at the existing 20-photo gallery limit. `imageUrls` is an optional additive field in
normalized connector feed vehicles; `imageUrl` is its first photo. Core stores it in
source data and copies it into published listings while respecting dealer overrides.
No schema migration is needed. `MANHEIM_ALBUMS_ENABLED=false` disables additional
photo requests. Fixture profiles cannot contact live album hosts; local HTTP fixtures
may use `MANHEIM_ALBUM_FIXTURE_URL` restricted to 127.0.0.1.

This performs additional requests per novel listing and will slow broad scans.
Existing inventory is enriched on subsequent imports; this change does not backfill
stored inventory by itself. Live endpoint availability and account permissions have
not been verified for this implementation.
