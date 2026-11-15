# Admin — owner workflow, Manheim inventory and rules

React / TypeScript / Vite. From repository root: npm run dev:admin.

Core API is proxied on the same origin using CORE_API_URL (default http://127.0.0.1:8080). Run Core with the database profile and configured owner bootstrap to use these features. Standalone Core intentionally does not authenticate users.

## Implemented

- Session restore, Georgian login and logout; password is cleared after a login attempt.
- HttpOnly cookie session through Core; no credentials/session tokens in browser storage.
- Fresh CSRF token before every mutation, including login/logout.
- Search, status, make/model/year filters and paginated vehicle list.
- Create/edit manual vehicles, optional year/price/mileage, explicit publish/hide/delete/restore actions.
- Optional drivetrain and genuine direct HTTP(S) MP4/WebM video URL in the vehicle editor. Existing values survive older clients that omit these fields; an empty value clears them. Public media loads only when requested.
- Native confirmation before state changes and leaving the editor; deletion is reversible soft deletion.
- Revision conflict message with explicit reload instead of overwriting concurrent changes.
- OWNER/ADMIN/MANAGER write controls, ANALYST read-only interface. API enforces the actual permissions.
- Loading, empty, connection failure, session expiry and validation/error states.
- Manheim source status and OWNER-only username/password connection. The password field clears synchronously before submission; no token entry is shown and no credentials are persisted/logged by the UI.
- Capability-aware connection form: unavailable login shows setup guidance, fixture mode displays a prominent synthetic-account notice. No invented SMS flow is presented.
- OWNER/ADMIN can enable/disable periodic imports and set the supported interval; account connection/disconnection remain OWNER-only.
- Cancellable job polling and manual status refresh; server work continues when navigating away.
- Persistent import history under Sources: 20-run pages, older/newer navigation, per-run counts/duration and safe failure guidance. History is available to read roles; browsing never starts another import. Refresh reloads the newest page; the latest run entering a new state also refreshes history. Active counters remain on the shared progress monitor.
- Separate searchable/paginated Manheim inventory with make/model/year filters, vehicle details, exclusion status and explicit publication.
- Current-page selection, bulk source publication/exclusion/restoration, and separate public-listing bulk hide/delete. Filter/page changes clear selections. Partial results show success/failure counts and per-vehicle guidance.
- OWNER/ADMIN manage named publication, removal and exception rules with grouped make/model/year, price/currency, mileage, fuel, transmission, location, VIN and selected-car conditions. New rules default disabled. Enabled automatic publication requires a preview and explicit confirmation before save. Future matching cars are covered by that confirmation.
- Six main sections with contextual tabs: overview, vehicles, automation, requests, site and settings. Advanced help is collapsible; bulk controls appear after selection. Shared local Georgian font matches the public brand.
- Inventory filters can seed publication rules; site filters can seed removal rules. Selected inventory and individual details can seed exception rules. Per-vehicle details explain matching rules and recent actions.
- Action-specific preview, activation confirmation, manual run, pause, search/type tabs, counters and explicit failure status. Form changes invalidate preview; unsaved rule navigation is confirmed.
- Rules can be disabled/deleted without deleting existing public listings. INVENTORY rules do not cancel overlapping PUBLISH rules and do not filter upstream inventory acquisition.
- Existing published/hidden/deleted connections are shown as links to vehicle management; inventory never automatically republishes them.
- OWNER/ADMIN may start sync; MANAGER may publish selected inventory; ANALYST can read. Server permissions remain authoritative.
- Vehicle photo gallery supports multiple uploads, main-photo selection, reordering, URL entry and removal; the media library lists uploaded images not yet attached to a listing.
- OWNER/ADMIN can manage published site copy with revision history, preview and publish; enquiry and subscription inboxes are available, with reviewed CSV export for the existing CRM.
- OWNER manages pricing markup; OWNER/ADMIN maintain route-based inland/ocean transport tariffs. Applying a saved tariff is explicit per listing, and saving the listing remains a separate step.
- CRM, calculator and employee pages are linked from the admin workspace. These links do not create a server-side CRM connection or sync employee accounts.

The visual direction remains a restrained operational sidebar/table workspace. Form fields and action states are the primary interaction; no dashboard marketing or mock metrics.

## Limits

Manheim full-snapshot coverage remains unverified; source absence never deletes existing inventory. Copart and IAA connectors are unconfigured because the member-authorized feed/schema and permitted-use terms are not available locally. No supported browser OAuth/SMS flow was confirmed. Direct CRM automation still needs an authenticated API contract, listing/CRM identity mapping and field/currency semantics; enquiries currently use reviewed CSV import. Local media storage is not production-grade shared storage. User/role provisioning remains outside this admin UI. No default credentials are created by the frontend.

## Source UI checks

Sources: labels Manheim-ის მომხმარებელი and Manheim-ის პაროლი; buttons Manheim-თან დაკავშირება, კავშირის გათიშვა, განრიგის შენახვა and მანქანების წამოღება.
Inventory: search label მარაგის ძიება; make/model/year fields; მონიშნულის გამოქვეყნება and მონიშნულის ამოღება bulk buttons. Publication/exclusion opens a native confirmation. Restore affects source inventory only.

Rules: separate ავტომატური წესები navigation, შესაბამისი მანქანების ნახვა preview, წესის შენახვა (disabled before preview for enabled PUBLISH), გამორთვა and წესის წაშლა.
Run states QUEUED/RUNNING are polled; terminal states are displayed with status and safe error guidance. No raw upstream response is rendered. ERROR/RATE_LIMITED allow manual retry when the existing credential remains configured; the server enforces cooldown.

## Verification

TypeScript and production build pass. `quality/browser/owner-workflow-smoke.mjs` passed against the parent's isolated real MySQL/Core/connector fixture: connection failure/success and cleared passwords, schedule on/off, filtered source bulk publication, separate public bulk hide/delete, previewed rule auto-publication, rule disable/delete, source exclusion/restoration, mobile layout, empty browser storage and logout. Completed import display was also checked directly. Desktop/mobile screenshots under ignored `.tools/browser-artifacts/owner-*.png` were visually inspected; no entered secret fields were captured. These checks do not establish live Manheim account access.

## Site management

Site → Page management organizes existing website content by page and rendered block. OWNER/ADMIN can edit copy, upload or link images/videos, manage separate desktop/mobile hero/journey media, show/hide sections and articles, inspect the actual website with a five-minute private preview, compare changes, publish with revision protection, and load old versions into the form. Unsaved form changes are protected across navigation/logout; no persistent server autosave is claimed. PUBLIC_SITE_URL can configure the public preview origin when launching/building the admin; local default is the same host on port3000. Video uploads accept MP4/WebM up to100MiB, images JPEG/PNG up to10MiB. See docs/SITE-MANAGEMENT-2026-11-11.md for verification and limitations.
