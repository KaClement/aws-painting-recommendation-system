# Semantic Layer Builder

An open-source service you add to your `docker-compose.yml`. It reads your databases
(read-only), your services' source code and your docs, drafts a semantic layer
(metrics, column meanings, enum values, join paths, synonyms) as files in git, and
serves the **human-approved** definitions to agents over MCP.

See [docs/architecture-v2.md](docs/architecture-v2.md) for the design, and
[docs/semantic-layer-findings.md](docs/semantic-layer-findings.md) for the reasoning
behind it. The previous platform design is kept in
[docs/architecture_v1.png](docs/architecture_v1.png) for reference.

## Repository layout

| Path       | Contents                                   |
|------------|--------------------------------------------|
| `backend/` | The service (build, check, serve)          |
| `infra/`   | Dockerfile and example compose file        |
| `eval/`    | Evaluation datasets                        |
| `docs/`    | Design notes and diagrams                  |

## Getting started

```bash
pip install -r requirements.txt
make backend    # uvicorn, port 8000
```

## Tests

```bash
make test             # unit + integration
make test-unit
make test-integration
```
