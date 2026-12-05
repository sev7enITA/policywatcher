# Runtime ownership and failure handling

| Surface | Contract and state owner | Failure handling |
| --- | --- | --- |
| Web and public API | Next.js routes in `src/app` call services in `src/lib`. Prisma reads the configured database. The agent gateway and enterprise pilot serve OpenAPI contracts. | Public evidence keeps its provenance and publication status. The API contract defines the status returned for unavailable data. |
| Stable scraper | `src/lib/scraper.ts` controls source retrieval and validation. Optional rendering is an authenticated HTTP call. | Use the configured fallback sequence and record the result. A failed retrieval cannot establish a changed document. |
| Renderer | `POST /render` accepts a URL and returns HTML, final URL and status. Bearer authentication, target allowlists, concurrency and size limits apply. | Web uses bounded requests. Operators inspect authenticated readiness and local logs. [Renderer contract](../renderer/README.md) |
| VPS operations agent | The admin service calls fixed status, backup, update, smoke and rollback operations with its own bearer credential. | Inspect the operation ledger, run the fixed smoke and roll back to the recorded version if needed. [Agent contract](../vps-agent/README.md) |
| Experimental worker | `scripts/engine-worker.ts` claims durable tasks beside the database owner. The isolated channel has separate state and publication controls. | Inspect the task state and retry eligibility. Evidence holds require review. [Preview qualification](architecture/engine-v6-qualification-campaign.md) |
| Extension and mobile | Clients read public contracts. `shared/` holds reusable types and pure logic. Each client owns local storage and its release version. | Client smoke and contract tests exercise compatibility independently of a web deployment. |

```mermaid
flowchart TD
    Source[Scheduled source check] --> Fetch[Retrieve and validate]
    Fetch -->|Rendering required| Renderer[Authenticated renderer]
    Renderer --> FetchResult[Evaluate retrieved evidence]
    Fetch -->|Direct response| FetchResult
    FetchResult -->|Accepted| Evidence[Persist evidence and compare]
    FetchResult -->|Failed or insufficient| Hold[Record failure or hold]
    Hold -->|Eligible next attempt| Source
    Hold -->|Review needed| Review[Operator reviews source and history]
```

## Schema, migration and seed

Edit `prisma/schema.prisma` as the canonical model. The provider adapter materializes `prisma/postgresql/schema.prisma` from it. Version SQL migrations separately under each provider's migrations directory. Review both histories for each model change, deploy to disposable databases and compare the resulting schema. The PostgreSQL CI job checks drift, imports a SQLite rehearsal fixture and reconciles evidence. `prisma/seed.ts` owns the disposable demo data. Production upgrades follow the migration runbook. [PostgreSQL rehearsal](postgresql-rehearsal.md)

## Runtime privileges

Give each process its own service identity. The renderer needs its browser runtime, allowed HTTPS egress and renderer token. The operations agent needs access to its renderer version directories, fixed service operations and the renderer smoke credential. The web service needs database access, its admin signing secret and only enabled integration credentials. The worker needs its own database context and enabled provider credentials. Keep the ability to manage services, sign admin cookies and publish production evidence with the designated processes. Compare the effective host grants with these responsibilities during staging qualification.
