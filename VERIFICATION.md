# Verification record

Prepared from the existing dealer/catalog application on 2026-11-15. No original source files were modified. This is a source-and-demo preparation record, not a production certification.

## Checked

- Original administration TypeScript/Vite production build passed.
- Next.js Webpack production compilation, TypeScript and route generation passed locally. Initial dependency-junction tracing warnings were specific to that preparation environment; the [clean Node 24 hosted build](https://github.com/uchajanashia/auto1-dealer-platform/actions/runs/43736326546) subsequently passed after `npm ci`. The local runner uses Next dev with Webpack.
- Core and Manheim JAR packaging passed on Java 21.
- Real isolated MySQL integration passed: authenticated import, invalid credential replacement preservation, separate inventory and unique publication, dealer overrides, manual delete suppression, import history, expiry preservation, restart persistence, filtered searches, exclusion/restore, partial bulk results, saved rules, automatic filtered publication, scheduled import and disconnect/reconnect.
- Original frontend/helpers/contracts: 56 tests passed after installing the separately locked contracts dependencies and updating one stale source-filter expectation.
- Experimental browser-bridge local protocol tests: 44 passed; no live browser/provider session claimed.
- Pages adapter: four tests passed for grouped filters, inventory/publication separation, revision/exclusion checks, hidden-item suppression and fail-closed unknown endpoints.
- Docker Compose schema/interpolation validation passed with synthetic environment values. No containers were started for this check.
- Full native launcher passed its setup assertions and served the original admin (HTTP 200), storefront (HTTP 200) and search (HTTP 200) against its real Core/MySQL fixture. Four eligible synthetic vehicles were published for the walkthrough, without restoring hidden/deleted/excluded records.
- Static Pages build passed with TypeScript checking and relative asset references. Browser visual/interaction review is separate from these CLI checks.

- Java tests: Core **126 passed**, connector **87 passed**, no failures/errors/skips.
- Root npm dependency audit: zero reported vulnerabilities. The separately locked contracts toolchain initially reported one moderate AJV issue; AJV was pinned to 8.20.0, all tests passed again, and its audit reported zero. These are point-in-time npm results, not a security certification or Java dependency audit.

## Curated-copy fixes

- `TransportTariffController` and `TransportTariffService` were missing the same `database`/`infrastructure` profile guard used by other JDBC services. Added those guards after the standalone boundary tests exposed the application-context failure.
- The MySQL fixture test attempted to send read-only `updatedAt` back in a strict listing update DTO. The copied harness now excludes it.
- The public catalog deliberately ignores legacy provider-source URL parameters; one older test expected rejection. The test now explicitly verifies the current privacy boundary without changing the app behavior.
- One connector test expected a sliding size-two page overlap, but the implemented overlap cap is `size / 4`, which is zero for two rows. The fixture expectation now follows offsets 0/2/4/6 and still verifies continuing after known pages, unique counts, duplicates and partial-status protection; production import code was not changed.
- The contracts-only AJV dependency was updated from 8.17.1 to 8.20.0 with its lockfile.
- The preview runner uses configurable loopback frontend ports (5373/3035 by default), checks availability and uses Webpack for portable local startup.
- The demo-only Vite build resolves the existing Georgian font relatively. Original inventory and rule components remain unchanged.

## Not verified / not implemented

- Docker daemon was initially unavailable. No container startup or production deployment was performed for this snapshot.
- No real auction credentials were used and no live provider account was contacted by the integration fixture.
- Copart, IAA and analytics remain scaffold modules. Browser reconnect is experimental.
- No browser/desktop session was used for this preparation's CLI checks. Public Pages interaction should be checked before promotion.
- Production backup/restore, multi-instance storage, load testing, shared media durability and deployment security hardening are outside this snapshot's validation scope.

## Continuous integration

`.github/workflows/ci.yml` runs two independent jobs on Ubuntu 24.04: Node 24 tests/builds for the real frontend, contracts, experimental bridge and Pages preview; Java 21 Maven verification for Core and Manheim. Official checkout/setup actions are pinned to verified commit SHAs. CI uses clean lockfile installs, read-only repository permissions and no application secrets. The native MySQL fixture and deployment are deliberately separate. [Hosted run 43736326546](https://github.com/uchajanashia/auto1-dealer-platform/actions/runs/43736326546) completed successfully on 2026-11-15 for commit `22714744188fd46c751abc0630fc9cdf1caecdcb`. Both Node 24 and Java 21 jobs passed, including clean dependency installation, all configured tests and all three frontend builds. No CI-specific code fixes were required.

The publication boundary was checked with Git: `.tools`, root/nested `node_modules`, `dist`, `target` and `.next` are ignored; source, workflow and `docs/index.html` remain eligible.

## Reproducibility

Use the root lockfile for the apps, and `contracts/package-lock.json` for schema test tooling. Maven wrapper 3.9.11 and its SHA-256 checksum are committed; Java 21 is required. Native integration needs a local MySQL 8.4 distribution. No installed dependencies, private `.tools` run directory or credentials belong in Git.
