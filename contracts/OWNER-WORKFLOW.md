# Owner inventory workflow (2026-11-06)

This increment follows the owner's explicit request for login-style connection, automatic filtered publication and bulk management. Default ingestion remains unpublished. A saved, enabled PUBLISH rule is an explicit standing instruction to publish matching vehicles, including future matching arrivals. Manual exclusions and public hidden/deleted states take precedence.

## Connection

Core session/CSRF routes:

| Method/path (under /api/v1/admin) | Role | Body |
|---|---|---|
| POST /sources/manheim/connect | OWNER | `{username,password}` |
| POST /sources/manheim/disconnect | OWNER | none |
| PUT /sources/manheim/schedule | OWNER/ADMIN | `{enabled,intervalMinutes}` (5–1440) |

Status retains existing compatibility fields and adds `loginAvailable`, `loginMode` (PASSWORD/UNAVAILABLE), `demoMode`, `connected`, `authExpiresAt`, and `schedule:{enabled,intervalMinutes,nextRunAt}`. Core whitelists fields, including nested schedule fields. Passwords are used only for the exchange and never persisted by our services. The admin has no token entry field. The older credential endpoint remains a protected compatibility route.

The connector uses documented `POST https://api.manheim.com/oauth2/token.oauth2`, resource-owner password grant, with an approved client ID/secret injected on the server. Successful exchange is followed by validating the configured existing search before replacing the encrypted access token. Invalid login preserves the prior connection. No OAuth authorization-code endpoint, browser SMS protocol or refresh-token exchange is invented. Provider MFA compatibility and actual account access remain unverified. [Official authentication documentation](https://developer.manheim.com/pages/authentication.html).

Disconnect rejects while a job is active, clears stored access and disables scheduling. It does not remove inventory or revoke the provider's token remotely. Expiry/auth rejection/unreadable ciphertext pauses importing until the owner reconnects. The scheduler persists its settings and prevents overlapping runs. Network errors never imply removal.

## Inventory and bulk management

Source GET filters: `make`, `model` (exact case-insensitive), `yearMin`, `yearMax` (inclusive), `excluded` (`false` default / `true` / `all`), plus existing pagination/search. Items add `excluded` and `managementRevision`. Source revisions belong to upstream changes; management revisions belong to owner exclusion changes.

`POST /source-listings/bulk` takes `{action:"PUBLISH"|"EXCLUDE"|"RESTORE",items:[{id,revision,managementRevision}]}`. OWNER/ADMIN/MANAGER may submit 1–100 distinct selected rows. Exclusion affects source inventory, preserves the imported data and blocks future publication; it does not unpublish an already linked public listing. Public management is a separate page/action. Restoring source visibility does not restore a hidden/deleted public listing.

`POST /listings/bulk` takes `{action:"HIDE"|"DELETE",items:[{id,revision}]}`. The same write roles apply. Each row is processed transactionally and independently; responses contain `{results:[{id,success,code,publicListingId}],succeeded,failed}`. Partial failures must be shown, never represented as full success. Delete remains soft deletion, with existing explicit restore controls.

## Rules

`GET /import-rules` returns `{items:[Rule]}`. Read roles include ANALYST. Create (POST), update (PUT /{id}), delete (DELETE /{id} with `{revision}`) and preview (POST /preview) require OWNER/ADMIN plus CSRF.

Input: `{name,enabled,filterGroups,action,conditions?,revision?}`. Each group is `{makes:string[],models:string[],yearMin:number|null,yearMax:number|null}`. Groups are alternatives (OR); within each group, make, model and year conditions must all match (AND). Selected values within makes/models are alternatives, with exact case-insensitive matching. Year bounds are inclusive. For example, BMW X5/X3 from 2020–2023 OR Mercedes-Benz E-Class from 2018–2021 keeps the two year ranges attached to their respective groups.

Action defaults INVENTORY; enabled defaults false. Actions: INVENTORY (review), PUBLISH (publish new unlinked vehicles), HIDE (remove matching published listings, retaining history and suppression), EXCLUDE (block automatic publication across all rules, without changing existing public listings). At least one positive group or condition is required, including for HIDE/EXCLUDE. Exception-only conditions never authorize a blanket rule. Maximum 10 groups, 50 makes/models per group, 50 nondeleted rules. Legacy scalar filters remain supported when filterGroups is absent. Empty groups inside a nonempty list are rejected.

`conditions` supports inclusive priceMin/priceMax (nonnegative decimals, 2 places, mandatory USD/EUR/GEL for price ranges), mileageMin/mileageMax (nonnegative whole km), exact case-insensitive fuel/transmission/location, vins/excludedVins and sourceIds/excludedSourceIds (up to 100 per list). Conditions AND the group alternatives. Unknown values fail range/positive predicates. Source IDs are UUIDs; selected-car rules use these stable IDs rather than guessing a VIN from a lot number. Per-rule exceptions affect that rule only.

Preview returns `{matched,totalEligible,sample,blocked,indexing}`. totalEligible is action-specific: new publishable listings after blockers, currently published listings to hide, or matched inventory for review/exclusion. blocked counts unlinked cars blocked by enabled EXCLUDE/HIDE rules. Samples are matching examples, not a promise that every example will change. indexing reports stored rows still being prepared for new condition predicates; the UI prevents activation until complete. Rule output includes conditions, affectedCount, lastAffected, lastError, lastEvaluatedAt and publishedCount. Historical publication counts initialize affectedCount. Execution processes at most 100 candidates per mutating rule per pass with a durable cursor. New and changed matching inventory is picked up by repeated passes. INVENTORY/EXCLUDE rules do not scan or modify every car on each pass.

Enabled EXCLUDE and HIDE rules block PUBLISH immediately, independently of evaluation order. Rule edits and evaluator passes serialize on the existing guard, and each source is locked and checked again with the same predicate before mutation. Manual exclusions and linked hidden/deleted listings survive imports and rule deletion. Disable/delete affects future automation and preserves current vehicle states. Source failures/absence never imply removal. HIDE uses explicit conditions on known active stored inventory, not an inference of a sold/missing vehicle.

`POST /import-rules/{id}/run` with `{revision}` requires OWNER/ADMIN plus CSRF; processes one bounded pass of an enabled rule. Disabled/stale rules return 409. The default standing evaluator runs every 5 seconds (server-configurable); upstream acquisition retains its separate existing schedule. New UI rules default disabled, offer preview, and require confirmation to activate. No new rule or schedule is activated by migration.

`GET /source-listings/{id}/automation` permits existing inventory read roles and returns matching enabled rule names/actions, manual exclusion/hidden state, and the most recent publication/removal/exclusion action and rule name when applicable. It neither runs rules nor mutates inventory. Publication/removal actions retain rule attribution in audit_log. Errors during scheduled execution roll back the batch and surface EVALUATION_FAILED; a successful retry clears it.

The UI previews and confirms every enabled rule. This preview is advisory against current stock; it is not a frozen snapshot. The saved rule intentionally also applies to matching future arrivals.

## Grouped inventory search

`POST /source-listings/search` accepts `{page,size,q,source,excluded,filterGroups}` and returns the existing paginated source-listing page. It is read-only but requires the existing session and CSRF protection. OWNER, ADMIN, MANAGER and ANALYST may search. An empty group array means no vehicle constraints for inventory browsing; text search and exclusion state still apply. The legacy GET search remains supported. Filtering and total counts happen on the server across stored inventory, not just the visible page.

`GET /source-listings/filter-options` returns `{makes:[{name,models:string[]}],truncated:boolean}` from stored inventory. It does not claim to list every make/model available upstream. The admin supports entering a missing value for a future rule. Search and rule editing share an inline group editor; selecting several makes/models does not navigate away or require a modal. Filter edits clear bulk selection, and publication safeguards remain unchanged.

The same editor is available in site listing management. `POST /listings/search` accepts `{page,size,q,status,filterGroups}`; `GET /listings/filter-options` returns the same options shape using public_listing records. These authenticated management endpoints include draft, hidden and deleted statuses according to the selected status filter. The anonymous public catalog behavior is unchanged. Search roles and CSRF requirements match source inventory search. Legacy listing GET filters remain available.

### Verification — grouped filters, 2026-11-06

- 51 Core tests passed, including correlated group/year ranges, legacy rule reads, saved group roundtrips, publication suppression, status/pagination and authenticated read/CSRF boundaries.
- Admin TypeScript/Vite build and 5 filter serialization/validation tests passed.
- V5 additive migration applied to the existing local MySQL database; 20 real source vehicles and zero public listings were preserved.
- `node quality/grouped-filter-smoke.mjs` passed against that live local pilot using read-only search/preview calls. It also passed against a separate synthetic MySQL environment with 7 visible source vehicles and 4 site listings. No live rule was saved or vehicle published by these checks.
- Chrome source-inventory UI: BMW/Audi + X5/Q6 e-tron + 2020–2025 OR Mercedes-Benz + E-Class + 2023 returned exactly BMW X5 2020, Audi Q6 e-tron 2025 and Mercedes-Benz E-Class 2023. A rule preview for BMW/Audi 2020–2025 counted 6; editing its year range removed the old preview immediately.
- Chrome site-listing UI in the synthetic preview: Ford/Honda + year 2022 + HIDDEN returned exactly the hidden 2022 Honda Civic; the deleted Ford was excluded by status. No listing was modified during the check.
- The synthetic integration runner verified existing authentication, import/update, suppression, scheduling and persistence behavior with the new Core artifact. Synthetic preview 5173 and live pilot 5174 remain separate.

## Deferred

Favorites will be a separate owner-selected view inside source inventory. Do not equate favorites with publication approval or auto-rule eligibility. User explicitly deferred implementation. Also deferred: authoritative sold/removal reconciliation, live account/MFA validation, Copart/IAA, provider-specific advanced filters, distributed workers and measured high-volume sizing.

## Page and media controls

Site content editor fields now include pages:string[] and hint:string alongside key/label/group/kind/maxLength/value. Kinds include boolean (serialized strictly as "true"/"false"), image and video (optional empty values), in addition to existing text/contact types. Values remain a complete revision-checked string map. Public content carries values/revision/updatedAt, not editing metadata. Unknown fields, unsafe HTML/URLs and stale revisions are rejected.

POST /api/v1/admin/site-content/preview accepts the same {values,revision} as publication and requires OWNER/ADMIN plus CSRF. It returns {token,expiresAt}; GET /api/v1/site-content/preview/{token} is read-only/no-store, valid for five minutes in the current process, and never changes published values. The web preview URL uses _preview, noindex and no-referrer; incoming forged preview headers are removed. Public business forms/links and visit recording are disabled in preview.

POST /api/v1/admin/site-videos accepts multipart file (MP4/WebM up to100MiB), OWNER/ADMIN plus CSRF, returning {url}. GET /api/v1/site-videos/{id} serves authorized staff, current published site references, or an exact reference in a valid preview ticket. Byte ranges are supported. Existing image GET likewise recognizes published site references and preview tickets. Unpublished uploads remain private. Publication updates site media references transactionally; removing a reference retains the stored file for history/reuse. Existing image upload retains its10MiB and image-dimension limits even though multipart transport now permits100MiB videos.
