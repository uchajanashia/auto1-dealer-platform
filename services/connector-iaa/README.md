# connector-iaa — foundation

Java 21 / Spring Boot 3.5.16. Independent executable Spring Boot module.

Build all modules from repository root: ./mvnw verify (Windows: .\mvnw.cmd verify).
Run: java -jar services/connector-iaa/target/app.jar

Default profile standalone starts with no database/broker and no external calls.
Use SPRING_PROFILES_ACTIVE=infrastructure with DATABASE_URL, DATABASE_USERNAME,
DATABASE_PASSWORD, RABBITMQ_HOST, RABBITMQ_USERNAME, RABBITMQ_PASSWORD.
RABBITMQ_PORT defaults to 5672. SERVER_PORT can override the module port.
Infrastructure profile executes this service's own Flyway migration only.

Public health: GET /actuator/health. All admin/internal routes deny access by
policy until authenticated session/service identities are implemented. No default
password or credential-taking endpoint exists. A healthy process does NOT mean
an auction account is connected. Connectors remain UNCONFIGURED.

## Official API access prerequisites

IAA's public [B2B Connect portal](https://b2b-portal.iaai.com/) says registered teams can review standard APIs and view/download API documentation. The documentation itself is not publicly available without portal access, so this connector has no verified endpoint, authentication contract, inventory schema, photo rules, or permitted-use terms. A B2B portal account alone is not an API contract.

Before implementing a live adapter, the owner must provide IAA-issued API/feed documentation for the account, including approved API scopes, authentication and token renewal, inventory/listing endpoints and pagination, price semantics, photo access/attribution, rate limits, data-use terms, and sandbox/test stock identifiers. Provide documentation and a small authorized sample response locally; do not send passwords, API keys, or tokens in chat. Until then the connector remains `UNCONFIGURED` and must not scrape the consumer site or guess private endpoints.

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
