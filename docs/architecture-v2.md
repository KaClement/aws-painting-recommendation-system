# Architecture v2: a semantic layer sidecar

v1 ([architecture_v1.png](architecture_v1.png)) was a hosted platform with seven
components: NGINX, Frontend, Auth, Search Agent, Semantic Layer MCP, Semantic Layer
Service, Context Connection Service. It was too ambitious, and most of its open
problems (reaching private networks, credential storage, sending data to a third party,
product shape) came from being hosted.

v2 is **one service the customer adds to their own `docker-compose.yml`**. It reads
their databases, source code and docs, drafts a semantic layer, and serves the
approved version to agents over MCP.

The reasoning behind what the layer must contain is in
[semantic-layer-findings.md](semantic-layer-findings.md).

## 1. Shape: a modular monolith

One container, one process, split into modules with clear boundaries. Not
microservices.

- **It's a sidecar.** Customers add one service to their compose file. Seven
  containers to install is how you end up with the platform again.
- **One small team.** Microservices are for teams that need to deploy independently.
  We'd pay the costs (network calls, partial failures, versioning between services)
  without getting the benefits.
- **Clear module boundaries** let us split a piece out later if we ever need to.

### What happened to each v1 component

| v1 component | v2 |
|---|---|
| NGINX, Frontend, Auth | **Removed.** No UI. Review happens in git PRs; access is controlled by who can reach the port and who can merge. |
| Search Agent | **Removed.** The customer brings their own agent. We serve context; we don't answer questions. |
| Semantic Layer MCP | **Kept**, as an inbound adapter of the service, not a separate service. |
| Semantic Layer Service | **The core** (domain logic). |
| Context Connection Service | **The connectors module**, a set of outbound adapters. |

## 2. Inside: hexagonal (ports and adapters)

The core only knows abstract **ports**. Each technology is an **adapter** plugged into
one.

| Port | Adapters |
|---|---|
| Introspectable source (schema, masked samples) | Postgres, MySQL, … |
| Usage source (query logs) | `pg_stat_statements`, MySQL general/slow log |
| Code source | Folder of the other services' code (ORM models, enums, filters) |
| Docs source | Folder of docs, READMEs, OpenAPI specs |
| Definition store | Git folder of YAML files |
| Drafting model | Claude API, or a local model |
| Inbound | MCP server, CLI (`build`, `check`, `serve`) |

**Why:** all the variability is at the edges (many databases, many code languages, a
choice of LLM). Adding a new database or ORM parser means writing one adapter without
touching the core. The core can also be tested without real databases.

All source adapters are **read-only** and connect with a read-only database user
configured in compose. Query safety comes from database permissions, not from
filtering SQL keywords.

## 3. Build and serve are separate

```
 BUILD (offline, slow, uses an LLM)                  SERVE (online, fast, no LLM)

 connectors → extract evidence → draft  ──►  git  ──►  load approved → MCP tools
                                        (human merges PR)                  │
                                                                 drift check vs live schema
```

### Build path

1. **Extract evidence:** deterministic facts, each with its source. Examples: "the ORM
   declares `amount_cents: Integer`", "`OrderStatus.SHIPPED = 3`", "this join appears
   412 times in the logs", "`is_test = false` appears in 95% of queries on `orders`".
   No LLM in this step.
2. **Draft:** the LLM turns evidence into draft definitions and **cites the evidence**
   for each one. Personal-data columns are detected and masked before any sample
   reaches the model.
3. **Flag conflicts:** if the logs hold several different "revenue" queries, the
   drafter shows the candidates and how they differ. It never picks one.
4. **Rank for review:** priority = how much depends on the element (usage) × how easy
   its meaning is to get wrong (units, currencies, status values).
5. **Propose:** write draft files and open a branch or PR.

### Git in the middle

Git is the **source of truth**. Any index or cache the service builds can be rebuilt
from it.

- **Approval** = merging the PR. Only people allowed to merge can change definitions.
- **Versioning** = commit history.
- **Provenance** = every answer carries the definition id and the commit it came from.
- **Domains** = definitions are namespaced (`finance.revenue`, `marketing.active_customer`)
  with a stored resolution rule for when several match.

This answers the v1 open problem "graph DB vs git: which is the real copy?". Git is.
There is no separate graph DB to keep in sync.

### Serve path

- Loads **approved definitions only**. Drafts are never visible to agents.
- **No LLM on this path**, so the same question gives the same definition, with its
  version attached.
- MCP tools (first version): search a term or synonym, get a definition, list join
  paths between two tables, compile a metric to SQL.

### Drift check

Compares approved definitions to the live schema (`check` command, and periodically
while serving). A renamed or dropped column marks the affected definitions as broken
instead of letting them serve wrong SQL.

## 4. Why build and serve are separate

The two paths have opposite requirements:

| | Build | Serve |
|---|---|---|
| Speed | Minutes, batch | Milliseconds |
| Output | Probabilistic drafts | Deterministic answers |
| Trust | Needs human approval | Must be trusted as-is |

Mixing them would let unapproved guesses reach agents. That is the failure the
findings warn about (§3–§5).

## 5. Deployment

```yaml
services:
  semantic-layer:
    image: semlayer:latest
    environment:
      SOURCES: |
        orders_db: postgres://readonly@orders-db/orders
        billing_db: mysql://readonly@billing-db/billing
    volumes:
      - ./semantic:/semantic          # definitions (git): approved + drafts
      - ./services:/code:ro           # other services' source code
      - ./docs:/docs:ro               # docs
    ports: ["8080:8080"]              # MCP endpoint
```

- Credentials come from env vars or compose secrets. The service never stores them.
- The service reads metadata, query logs and small masked samples. It **does not copy
  the data**.

## 6. Build order

Prove serving is useful before building generation.

| Phase | Deliverable | Exit criterion |
|---|---|---|
| 0 | Definition file format, hand-written definitions for the `nimbus` DB | Format covers metrics, columns, enums, joins, filters, synonyms, domains |
| 1 | Serve only: MCP over hand-written YAML | Agent scores clearly better on `eval/gold_dataset.json` with the layer than without |
| 2 | Schema introspection + drift check | Renaming a column flags the definitions that depend on it |
| 3 | Drafting from schema + code | Column meanings, enum values and units drafted with evidence |
| 4 | Drafting from query logs | Metric candidates, conflicts shown side by side |
| 5 | Review ergonomics | Risk-ordered drafts, automatic PRs with evidence attached |

If phase 1 doesn't show a clear gain, generation won't save the project, and we find
out cheaply.

## 7. Still open

- Who the main user is: developers whose agents work on their own app (column and enum
  meanings matter most) or analysts asking business questions (governed metrics matter
  most).
- Which code languages and ORMs to support first.
- How to read query logs when customers haven't enabled them.
- Whether to also execute queries (read-only) or only return SQL.
