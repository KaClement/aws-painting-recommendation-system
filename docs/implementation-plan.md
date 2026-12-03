# Implementation plan

How to build [architecture-v2.md](architecture-v2.md), step by step, starting from
beginner-level Python. Each step is small, ends with something you can run, and has a
**Done when** check. Don't start a step until the previous one is done.

The order follows the architecture's build order (§6): **prove that serving
definitions helps an agent before building anything that generates them.** Phases 0
and 1 are planned in detail. Phases 2 to 5 are sketched, because what you learn in
phase 1 will change them.

## Where the project is today

| What | State |
|---|---|
| Design | Done: [architecture-v2.md](architecture-v2.md), [semantic-layer-findings.md](semantic-layer-findings.md) |
| Data | Done: Nimbus in [data/](../data/README.md) (`nimbus.db` is ready to query) |
| Eval | 40 gold questions, plus a notebook comparing Auto Ontology with a schema-only baseline |
| Service code | Not started. `backend/app.py` connects to MySQL with placeholder credentials as soon as it's imported, and the Makefile points to a `backend/main.py` that doesn't exist |

**What the last eval run showed:** the baseline (the model with only `schema.sql`)
scored **12/12** on the relational questions. These questions are answered by the
schema alone, so a semantic layer can't beat the baseline on them. Phase 1's exit
criterion ("agent scores clearly better with the layer") needs questions whose
answer depends on a **business definition**. Step 0.4 adds them.

## The tools you'll use

Keep the list short. Each library does one job.

| Library | Job | First used in |
|---|---|---|
| `pyyaml` | Read YAML files into Python dicts | Step 0.2 |
| `pydantic` | Check that those dicts have the right shape, with clear error messages | Step 0.2 |
| `sqlite3` (built in) | Query `nimbus.db` | Step 1.3 |
| `pytest` | Tests | Step 0.1 |
| `mcp` (official Python SDK, `FastMCP`) | Expose your functions to agents | Step 1.5 |
| `argparse` (built in) | The `build` / `check` / `serve` command line | Step 1.4 |
| `psycopg` | Postgres, but not before phase 2 | Phase 2 |

Leave out FastAPI/uvicorn for now: MCP is the only inbound adapter the design needs.

## Folder layout

You'll grow into this layout. Create files only when a step needs them.

```
semantic/                    # the definitions (git = source of truth)
  nimbus/
    tables/orders.yaml       # column meanings, units, enum values
    joins.yaml               # how tables connect
  finance/
    net_revenue.yaml         # one metric per file
backend/
  semlayer/                  # the Python package
    __init__.py
    models.py                # pydantic classes: Metric, Table, Column, Join
    store.py                 # load + validate every YAML file in semantic/
    core.py                  # search, get, join path, compile metric (pure functions)
    sources/sqlite.py        # read the live schema (phase 2)
    cli.py                   # python -m semlayer check / serve
    mcp_server.py            # thin wrapper: MCP tools call core.py
  tests/unit/                # one test file per module
eval/
  gold_dataset.json          # existing questions
  gold_definitions.json      # new: questions that need a definition (step 0.4)
```

**The one rule that gives you the hexagonal design without the jargon:** `core.py`
never imports `sqlite3`, `mcp`, `yaml` or anything that talks to the outside. It
only receives Python objects and returns Python objects. Everything else calls it.
This keeps it easy to test, and adding Postgres or MySQL later won't touch it.

---

## Phase 0: the definition format, written by hand

**Goal:** decide what a definition file looks like, and write the Nimbus definitions
yourself. No AI, no server.

### Step 0.1: clean up and set up

- Delete the MySQL code in `backend/app.py`. It runs a connection when imported,
  which will break tests.
- Create `backend/semlayer/__init__.py` (an empty file is fine) and
  `backend/tests/unit/test_smoke.py` containing `def test_ok(): assert True`.
- Add `pyyaml`, `pydantic` and `pytest` to `requirements.txt` and install them in
  `.venv`. Remove `typing` from that file: it's part of Python, and the pip package
  with that name is an old backport.
- Add a `pytest.ini` (or a `[tool.pytest.ini_options]` section in `pyproject.toml`)
  with `pythonpath = backend`, so the tests can run `import semlayer`.

**Learn:** virtual environments, packages (`__init__.py`), running `pytest`.
**Done when:** `make test-unit` shows 1 passed.

### Step 0.2: the format as pydantic models

Write the YAML for **one** metric and **one** table by hand first, then the pydantic
classes that match them. Start with this, and change it to suit you:

```yaml
# semantic/finance/net_revenue.yaml
id: finance.net_revenue
kind: metric
domain: finance
description: Subscription money kept, in USD. Paid orders minus refunded orders.
synonyms: [revenue, net revenue, sales, turnover]
table: orders
measure: SUM(CASE WHEN status = 'paid' THEN amount_usd
                  WHEN status = 'refunded' THEN -amount_usd ELSE 0 END)
time_column: billed_at        # which date defines "last month"
filters: []
owner: finance
```

```yaml
# semantic/nimbus/tables/orders.yaml
id: nimbus.orders
kind: table
description: One billing attempt for a subscription.
columns:
  amount_usd:   {description: Amount charged, unit: USD}
  local_currency: {description: "Customer's display currency only. Never convert or group revenue by it."}
  status:
    description: Outcome of the billing attempt
    values:
      paid: Charge succeeded
      failed: Charge declined; no money received
      refunded: Charge succeeded and was later refunded
```

```python
# backend/semlayer/models.py (start)
from typing import Literal
from pydantic import BaseModel

class Metric(BaseModel):
    id: str
    kind: Literal["metric"]
    domain: str
    description: str
    synonyms: list[str] = []
    table: str
    measure: str
    time_column: str | None = None
    filters: list[str] = []
    owner: str
```

Add `Column`, `Table` and `Join` the same way.

**The definitions above are examples, not decisions.** Whether refunds are subtracted
is a business choice (findings §3). Make the choice for Nimbus as if you were finance,
and write it down.

**Learn:** classes, type hints, `Literal`, default values, `BaseModel`.
**Done when:** a test loads `net_revenue.yaml` with `yaml.safe_load`, passes it to
`Metric(**data)`, and another test shows that a file missing `measure` raises
`ValidationError`.

### Step 0.3: load and check every file

`store.py` has one function, `load_all(folder) -> Store`. It walks `semantic/`
(`Path.rglob("*.yaml")`), builds the right model from each file's `kind`, and refuses:

- duplicate `id`s;
- a metric whose `table` has no table definition;
- a join that names a table or column that isn't defined.

Collect **all** the problems and report them together, rather than stopping at the
first one. A reviewer wants the full list.

**Learn:** `pathlib`, dictionaries, raising and catching exceptions.
**Done when:** the tests cover a good folder and each kind of bad folder (make small
folders under `tests/unit/fixtures/`).

### Step 0.4: definition questions for the eval

Add 8 to 12 questions to `eval/gold_definitions.json` where the obvious SQL gives the
wrong number. Each one needs a definition you decide, and the gold answer computed
from it. Nimbus has good candidates:

| Question | Why the schema alone gets it wrong |
|---|---|
| What was net revenue in November 2026? | Are refunds subtracted? Which date counts? |
| How many active subscribers do we have? | Are `paused` subscribers active? What about gift cards? |
| What is our MRR? | Plan price × active subscriptions, but which statuses count? |
| Which titles can EMEA viewers watch today? | Needs the `GLOBAL` region too, and `end_date` relative to "today" |
| What is the completion rate for series? | Per session or per episode? Do Kids profiles count? |
| How many titles left the catalogue? | `end_date < today` on **every** licence of the title, not just one |

Use the same fields as `gold_dataset.json`, plus a `definition` field with the id
the question depends on.

**Done when:** you've run the notebook baseline on these questions and it **gets
some wrong**. If it gets them all right, the questions don't test definitions: make
them harder before going on. This check is the most important one in the plan.

### Step 0.5: write the Nimbus layer

Write tables (columns, units, enum values) for all 13 tables, the joins (copy the
relationships from [data/README.md](../data/README.md)), and one metric or filter for
each step 0.4 question. Add synonyms where people's words differ from column names.

**Done when:** `load_all("semantic")` loads everything with no problems, and every
`gold_definitions.json` question points to a definition that exists.

---

## Phase 1: serve the definitions, then prove they help

### Step 1.1: search

In `core.py`, write `search(store, text) -> list[Hit]`: it lowercases the text and
matches it against ids, synonyms and descriptions, with the best matches first. Plain
word matching is enough: no embeddings and no LLM (the serve path is deterministic).

**Learn:** string methods, `sorted(..., key=...)`, small dataclasses.
**Done when:** tests show that `search("turnover")` finds `finance.net_revenue` and
`search("cancelled")` finds the `users.status` column.

### Step 1.2: get a definition and find join paths

- `get(store, id)` returns the definition, or a clear "not found" with the closest
  ids.
- `join_path(store, a, b)` returns the chain of joins from table `a` to table `b`. It's
  a breadth-first search over the joins: a classic beginner exercise worth doing by hand
  (`collections.deque`). If several shortest paths exist, return them all, because the
  agent must see the ambiguity (findings §2).

**Done when:** `join_path("titles", "partners")` goes through `licenses`, and a test
covers two tables that have no path between them.

### Step 1.3: compile a metric to SQL

`compile_metric(store, id, start=None, end=None) -> str` builds
`SELECT <measure> AS <name> FROM <table> WHERE <filters and time range>`. Then, in a
test only, run the SQL on `nimbus.db` with `sqlite3` and check the gold number.

Pass the dates as query parameters (`?`) when running the query, and never paste
user input into SQL. The measures and filters come from reviewed YAML, so they're
trusted. Dates from callers are not.

**Done when:** for every metric, the compiled SQL returns the gold answer on
`nimbus.db`.

### Step 1.4: the `check` command

`python -m semlayer check semantic/` runs `load_all` and prints the problems, exiting
with code 1 if there are any. This is the command a CI job will run on every pull
request that changes definitions: it's how "approval = merging the PR" stays safe.

**Learn:** `argparse`, `if __name__ == "__main__":`, `sys.exit`.
**Done when:** breaking a YAML file makes the command fail with a readable message.

### Step 1.5: the MCP server

`mcp_server.py` creates a `FastMCP` server with four tools: `search_terms`,
`get_definition`, `join_path` and `compile_metric`. Each tool is a few lines that
call `core.py`. Every answer includes the definition `id` and the git commit
(`git rev-parse HEAD`, read once at startup). That's the provenance in the
architecture's §3.

Load the store **once** at startup, not on every request.

**Learn:** decorators (`@mcp.tool()`), docstrings (the agent reads them to choose a
tool).
**Done when:** you can call the tools from Claude Code (`claude mcp add`) or the MCP
Inspector, and ask "what is net revenue?" and get the YAML definition back.

### Step 1.6: the phase 1 eval

Add a third system to the notebook, **layer**: the same model and prompt as the
baseline, plus what the layer returns for the question. Start simple: call
`core.search` directly and put the top definitions in the prompt. Then run all
three systems on `gold_definitions.json` and on the relational questions.

**Exit criterion (architecture §6):** the layer clearly beats the baseline on the
definition questions, and isn't worse on the relational ones. Write the scores and
what failed into `docs/`. If there's no clear gain, stop and work out why before
phase 2.

---

## Phases 2 to 5 (sketch)

| Phase | Steps | New Python ideas |
|---|---|---|
| **2. Introspection + drift** | `sources/sqlite.py`: read tables and columns (`PRAGMA table_info`). `check` also compares definitions with the live schema and marks the ones that use a missing column as broken. Then add `sources/postgres.py` with the same functions, behind a small `Protocol` class. Test it by renaming a column in a copy of `nimbus.db`. | `typing.Protocol`, temporary files in tests (`tmp_path`) |
| **3. Drafting from schema + code** | `build`: collect evidence (columns, distinct values of short text columns, ORM enums) as plain records with their source, mask personal-data columns, then ask Claude to draft YAML that **cites the evidence**. Write drafts to a `drafts/` folder that serve never loads. Compare the drafts with your hand-written phase 0 files: that's your accuracy measure. | Calling the Claude API, JSON output, regexes for masking |
| **4. Drafting from query logs** | Read `pg_stat_statements`, group the queries that compute the same thing, and show conflicting "revenue" candidates side by side. Never pick one automatically. | Parsing SQL (`sqlglot`), grouping and counting |
| **5. Review ergonomics** | Order drafts by usage × risk, and open a branch or PR with the evidence attached. | `subprocess` with git, the `gh` CLI |

The Docker image and compose example (`infra/`) can wait until phase 2, when there's
a live database to connect to.

## Habits that will save you time

- **Write the test first** when the expected result is clear (search, join paths,
  compiled SQL). Run `make test-unit` after every small change.
- **One commit per step**, with the step number in the message. If a step takes more
  than a few sessions, split it.
- **Keep the notebook for experiments, the package for code that stays.** When a
  notebook cell works, move it into `semlayer/` and import it from the notebook.
- **When something fails, read the whole error message from the bottom up.** The last
  line says what went wrong, and the lines above say where.
- **Don't add a library until a step needs it.**

## Still open (from architecture §7), and when to decide

| Question | Decide by |
|---|---|
| Main user: developers' agents or analysts | End of phase 1: look at which questions the layer helped with most |
| Execute queries or only return SQL | Step 1.5: start with SQL only, and add read-only execution if the eval shows agents struggle to run it |
| Which ORMs first | Start of phase 3 |
| Query logs when they're not enabled | Start of phase 4 |
