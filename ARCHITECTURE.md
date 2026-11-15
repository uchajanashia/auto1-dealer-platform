# Architecture and business logic

```mermaid
flowchart LR
  Web[Next.js public catalog] --> Core[Spring Boot Core API]
  Admin[React dealer workspace] --> Core
  Core --> CoreDB[(Core MySQL)]
  Core --> Connector[Manheim connector]
  Connector --> SourceDB[(Manheim MySQL)]
  Connector --> Upstream[Authorized upstream / local fixture]
```

The deployment also includes RabbitMQ and service skeletons. The implemented Core/Manheim import path uses explicit HTTP contracts and persistent projections; the diagram does not imply that all event-bus or analytics capabilities are complete.

| Boundary | Source | Responsibility |
| --- | --- | --- |
| Public storefront | `apps/web` | Server-rendered published catalog, detail/media, CMS, enquiry proxies, search URLs and SEO routes |
| Administration | `apps/admin/src` | Session-based owner workflows, inventory, rules, publication, CMS/media, enquiries, tariffs |
| Core | `services/core-api` | Authorization, revision checks, public listings, source projections, automation, audit, pricing and content |
| Connector | `services/connector-manheim` | Provider connection, encrypted credentials, normalized source inventory, import jobs/history and schedule |
| Contracts | `contracts` | JSON schemas, examples and contract tests |
| Browser preview | `apps/admin/demo` | Original inventory/rule components connected to an invented, memory-only API model |
| Local fixture runner | `quality/mysql-manheim-smoke.mjs`, `quality/demo-preview.mjs` | Real MySQL and real services, isolated loopback upstream, verified synthetic owner workflows |

## Invariants worth reviewing

1. **Import is not publication.** A source projection remains inventory until an explicit action or eligible enabled rule creates a public listing.
2. **Dealer decisions survive source refreshes.** Manual edits freeze the editable snapshot; source updates cannot silently replace the dealer's work. Manual exclusion, hide and delete are not undone by an import.
3. **Outages are not removals.** Authentication failure or an unavailable source must not imply disappearance of inventory.
4. **Revisions prevent accidental overwrites.** Public-listing revisions and source-management revisions reject stale edits. Bulk operations return per-item outcomes rather than pretending all succeeded.
5. **Automation is bounded and explicit.** Filter groups express alternatives, conditions narrow matches, publish needs preview in the UI, and exclusion/hide take precedence. Scheduled execution and its cursor are backend capabilities.
6. **Unknown money remains unknown.** Price type, currency and missing cost components remain explicit; a current bid is not a confirmed final landed price.
7. **Credentials stay server-side.** Admin uses server sessions and fresh CSRF tokens; provider credentials are stored encrypted by the connector. The browser preview has no credentials or authentication simulation.

Review `ListingService`, `SourceInventoryService`, `BulkManagementService`, `InventoryRuleService`, `VehicleDetails`, the connector workflow classes and their tests for the implementation. SQL migrations preserve the individual data models and service ownership.

## Preview scope

`SourceInventory.tsx` and `ImportRules.tsx` are imported unchanged from the real app. The preview shell adds a scope notice, two navigation entries and a small publication-state view. `model.mjs` provides a deterministic fixture API and implements only the methods those components need. No network fallback exists.

The adapter demonstrates filtering, preview, publication, exclusion and basic precedence. It is not a second implementation of the production backend: no sessions, database, durable revisions, imports, audit, background scheduler, indexing worker or concurrency guarantees run in Pages. A rule is evaluated synchronously when saved/run. Reload discards every change. The full Java/MySQL runner is the reference for backend behavior.
