# Semantic Layer — Findings

What I worked out, through a Socratic review of my architecture diagram, about what a
semantic layer for agents must contain and how it should be built. Ongoing; the
"Open problems" section lists what's still unresolved.

## 1. Schema is not semantics

My first version of the layer was a knowledge graph: tables as nodes, columns as
attributes, foreign keys as edges. **That is just the ER diagram**: an agent can
rebuild it from `information_schema` in one query, so it adds almost nothing.

Test case that broke it: *"What was our revenue last quarter?"* on

```
orders: id, customer_id, amount, discount, currency, status, created_at, shipped_at
```

The agent wrote `SELECT SUM(amount) FROM orders WHERE status = 'paid'`, and every
decision in that query was a guess:

| Decision | Who actually knows |
|---|---|
| Which statuses count (`paid` only? `refunded` minus refunds?) | Finance |
| Subtract `discount`? | Finance |
| EUR + USD: convert? at what rate? (summing them is meaningless) | Finance |
| Which date defines "last quarter": `created_at` or `shipped_at`? | Accounting rules |
| Calendar or fiscal quarter? | The company |

None of this is in the database. **That missing business meaning is the semantic
layer.**

## 2. What the layer must contain

- **Metrics**: named, exact definitions (e.g. `revenue = SUM(amount - discount)`
  converted to EUR, `status = 'paid'`, dated by `shipped_at`).
- **Column meanings**: description, unit, currency, meaning of each enum value.
- **Business vocabulary**: synonyms ("sales" = "turnover" = "revenue"), internal jargon.
- **Join paths**: how tables connect and by which route. Ambiguous when several routes
  exist (e.g. billing customer vs shipping customer → different "revenue per customer").
- **Default filters**: e.g. exclude test accounts.

## 3. Definitions are governed, not guessed

- Business terms like "active customer" can only be defined by a **human**: not the
  schema, not an LLM.
- Asking the user at question time gives **different answers to the same question**.
  So the layer stores **one approved definition per term**, and only **authorized**
  people can create or edit it.
- Departments legitimately disagree (Marketing: opened an email in 30 days; Finance:
  paid this quarter). So definitions are **scoped by domain** (`finance.active_customer`,
  `marketing.active_customer`).

## 4. Resolving ambiguity: defaults, determinism, provenance

- When several scoped definitions match and nobody can be asked (e.g. an unattended
  agent at 3 a.m.), a **stored resolution rule** decides: a precedence order (caller's
  domain → org default) or a default definition, set by data owners.
- With a human present, the agent may ask which definition to use.
- Never resolve it by agent-to-agent negotiation: it breaks **consistency**, so the
  same question on the same data gives different numbers week to week, and trust is gone.
- Every answer must show **provenance**: which definition (and version) produced the
  number.

## 5. Generation: draft automatically, approve by a human

What the platform can draft, and from what:

| Element | Input to draft from |
|---|---|
| Metrics | Query logs (how analysts actually compute things) |
| Default filters | Query logs |
| Column meanings | Schema + sample data |
| Join paths | Foreign keys + joins in query logs |
| Synonyms / jargon | Internal docs, dashboard titles, chat (not a generic thesaurus) |

Key rules:

- **Conflicts need a human.** If the logs contain three different "revenue" queries,
  the platform can't pick one. It shows the candidates and how they differ, and the
  customer chooses one or writes a new one.
- **Being used a lot doesn't make a query correct.** A query run 500 times without
  conflict can still be consistently wrong (e.g. summing EUR and USD). The platform
  can detect *inconsistencies*, never a mistake everyone makes the same way.
- Therefore **every generated metric is a draft until a human signs it off**. Without
  conflict, approval is just cheaper (one click, with the usage shown as evidence).
- Fixing a definition later does not undo the decisions already made with the wrong
  numbers.

> **The platform's job: draft fast, show the evidence, make human approval cheap,
> never remove the human.**

### Risk-based review: not every draft is equal

Test case: the LLM drafts `orders.amt_c` = "order amount in euros" from values
`4599, 12000, 899`. They are almost certainly **cents**, so every sum is off by 100×
(€17,498 reported vs €174.98 real), silently, in every query that uses the column. A
wrong description of `customers.email` misleads no calculation.

- Column drafts must capture **units / currency / scale**, not just a description.
- Rules based on data type or column kind (numeric, non-key, categorical) need endless
  special cases: `customer_id` is numeric but never summed; `married` is categorical
  but never queried.
- The property that ranks them correctly is the **access pattern**, which can be
  measured from the query logs:

> **Review priority = how much depends on the column (usage in query logs and approved
> metrics) × how easy its meaning is to get wrong (units, currencies, status values).**
> Heavily used columns get reviewed first; unused columns with an obvious meaning can
> auto-publish.

### Personal data during generation

Drafting from **sample data** sends real rows to an LLM. Columns with personal data
(emails, names, addresses…) must be detected and masked or skipped *before* sampling.

## 6. Implications for the architecture diagram

- The diagram needs a **review & approval workflow** (UI + roles) for drafted
  definitions. Today, nothing in it lets a human correct the layer.
- The Semantic Layer Service needs **domains, versioning, a resolution rule and
  provenance** in its data model, not just entities and relationships.

## Open problems (not yet covered)

- Storage: graph DB vs git: which one is the real copy?
- Schema drift: what happens to approved definitions when a column is renamed or dropped.
- Security: user identity flowing through agent → MCP → data source; credential storage;
  data permissions.
- Reaching customer databases inside private networks.
- Query safety: rely on a read-only DB role instead of keyword filtering.
- Product shape: search bar for humans vs MCP for external agents.

next convo : 

Everything we covered is in docs/semantic-layer-findings.md.

To pick up later, start a new session with /socratic-tutor resume from: and paste this block:

TOPIC: Semantic layer platform design (critique of user's Excalidraw architecture:
User→NGINX→Frontend↔Auth; Frontend→Search Agent, Frontend→Context Connection Service;
CCS↔3 DBs; CCS↔Semantic Layer Service; Semantic Layer MCP between Search Agent and SL Service)
LEVELS: 1 layer/generation 3 | 2 storage/versioning 2 | 3 schema drift 2 | 4 security 1 |
5 reaching customer DBs 1 | 6 query safety 2 | 7 product shape 1
COVERED: schema≠semantics; metrics/column meanings/synonyms/join paths/default filters;
human-approved, domain-scoped definitions; default resolution rule; determinism; provenance;
draft-then-approve; heavy usage ≠ correct; units (cents); review priority = usage × ambiguity;
mask personal data before sampling. Notes in docs/semantic-layer-findings.md
MISCONCEPTIONS: trusted heavily used queries; leader-follower replicas confused with network
reachability; keyword filter for SQL safety; IAM for platform users ≠ data permissions
NEXT: Q22, graph DB + git: which store holds the real copy, write order, what happens on partial failure
