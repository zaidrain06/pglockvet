# pglockvet

[![CI](https://github.com/zaidrain06/pglockvet/actions/workflows/ci.yml/badge.svg)](https://github.com/zaidrain06/pglockvet/actions/workflows/ci.yml)
[![Go Report Card](https://goreportcard.com/badge/github.com/zaidrain06/pglockvet)](https://goreportcard.com/report/github.com/zaidrain06/pglockvet)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

**`pglockvet`** is a catalog-aware PostgreSQL migration lock analyzer and production schema health auditor written in Go.

Purely static SQL linters evaluate `.sql` files in a vacuum: they either spam false-positive warnings on 100-row lookup tables or fail to highlight catastrophic `ACCESS EXCLUSIVE` lock-queue amplification on 50M-row hot tables—and they cannot see schema decay already sitting in `pg_catalog`.

`pglockvet` bridges static DDL analysis and live production telemetry:
1. **Static + Catalog-Calibrated Migration Checks (`pglockvet check`):** Parses PostgreSQL DDL (including nested `/* /* ... */ */` comments, `$tag$...$tag$` PL/pgSQL bodies, and explicit transaction boundaries) to detect blocking locks, table rewrites, runtime transaction errors, and missing `lock_timeout` guards—calibrating severity against real table row counts and byte sizes via `--db` or a zero-PII `--catalog` JSON snapshot.
2. **Read-Only Production Catalog Audits (`pglockvet audit`):** Inspects `pg_catalog` inside a strictly read-only (`SET default_transaction_read_only = on`), 5-second bounded transaction to detect unindexed foreign keys, invalid `CONCURRENTLY` indexes, redundant left-prefix B-Tree indexes, unused bloated indexes, and 32-bit `serial`/`int4` sequence exhaustion before writes halt.
3. **Zero-PII CI Snapshots (`pglockvet snapshot`):** Exports non-sensitive catalog metadata (`table sizes`, `index keys`, `FKs`, `sequence ratios`—zero table row data) to a portable `catalog.json` artifact so CI pipelines can run catalog-calibrated migration checks without direct network access to production PostgreSQL.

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

### 1. Vet SQL Migration Files (Offline or Catalog-Calibrated)

```bash
# Pure static DDL lock analysis
pglockvet check ./migrations

# Calibrate severity against a zero-PII production catalog snapshot
pglockvet check --catalog catalog.json --format text --fail-on high ./migrations

# Emit GitHub Code Scanning SARIF 2.1.0 output
pglockvet check --catalog catalog.json --format sarif ./migrations > results.sarif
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

## Rule Matrix

### Migration DDL Rules (`pglockvet check`)

| Rule | Default Severity | Lock / Hazard | What It Catches |
| :--- | :--- | :--- | :--- |
| **`PG001`** | `CRITICAL` | `SHARE` / `ACCESS EXCLUSIVE` | `CREATE INDEX` or `DROP INDEX` without `CONCURRENTLY` |
| **`PG002`** | `CRITICAL` | `RUNTIME_ERROR` | `CREATE/DROP INDEX CONCURRENTLY` or `VACUUM` inside an explicit `BEGIN...COMMIT` block |
| **`PG003`** | `HIGH` | Lock-Queue Amplification | `ALTER TABLE` executed without an active `SET [LOCAL] lock_timeout` |
| **`PG004`** | `CRITICAL` | `ACCESS EXCLUSIVE` (Rewrite) | `ALTER COLUMN ... TYPE` full-table rewrite hazard |
| **`PG005`** | `HIGH` | `SHARE ROW EXCLUSIVE` | `ADD CONSTRAINT ... FOREIGN KEY` or `CHECK` without `NOT VALID` |
| **`PG006`** | `HIGH` | `ACCESS EXCLUSIVE` (Scan) | `SET NOT NULL` without a pre-validated `CHECK (col IS NOT NULL)` constraint |
| **`PG007`** | `CRITICAL` | `ACCESS EXCLUSIVE` (Rewrite) | `ADD COLUMN ... DEFAULT <volatile>` bypassing PG 11+ fast metadata defaults |
| **`PG008`** | `MEDIUM` | Cascading Lock Risk | Foreign key added without a supporting leading index in the migration or catalog |
| **`PG009`** | `HIGH` | `ACCESS EXCLUSIVE` | `TRUNCATE` or explicit `LOCK TABLE` in application migrations |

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

---

## License

MIT © [Ömer Said Yağmur](https://zaidrain06.github.io)
