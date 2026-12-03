![Architecture](docs/architecture_v1.png)

# Semantic Layer Builder

An open-source platform that builds a knowledge graph of business entities from structured data and exposes it through a semantic layer that a search agent can query.

## Architecture

- **NGINX**: entry point that routes user traffic to the frontend.
- **Frontend**: the web UI. It talks to the authentication service, the search agent and the context connection service.
- **Authentication service**: handles user authentication.
- **Search Agent**: answers user queries through the Semantic Layer MCP.
- **Semantic Layer MCP**: MCP server that sits between the search agent and the semantic layer service.
- **Semantic Layer Service**: builds and serves the semantic model of business entities.
- **Context Connection Service**: manages connections to the underlying data sources.

## Repository layout

| Path        | Contents                                  |
|-------------|-------------------------------------------|
| `backend/`  | Backend API                               |
| `frontend/` | Web UI                                    |
| `jobs/`     | Ingestion jobs (`ingest_orders`, `ingest_partners`) |
| `shared/`   | Code shared between backend and jobs      |
| `infra/`    | Infrastructure                            |
| `eval/`     | Evaluation datasets                       |
| `e2e/`      | End-to-end tests (Playwright)             |
| `docs/`     | Design notes and diagrams                 |

## Getting started

```bash
pip install -r requirements.txt

make            # run backend and frontend together
make backend    # backend only (uvicorn, port 8000)
make web        # frontend only
```

## Tests

```bash
make test             # unit + integration
make test-unit
make test-integration
make test-e2e         # requires the full stack running
```

## Documentation

- [Design](docs/design.md)
- [Semantic layer findings](docs/semantic-layer-findings.md)
