# pglockvet

[![CI](https://github.com/zaidrain06/pglockvet/actions/workflows/ci.yml/badge.svg)](https://github.com/zaidrain06/pglockvet/actions/workflows/ci.yml)
[![GitHub Release](https://img.shields.io/github/v/release/zaidrain06/pglockvet)](https://github.com/zaidrain06/pglockvet/releases)
[![Go Report Card](https://goreportcard.com/badge/github.com/zaidrain06/pglockvet)](https://goreportcard.com/report/github.com/zaidrain06/pglockvet)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE) [![Live Playground](https://img.shields.io/badge/Live_Playground-WebAssembly-2563eb)](https://zaidrain06.github.io/pglockvet/)

> **Try it in your browser:** [**Interactive Web Playground & Lock Queue Simulator**](https://zaidrain06.github.io/pglockvet/) — runs the real Go `pglockvet` engine client-side via WebAssembly (`GOOS=js GOARCH=wasm`), with zero server round-trips.

**`pglockvet`** is a catalog-aware PostgreSQL migration lock analyzer and production schema health auditor written in Go.

Purely static SQL linters evaluate `.sql` files in a vacuum: they either spam false-positive warnings on 100-row lookup tables or fail to highlight catastrophic `ACCESS EXCLUSIVE` lock-queue amplification on 50M-row hot tables—and they cannot see schema decay already sitting in `pg_catalog`.

`pglockvet` bridges static DDL analysis and live production telemetry:
1. **Static + Catalog-Calibrated Migration Checks (`pglockvet check`):** Parses PostgreSQL DDL (including nested `/* /* ... */ */` comments, `$tag$...$tag$` PL/pgSQL bodies, and explicit transaction boundaries) to detect blocking locks, table rewrites, runtime transaction errors, and missing `lock_timeout` guards—calibrating severity against real table row counts and byte sizes via `--db` or a zero-PII `--catalog` JSON snapshot.
2. **Read-Only Production Catalog Audits (`pglockvet audit`):** Inspects `pg_catalog` inside a strictly read-only (`SET default_transaction_read_only = on`), 5-second bounded transaction to detect unindexed foreign keys, invalid `CONCURRENTLY` indexes, redundant left-prefix B-Tree indexes, unused bloated indexes, and 32-bit `serial`/`int4` sequence exhaustion before writes halt.
3. **Zero-PII CI Snapshots (`pglockvet snapshot`):** Exports non-sensitive catalog metadata (`table sizes`, `index keys`, `FKs`, `sequence ratios`—zero table row data) to a portable `catalog.json` artifact so CI pipelines can run catalog-calibrated migration checks without direct network access to production PostgreSQL.

---

## Example Output

```text
[CRITICAL] PG001 [SHARE] — migrations/0092_add_index.up.sql:2
  Problem: CREATE INDEX without CONCURRENTLY acquires a SHARE lock blocking concurrent writes.
  Fix:     Use CREATE INDEX CONCURRENTLY outside a transaction block so writes are not blocked.
```

## How It Compares

Other tools lint PostgreSQL migrations too. This table lists what each project's own README states (December 2026); check their docs for the current state.

| | pglockvet | [Squawk](https://github.com/sbdchd/squawk) | [Eugene](https://github.com/kaaveland/eugene) | [MigrationPilot](https://github.com/mickelsamuel/migrationpilot) |
| :--- | :--- | :--- | :--- | :--- |
| Language / install | Go, single binary | Rust, via npm, Docker, pre-commit | Rust | Node 22+, VS Code extension, MCP server |
| Approach | Static lexer + optional catalog calibration | Rule-based migration linter | Traces the locks a migration takes against a database, plus linting | Parser-based, 112 rules |
| Severity uses real table sizes | Yes (`--db` or a zero-PII `--catalog` snapshot) | Not stated | Needs a live database to trace | Not stated |
| Audits a live schema (unindexed FKs, invalid indexes, sequence exhaustion, int4/int8 FK mismatch) | Yes (`audit`) | No | Not stated | Not stated |
| SARIF / GitHub Action | Yes | GitHub Action | Not stated | CI integration |

Where `pglockvet` is weaker today: it uses a hand-written SQL lexer rather than PostgreSQL's own parser, reads only `.sql` files (no ORM-generated migrations), has no auto-fix and no editor plugin, and is a young project with few users. If you need the broadest rule coverage or editor integration, the tools above are the more mature choice. If you want severity calibrated against your real table sizes, or a read-only audit of a running database next to the migration check, that is what `pglockvet` is for.

---

## Installation

```bash
go install github.com/zaidrain06/pglockvet/cmd/pglockvet@latest
```

Or build from source:

```bash
git clone https://github.com/zaidrain06/pglockvet.git
cd pglockvet
go build -o pglockvet ./cmd/pglockvet
```

---

## Quick Start

### GitHub Action (PR Annotations & Code Scanning SARIF)

Integrate `pglockvet` into your CI/CD pipeline to automatically annotate Pull Requests and upload security findings to GitHub Code Scanning.

```yaml
jobs:
  pglockvet:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Run pglockvet
        uses: zaidrain06/pglockvet@v0.3.0
        with:
          # Path to your migration files
          paths: ./migrations
          # Optional: Path to catalog snapshot JSON
          catalog: ./catalog.json
          # Use 'github' format for PR annotations
          format: github
          # Severity level to fail on
          fail-on: high
          # Output file for the SARIF report
          sarif-file: results.sarif
      - name: Upload SARIF file
        uses: github/codeql-action/upload-sarif@v3
        with:
          sarif_file: results.sarif
```

| Input | Description | Default |
| :--- | :--- | :--- |
| `paths` | Directory containing `.sql` migration files | `./migrations` |
| `catalog` | Path to catalog snapshot JSON | `` |
| `format` | Output format (`github`, `sarif`, `text`) | `github` |
| `fail-on` | Severity level to fail on (`low`, `medium`, `high`, `critical`) | `high` |
| `sarif-file` | Filename to write the SARIF report | `` |

---

### 1. Vet SQL Migration Files (Offline or Catalog-Calibrated)

```bash
# Pure static DDL lock analysis
pglockvet check --format text ./migrations

# Calibrate severity against a zero-PII production catalog snapshot
pglockvet check --catalog catalog.json --format text --fail-on high ./migrations

# Emit GitHub Code Scanning SARIF 2.1.0 output
pglockvet check --catalog catalog.json --format sarif --sarif-out results.sarif ./migrations
```

### 2. Audit a Live PostgreSQL Schema (Read-Only)

```bash
pglockvet audit --db "postgres://readonly_user@db.internal:5432/app?sslmode=require"
```

### 3. Capture a Zero-PII Catalog Snapshot for CI

```bash
pglockvet snapshot --db "$READONLY_DATABASE_URL" --out catalog.json
```

---

## Migration Tool Layouts

Only the forward (up) half of a migration is analyzed by default:

| Tool | Handled |
| :--- | :--- |
| golang-migrate | `*.down.sql` files skipped |
| goose | everything after `-- +goose Down` ignored |
| dbmate | everything after `-- migrate:down` ignored |
| Flyway | undo files `U<version>__*.sql` skipped |
| Prisma / plain SQL | each `migration.sql` analyzed as is |

Tables created by `CREATE TABLE` earlier in the same migration are treated as empty, so index, constraint and type changes on them are not reported. A foreign-key index created by any other migration in the scanned set counts for `PG008`.

## Tested on Real Migration Sets

Run against the SQL migrations of Mattermost, Cal.com, supabase/postgres and Formbricks (about 1,500 files), `pglockvet check` reports 179, 58, 20 and 71 findings respectively. Sampled `PG001` (non-concurrent index builds) and `PG004` (column type rewrites) findings were real hazards on populated tables. Ruby/Python ORM migrations (Rails, Django, Alembic) are not parsed, only `.sql` files.

Write-up: [I ran a Postgres lock linter over 1,479 migrations from four open-source projects](https://dev.to/zaidrain06/i-ran-a-postgres-lock-linter-over-1479-migrations-from-four-open-source-projects-2amm).

---

## [Contributing](./CONTRIBUTING.md)

We welcome contributions! Check out our [good first issue](https://github.com/zaidrain06/pglockvet/labels/good%20first%20issue) label to get started.

---

## Rule Matrix

### Migration DDL Rules (`pglockvet check`)

| Rule | Default Severity | Lock / Hazard | What It Catches |
| :--- | :--- | :--- | :--- |
| **`PG001`** | `CRITICAL` | `SHARE` / `ACCESS EXCLUSIVE` | `CREATE INDEX` or `DROP INDEX` without `CONCURRENTLY` |
| **`PG002`** | `CRITICAL` | `RUNTIME_ERROR` | `CREATE/DROP INDEX CONCURRENTLY` or `VACUUM` inside an explicit `BEGIN...COMMIT` block |
| **`PG003`** | `MEDIUM` (`CRITICAL` on hot tables with a catalog) | Lock-Queue Amplification | `ALTER TABLE` executed without an active `SET [LOCAL] lock_timeout` |
| **`PG004`** | `CRITICAL` | `ACCESS EXCLUSIVE` (Rewrite) | `ALTER COLUMN ... TYPE` full-table rewrite hazard |
| **`PG005`** | `HIGH` | `SHARE ROW EXCLUSIVE` | `ADD CONSTRAINT ... FOREIGN KEY` or `CHECK` without `NOT VALID` |
| **`PG006`** | `HIGH` | `ACCESS EXCLUSIVE` (Scan) | `SET NOT NULL` without a pre-validated `CHECK (col IS NOT NULL)` constraint |
| **`PG007`** | `CRITICAL` | `ACCESS EXCLUSIVE` (Rewrite) | `ADD COLUMN ... DEFAULT <volatile>` bypassing PG 11+ fast metadata defaults |
| **`PG008`** | `MEDIUM` | Cascading Lock Risk | Foreign key added without a supporting leading index in the migration or catalog |
| **`PG009`** | `HIGH` | `ACCESS EXCLUSIVE` | `TRUNCATE` or explicit `LOCK TABLE` in application migrations |
| **`PG010`** | `HIGH` | `SHARE UPDATE EXCLUSIVE` (scan) | `ATTACH PARTITION` of a child without a pre-validated `CHECK` constraint matching its bounds |
| **`PG011`** | `HIGH` | `SHARE ROW EXCLUSIVE` | `CREATE TRIGGER` or `ALTER TABLE ... ENABLE/DISABLE TRIGGER` without an active `lock_timeout` |

> **Catalog Calibration:** When `--db` or `--catalog` is supplied, hot tables (`>= 1M` live rows or `>= 512 MiB`) escalate `HIGH` lock hazards to `CRITICAL` with exact row/byte telemetry, while tiny lookup tables (`< 1,000` rows and `< 1 MiB`) calibrate scan-bound warnings (`PG003`, `PG005`, `PG006`) down to `INFO`.

> **Inline Suppression:** Add `-- pglockvet-ignore: PG001, PG003` immediately above a reviewed statement.

### Production Catalog Rules (`pglockvet audit`)

| Rule | Severity | What It Catches |
| :--- | :--- | :--- |
| **`CAT001`** | `HIGH` | **Unindexed Foreign Keys:** `pg_constraint` (`contype = 'f'`) columns not covered by the leading key prefix of any valid, non-partial index |
| **`CAT002`** | `HIGH` | **Invalid Indexes:** Failed `CONCURRENTLY` index builds (`indisvalid = false`) still incurring write overhead |
| **`CAT003`** | `MEDIUM` | **Redundant Left-Prefix Indexes:** Non-unique B-Tree indexes whose key prefix is strictly duplicated by a wider composite B-Tree index on the same table |
| **`CAT004`** | `LOW` | **Unused Bloated Indexes:** Non-unique indexes with `idx_scan = 0` exceeding `--min-unused-mb` (default `16 MiB`) |
| **`CAT005`** | `HIGH` / `CRITICAL` | **32-Bit Sequence Exhaustion:** `int2`/`int4` (`serial`) sequences exceeding `70%` (`HIGH`) or `85%` (`CRITICAL`) of integer max capacity (`2,147,483,647`) |
| **`CAT006`** | `HIGH` / `MEDIUM` | **Mismatched FK Integer Widths:** a foreign key whose child column is narrower than the referenced column (`int4` -> `int8`, `HIGH`) or wider (`int8` -> `int4`, `MEDIUM`). Needs a snapshot or live DB with type metadata (v0.3.2+) |

---

## Commercial Support & B2B PostgreSQL Engineering

For enterprise-grade PostgreSQL performance tuning, custom migration auditing, and architectural reviews, visit [zaidrain06.github.io](https://zaidrain06.github.io).

## License

MIT © [Ömer Said Yağmur](https://zaidrain06.github.io)
