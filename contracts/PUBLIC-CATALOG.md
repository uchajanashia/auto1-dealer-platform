# Public catalog search — 2026-11-07

Anonymous, read-only Core endpoints. Only `PUBLISHED` site listings participate in results, counts and filter options. Imported inventory is not public inventory. Source services are not contacted by these requests.

`GET /api/v1/catalog` returns `{items,total,page,size}`. Existing item fields remain unchanged; `page`/`size` are additive metadata. Pagination is zero-based, defaults to page0/size24, accepts page0–100000 and size1–100. `total` counts all matching published listings, beyond the previous first-100 limit. Pages sort deterministically with creation time and ID as tie-breakers. Offset pagination is a live view: publications/edits between requests can change page membership; no frozen snapshot is claimed.

| Parameter | Meaning |
| --- | --- |
| q | Literal case-insensitive substring of title/make/model; at most120 characters |
| make, model | Exact case-insensitive match; at most80 characters each |
| yearMin, yearMax | Inclusive years1900–2100; unknown years do not match a bound |
| priceMin, priceMax | Inclusive nonnegative decimal strings, max12 integer/2 fractional digits |
| currency | Three uppercase letters; required for price bounds or price sorting; currencies are never converted or numerically mixed |
| mileageMax | Inclusive kilometres0–2147483647; unknown mileage does not match a bound |
| fuelType, transmission | Exact case-insensitive match, max40 characters |
| driveType | Exact case-insensitive drivetrain match, max40 characters; unknown values do not match a specific type |
| hasVideo | `true` limits results to published listings with a nonempty video URL; false/omitted includes both video and photo-only listings |
| location | Exact case-insensitive match, max120 characters |
| source | `manual`, `manheim`, `copart` or `iaa`; derived from the Core-owned projection link |
| sort | `newest` (default), `priceAsc`, `priceDesc`, `yearDesc`, `mileageAsc`; unknown values sort last |

Invalid bounds, reversed ranges or unsupported filters return HTTP400. Unknown-price records do not match price bounds. Price sorting requires a currency and keeps records with unknown prices last where their currency matches. Query values are bound SQL parameters; sort fragments are fixed allowlisted SQL.

`GET /api/v1/catalog/filter-options` returns `{makes:[{name,models}],currencies,fuelTypes,transmissions,locations,sources,truncated,driveTypes}` from published listings only. Make/model pairs and locations are bounded to5000; other option lists to200 each. Truncation is explicit; it does not restrict typed API filters. Draft/hidden/deleted vehicle values and unlinked source inventory are excluded.

Cards additionally expose `make`, `model`, `year`, `mileageKm`, `fuelType`, `transmission`, `location`, nullable `driveType` and nullable `videoUrl`. No description or management fields are added to the list response. The extra schema properties are optional for older fixtures/clients. Manual listing create/update accepts `driveType` and a public direct MP4/WebM `videoUrl`, max2048 characters, HTTP(S), without embedded credentials. Core validates metadata only; it neither downloads nor proxies video. Unknown drivetrain/video remain null, and no provider media is invented. On PUT, omitted/null new fields preserve the stored value; explicit empty strings clear them, so an older admin client cannot silently erase media. Source refresh SQL does not update these dealer-owned fields.

List bodies remain bounded to100 items. Counts and page identities use compact indexes; card fields are read only for selected IDs. Source filtering uses the Core-owned source classification maintained from the authoritative projection link, so catalog reads do not join source payload rows. These bounds are not a throughput guarantee: large filtered counts, deep offsets, TLS/CDN video delivery and concurrent-user capacity still require measured production sizing and load tests. Media transfer must be user initiated in the web client rather than loading every listed video.

V7 adds generated lowercase lookup keys for make/model/fuel/transmission and indexed null-last sort keys for price/year/mileage, retaining the existing exact case-insensitive semantics and newest-first ID/time tie-breaks. Targeted composite indexes address the measured100k-row filter/sort plans. Two covering option indexes and a separate source-existence/linked-source query avoid repeatedly loading full vehicle rows or joining projections for ordinary facets. Options remain uncached and publication-filtered; a hide is reflected on the next request. The extra indexes have storage and write-maintenance costs. Literal substring text search and deep offset pagination remain potential scaling limits and must not be described as an indexed full-text search or proven production capacity.

`GET /api/v1/catalog/{id}` retains the existing published-only detail/404 behavior. Responses use no-store semantics, so hiding a listing takes effect on the next server request. No admin IDs, revision, suppression, account scope or credentials appear in catalog results/options.

V21 adds independent location/drivetrain option indexes. V22–V23 add a compact covering catalog index, lowercase title key, video-presence key and authoritative source classification. Linked publication must write the source name; a database constraint prevents linked rows from silently defaulting to `manual`. Counts, ID selection and cards share one repeatable-read transaction. MySQL statement execution is bounded to3seconds and the catalog transaction to5seconds; database/transaction timeouts return controlled503 `DATA_UNAVAILABLE` without internal diagnostics. Forced compact plans prevent unmatched text filters from scanning every wide vehicle row. Source options remain published-only and uncached. This is substring search over compact indexed data, not full-text search.

Web `/search` uses the same filter names and a one-based `page`. It fixes page size to24, keeps filters in its URL, resets to page1 on form submission and preserves filters in pagination links. Invalid URLs show validation guidance without falling back to an unfiltered catalog. Empty matches, an out-of-range page and an unavailable API have distinct messages. Home is a24-item preview linking to the searchable catalog. Existing AUTO1 assets and visual identity are preserved.
