# analytics — foundation

Java 21 / Spring Boot 3.5.16. Independent executable Spring Boot module.

Build all modules from repository root: ./mvnw verify (Windows: .\mvnw.cmd verify).
Run: java -jar services/analytics/target/app.jar

Default profile standalone starts with no database/broker and no external calls.
Use SPRING_PROFILES_ACTIVE=infrastructure with DATABASE_URL, DATABASE_USERNAME,
DATABASE_PASSWORD, RABBITMQ_HOST, RABBITMQ_USERNAME, RABBITMQ_PASSWORD.
RABBITMQ_PORT defaults to 5672. SERVER_PORT can override the module port.
Infrastructure profile executes this service's own Flyway migration only.

Public health: GET /actuator/health. All admin/internal routes deny access by
policy until authenticated session/service identities are implemented. No default
password or credential-taking endpoint exists. A healthy process does NOT mean
an auction account is connected. Connectors remain UNCONFIGURED.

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
