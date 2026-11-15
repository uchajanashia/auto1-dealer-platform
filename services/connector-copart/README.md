# connector-copart — foundation

Java 21 / Spring Boot 3.5.16. Independent executable Spring Boot module.

Build all modules from repository root: ./mvnw verify (Windows: .\mvnw.cmd verify).
Run: java -jar services/connector-copart/target/app.jar

Default profile standalone starts with no database/broker and no external calls.
Use SPRING_PROFILES_ACTIVE=infrastructure with DATABASE_URL, DATABASE_USERNAME,
DATABASE_PASSWORD, RABBITMQ_HOST, RABBITMQ_USERNAME, RABBITMQ_PASSWORD.
RABBITMQ_PORT defaults to 5672. SERVER_PORT can override the module port.
Infrastructure profile executes this service's own Flyway migration only.

Public health: GET /actuator/health. All admin/internal routes deny access by
policy until authenticated session/service identities are implemented. No default
password or credential-taking endpoint exists. A healthy process does NOT mean
an auction account is connected. Connectors remain UNCONFIGURED.

## Official Sales Data feed prerequisites

Copart publicly documents a member-only CSV Sales Data download, refreshed every 15 minutes, for vehicles scheduled for sale. Its US public page currently reports a typical 55 MB file and fields by category (including lot number, sale time, location, make/model, body style, colors, damage, sale title, odometer and fuel), but does not publish an exact header/schema, encoding, delimiter/quoting rules, or a stable sample. Therefore this connector has no safe CSV parser yet.

Before implementing ingestion, the owner must provide a fresh, unmodified CSV downloaded through Copart's authenticated **Get New CSV Sales Data** flow, preserving the header row, and confirm that the account is a member in good standing. Do not send account passwords. Keep any sample local and uncommitted; inspect its real headers and rows before defining a strict mapping. Upload validation must reject malformed or incomplete snapshots and must never remove existing inventory on a failed/partial file.

Copart's [Image and Data License Agreement](https://www.copart.com/Content/US/EN/buyer/Sales/Image-and-Data-License-Agreement), last updated 2024-05-01 when checked, allows specified uses on the member's own website but restricts acquisition to the official “Get New CSV Sales Data” download, prohibits scraping, and forbids editing, altering, modifying, combining the licensed material with other content, or making derivative works. It also requires source attribution and an express statement that the site is not affiliated with or endorsed by Copart. Because AUTO1's planned vehicle view combines Copart material with AUTO1 price and transport values, do not import/display Copart licensed materials until Copart gives written permission or expressly confirms that exact combined presentation is permitted. Do not fetch vehicle pages or images by scraping. The official [CSV Sales Data page](https://www.copart.com/content/us/en/buyer/sales/download-sales-data) requires member sign-in for the current CSV and does not publish its exact schema.

## Deliberate foundation limits

- No real auction calls, token validation, schedule or importer yet.
- No broker consumers/publishers or persistence repositories wired yet.
- Flyway V1 is the initial service-owned schema, not a finished data model.
- Core catalog returns an honest empty page. SourceProjection is a pure domain
  state machine exercised in tests, NOT an in-memory production repository.
- Analytics ingestion/reporting not enabled; fabricated tracking is not collected.
- Production auth, credential encryption, transactions/outbox/inbox consumers,
  restore/load tests and source capabilities remain future implementation work.

Tests verify boot/health and closed security boundaries. Core also verifies
publication, source revision/removal, manual suppression and dealer override rules.
