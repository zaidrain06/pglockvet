package analyzer

import (
	"fmt"
	"strings"

	"github.com/zaidrain06/pglockvet/internal/catalog"
	"github.com/zaidrain06/pglockvet/internal/lexer"
)

// Severity defines the operational risk level of a finding.
type Severity string

const (
	SeverityCritical Severity = "CRITICAL"
	SeverityHigh     Severity = "HIGH"
	SeverityMedium   Severity = "MEDIUM"
	SeverityLow      Severity = "LOW"
	SeverityInfo     Severity = "INFO"
)

// Rank returns a numeric weight for threshold comparison.
func (s Severity) Rank() int {
	switch s {
	case SeverityCritical:
		return 5
	case SeverityHigh:
		return 4
	case SeverityMedium:
		return 3
	case SeverityLow:
		return 2
	default:
		return 1
	}
}

// ParseSeverity parses a CLI threshold flag into a Severity value.
func ParseSeverity(raw string) (Severity, error) {
	switch strings.ToUpper(strings.TrimSpace(raw)) {
	case "CRITICAL":
		return SeverityCritical, nil
	case "HIGH":
		return SeverityHigh, nil
	case "MEDIUM":
		return SeverityMedium, nil
	case "LOW":
		return SeverityLow, nil
	case "INFO":
		return SeverityInfo, nil
	default:
		return "", fmt.Errorf("unknown severity %q (expected info|low|medium|high|critical)", raw)
	}
}

// Finding represents a single migration lock hazard or catalog health issue.
type Finding struct {
	RuleID      string   `json:"rule_id"`
	Severity    Severity `json:"severity"`
	LockMode    string   `json:"lock_mode,omitempty"`
	File        string   `json:"file,omitempty"`
	Line        int      `json:"line,omitempty"`
	Table       string   `json:"table,omitempty"`
	Message     string   `json:"message"`
	Remediation string   `json:"remediation"`
	CatalogNote string   `json:"catalog_note,omitempty"`
}

const (
	hotTableRowThreshold   int64 = 1_000_000
	hotTableByteThreshold  int64 = 512 * 1024 * 1024
	tinyTableRowThreshold  int64 = 1_000
	tinyTableByteThreshold int64 = 1 * 1024 * 1024
)

var volatileDefaultFuncs = []string{
	"RANDOM(",
	"CLOCK_TIMESTAMP(",
	"TIMEOFDAY(",
}

// CheckMigration analyzes a single SQL migration script, optionally calibrating lock hazards
// against a live or snapshot PostgreSQL catalog.
func CheckMigration(filename, sqlText string, snap *catalog.Snapshot) []Finding {
	if !IncludeDown {
		if isDownMigration(filename) {
			return nil
		}
		sqlText = stripDownSection(sqlText)
	}
	stmts := lexer.SplitStatements(sqlText)
	var findings []Finding

	inTx := false
	sessionLockTimeout := false
	txLockTimeout := false

	indexedColsByTable := make(map[string][][]string)
	validatedTables := make(map[string]bool)
	newTables := make(map[string]bool)

	for _, st := range stmts {
		up := upperTokens(st.Tokens)
		if tbl, cols, ok := parseCreateIndexTarget(st.Tokens, up); ok {
			indexedColsByTable[tbl] = append(indexedColsByTable[tbl], cols)
		}
		if hasSeq(up, "ALTER", "TABLE") && containsWord(up, "VALIDATE") && containsWord(up, "CONSTRAINT") {
			if tbl := extractAlterTableName(st.Tokens, up); tbl != "" {
				validatedTables[tbl] = true
			}
		}
	}

	emit := func(st lexer.Statement, f Finding) {
		if st.IgnoredRules["*"] || st.IgnoredRules[f.RuleID] {
			return
		}
		f.File = filename
		f.Line = st.StartLine
		f = calibrateWithCatalog(f, snap)
		findings = append(findings, f)
	}

	for _, st := range stmts {
		up := upperTokens(st.Tokens)
		if len(up) == 0 {
			continue
		}

		if up[0] == "BEGIN" || (up[0] == "START" && len(up) > 1 && up[1] == "TRANSACTION") {
			inTx = true
			txLockTimeout = false
			continue
		}
		if up[0] == "COMMIT" || up[0] == "END" || up[0] == "ROLLBACK" {
			inTx = false
			txLockTimeout = false
			continue
		}

		if up[0] == "SET" {
			if containsWord(up, "LOCK_TIMEOUT") {
				isResetZero := len(up) > 0 && (up[len(up)-1] == "'0'" || up[len(up)-1] == "0" || up[len(up)-1] == "DEFAULT")
				if containsWord(up, "LOCAL") {
					txLockTimeout = !isResetZero
				} else {
					sessionLockTimeout = !isResetZero
				}
			}
			continue
		}
		if up[0] == "RESET" && containsWord(up, "LOCK_TIMEOUT") {
			sessionLockTimeout = false
			txLockTimeout = false
			continue
		}

		if tbl, ok := parseCreateTableName(st.Tokens, up); ok {
			newTables[tbl] = true
			continue
		}

		hasLockTimeout := sessionLockTimeout || (inTx && txLockTimeout)

		if isCreateIndex(up) || isDropIndex(up) {
			hasConcurrently := containsWord(up, "CONCURRENTLY")
			tbl, _, _ := parseCreateIndexTarget(st.Tokens, up)
			if !hasConcurrently {
				if isCreateIndex(up) && newTables[tbl] {
					continue
				}
				lockMode := "SHARE"
				action := "CREATE INDEX"
				fix := "Use CREATE INDEX CONCURRENTLY outside a transaction block so writes are not blocked."
				if isDropIndex(up) {
					lockMode = "ACCESS EXCLUSIVE"
					action = "DROP INDEX"
					fix = "Use DROP INDEX CONCURRENTLY outside a transaction block so reads and writes are not blocked."
				}
				emit(st, Finding{
					RuleID:      "PG001",
					Severity:    SeverityCritical,
					LockMode:    lockMode,
					Table:       tbl,
					Message:     fmt.Sprintf("%s without CONCURRENTLY acquires a %s lock blocking concurrent writes.", action, lockMode),
					Remediation: fix,
				})
			} else if inTx {
				emit(st, Finding{
					RuleID:      "PG002",
					Severity:    SeverityCritical,
					LockMode:    "RUNTIME_ERROR",
					Table:       tbl,
					Message:     "INDEX CONCURRENTLY inside an explicit BEGIN...COMMIT transaction block will abort at runtime in PostgreSQL.",
					Remediation: "Run CREATE/DROP INDEX CONCURRENTLY in its own non-transactional migration step.",
				})
			}
			continue
		}

		if up[0] == "VACUUM" && inTx {
			emit(st, Finding{
				RuleID:      "PG002",
				Severity:    SeverityCritical,
				LockMode:    "RUNTIME_ERROR",
				Message:     "VACUUM cannot execute inside a transaction block in PostgreSQL.",
				Remediation: "Move VACUUM outside BEGIN...COMMIT.",
			})
			continue
		}

		if up[0] == "TRUNCATE" || (up[0] == "LOCK" && len(up) > 1 && up[1] == "TABLE") {
			emit(st, Finding{
				RuleID:      "PG009",
				Severity:    SeverityHigh,
				LockMode:    "ACCESS EXCLUSIVE",
				Message:     fmt.Sprintf("%s acquires an ACCESS EXCLUSIVE lock blocking all reads and writes.", up[0]),
				Remediation: "Avoid TRUNCATE or explicit LOCK TABLE in online schema migrations; batch-delete rows instead.",
			})
			continue
		}

		if tbl, ok := parseCreateTriggerTable(st.Tokens, up); ok {
			if !hasLockTimeout && !newTables[tbl] {
				emit(st, Finding{
					RuleID:      "PG011",
					Severity:    SeverityHigh,
					LockMode:    "SHARE ROW EXCLUSIVE",
					Table:       tbl,
					Message:     "CREATE TRIGGER acquires SHARE ROW EXCLUSIVE, blocking concurrent INSERT/UPDATE/DELETE, with no lock_timeout guard; waiting behind a long query queues all incoming writes.",
					Remediation: "Run `SET LOCAL lock_timeout = '3s';` before CREATE TRIGGER inside the migration transaction and retry on failure.",
				})
			}
			continue
		}

		if hasSeq(up, "ALTER", "TABLE") {
			tbl := extractAlterTableName(st.Tokens, up)
			isNew := newTables[tbl]
			isTrigToggle := hasSeq(up, "DISABLE", "TRIGGER") || hasSeq(up, "ENABLE", "TRIGGER")

			if isTrigToggle && !hasLockTimeout && !isNew {
				emit(st, Finding{
					RuleID:      "PG011",
					Severity:    SeverityHigh,
					LockMode:    "SHARE ROW EXCLUSIVE",
					Table:       tbl,
					Message:     "ALTER TABLE ... ENABLE/DISABLE TRIGGER takes a SHARE ROW EXCLUSIVE lock with no lock_timeout guard, blocking concurrent writes.",
					Remediation: "Run `SET LOCAL lock_timeout = '3s';` first, and avoid toggling triggers on hot tables during peak traffic.",
				})
			}

			if idx := attachPartitionChild(st.Tokens, up); idx != "" && !newTables[idx] && !validatedTables[idx] {
				emit(st, Finding{
					RuleID:      "PG010",
					Severity:    SeverityHigh,
					LockMode:    "SHARE UPDATE EXCLUSIVE (partition full scan)",
					Table:       idx,
					Message:     "ATTACH PARTITION scans the whole child table to verify its bounds unless it already has a validated CHECK constraint proving them.",
					Remediation: "Add `CHECK (...) NOT VALID` matching the partition bounds to the child, run `VALIDATE CONSTRAINT`, then ATTACH PARTITION and drop the redundant CHECK.",
				})
			}

			isValidateOnly := containsWord(up, "VALIDATE") && containsWord(up, "CONSTRAINT")
			if !hasLockTimeout && !isValidateOnly && !isNew && !isTrigToggle {
				emit(st, Finding{
					RuleID:      "PG003",
					Severity:    SeverityMedium,
					LockMode:    "ACCESS EXCLUSIVE (queue amplification)",
					Table:       tbl,
					Message:     "ALTER TABLE executed without an active lock_timeout; a blocked DDL lock queues all subsequent SELECTs on the table.",
					Remediation: "Prepend `SET LOCAL lock_timeout = '3s';` (inside a transaction) or `SET lock_timeout = '3s';` with retries.",
				})
			}

			if !isNew && containsAlterColumnType(up) {
				emit(st, Finding{
					RuleID:      "PG004",
					Severity:    SeverityCritical,
					LockMode:    "ACCESS EXCLUSIVE (full table rewrite)",
					Table:       tbl,
					Message:     "Changing a column's data type forces an ACCESS EXCLUSIVE table rewrite on non-binary-coercible types.",
					Remediation: "Use Expand-and-Contract: add a new column, dual-write & backfill in batches, then swap.",
				})
			}

			if !isNew && containsWord(up, "ADD") && containsWord(up, "CONSTRAINT") &&
				(hasSeq(up, "FOREIGN", "KEY") || containsWord(up, "CHECK")) &&
				!hasSeq(up, "NOT", "VALID") {
				emit(st, Finding{
					RuleID:      "PG005",
					Severity:    SeverityHigh,
					LockMode:    "SHARE ROW EXCLUSIVE (full table scan)",
					Table:       tbl,
					Message:     "Adding a FOREIGN KEY or CHECK constraint without NOT VALID scans the entire table while blocking writes.",
					Remediation: "Add the constraint with `NOT VALID`, then run `ALTER TABLE ... VALIDATE CONSTRAINT ...;` in a separate transaction.",
				})
			}

			if !isNew && hasSeq(up, "SET", "NOT", "NULL") && !validatedTables[tbl] {
				emit(st, Finding{
					RuleID:      "PG006",
					Severity:    SeverityHigh,
					LockMode:    "ACCESS EXCLUSIVE (full table scan)",
					Table:       tbl,
					Message:     "ALTER COLUMN ... SET NOT NULL performs a full sequential scan under ACCESS EXCLUSIVE lock unless backed by a validated CHECK (col IS NOT NULL) constraint.",
					Remediation: "Add `CHECK (col IS NOT NULL) NOT VALID`, `VALIDATE CONSTRAINT` (SHARE UPDATE EXCLUSIVE), then `SET NOT NULL` (instant on PG 12+).",
				})
			}

			if containsWord(up, "ADD") && containsWord(up, "DEFAULT") {
				for _, vf := range volatileDefaultFuncs {
					if strings.Contains(strings.ReplaceAll(st.Normalized, " ", ""), vf) {
						emit(st, Finding{
							RuleID:      "PG007",
							Severity:    SeverityCritical,
							LockMode:    "ACCESS EXCLUSIVE (volatile table rewrite)",
							Table:       tbl,
							Message:     fmt.Sprintf("ADD COLUMN with volatile DEFAULT (%s) bypasses PostgreSQL 11+ fast-metadata defaults and rewrites every row.", strings.TrimSuffix(vf, "(")),
							Remediation: "Add the column as nullable without a volatile default, backfill in batches, and set the default only for future inserts.",
						})
						break
					}
				}
			}

			if fkCols := extractAlterForeignKeyCols(st.Tokens, up); len(fkCols) > 0 && tbl != "" {
				if !hasSupportingIndex(tbl, fkCols, append(append([][]string{}, indexedColsByTable[tbl]...), GlobalIndexes[tbl]...), snap) {
					emit(st, Finding{
						RuleID:      "PG008",
						Severity:    SeverityMedium,
						LockMode:    "CASCADING_LOCK_RISK",
						Table:       tbl,
						Message:     fmt.Sprintf("Foreign key on %s(%s) has no supporting leading index; parent DELETE/UPDATE operations will trigger sequential scans.", tbl, strings.Join(fkCols, ", ")),
						Remediation: fmt.Sprintf("Create a supporting index: `CREATE INDEX CONCURRENTLY ON %s (%s);`.", tbl, strings.Join(fkCols, ", ")),
					})
				}
			}
		}
	}

	return findings
}

// AuditCatalog evaluates a PostgreSQL catalog snapshot for production schema hazards (CAT001-CAT005).
func AuditCatalog(snap *catalog.Snapshot, minUnusedMB int64) []Finding {
	if snap == nil {
		return nil
	}
	if minUnusedMB <= 0 {
		minUnusedMB = 16
	}
	minUnusedBytes := minUnusedMB * 1024 * 1024

	var findings []Finding

	idxByTable := make(map[string][]catalog.IndexInfo)
	for _, idx := range snap.Indexes {
		key := strings.ToLower(idx.Schema + "." + idx.Table)
		idxByTable[key] = append(idxByTable[key], idx)
	}

	for _, fk := range snap.ForeignKeys {
		if len(fk.Columns) == 0 {
			continue
		}
		key := strings.ToLower(fk.Schema + "." + fk.Table)
		covered := false
		for _, idx := range idxByTable[key] {
			if !idx.IsValid || idx.IsPartial {
				continue
			}
			if hasLeadingColumns(idx.Columns, fk.Columns) {
				covered = true
				break
			}
		}
		if !covered {
			idxName := fmt.Sprintf("idx_%s_%s", fk.Table, strings.Join(fk.Columns, "_"))
			findings = append(findings, Finding{
				RuleID:      "CAT001",
				Severity:    SeverityHigh,
				Table:       fk.Schema + "." + fk.Table,
				Message:     fmt.Sprintf("Foreign key %q on (%s) -> %s.%s lacks a covering leading index, causing full scans on parent row updates/deletes.", fk.Name, strings.Join(fk.Columns, ", "), fk.RefSchema, fk.RefTable),
				Remediation: fmt.Sprintf("CREATE INDEX CONCURRENTLY %s ON %s.%s (%s);", idxName, fk.Schema, fk.Table, strings.Join(fk.Columns, ", ")),
			})
		}
	}

	for _, fk := range snap.ForeignKeys {
		n := len(fk.ColumnTypes)
		if n == 0 || n != len(fk.RefColumnTypes) || n != len(fk.Columns) {
			continue
		}
		for i := 0; i < n; i++ {
			cw, rw := intWidth(fk.ColumnTypes[i]), intWidth(fk.RefColumnTypes[i])
			if cw == 0 || rw == 0 || cw == rw {
				continue
			}
			sev := SeverityMedium
			msg := fmt.Sprintf("Foreign key %q column %s (%s) references a wider parent column %s.%s (%s); the child cannot store parent values above its range.", fk.Name, fk.Columns[i], fk.ColumnTypes[i], fk.RefSchema, fk.RefTable, fk.RefColumnTypes[i])
			if cw < rw {
				sev = SeverityHigh
			} else {
				msg = fmt.Sprintf("Foreign key %q column %s (%s) is wider than the referenced %s.%s column (%s); mixed integer widths add casts and can degrade join planning.", fk.Name, fk.Columns[i], fk.ColumnTypes[i], fk.RefSchema, fk.RefTable, fk.RefColumnTypes[i])
			}
			findings = append(findings, Finding{
				RuleID:      "CAT006",
				Severity:    sev,
				Table:       fk.Schema + "." + fk.Table,
				Message:     msg,
				Remediation: fmt.Sprintf("Align the integer widths with an online expand-and-contract migration: ALTER the narrower column to match (%s).", fk.Columns[i]),
			})
			break
		}
	}

	for _, idx := range snap.Indexes {
		tblKey := strings.ToLower(idx.Schema + "." + idx.Table)
		fullTbl := idx.Schema + "." + idx.Table

		if !idx.IsValid {
			findings = append(findings, Finding{
				RuleID:      "CAT002",
				Severity:    SeverityHigh,
				Table:       fullTbl,
				Message:     fmt.Sprintf("Index %q is marked INVALID (failed CONCURRENTLY build); it still incurs write overhead while never serving queries.", idx.Name),
				Remediation: fmt.Sprintf("DROP INDEX CONCURRENTLY %s.%s; -- then rebuild with CREATE INDEX CONCURRENTLY", idx.Schema, idx.Name),
			})
			continue
		}

		if !idx.IsPrimary && !idx.IsUnique && !idx.IsPartial && strings.EqualFold(idx.AccessMethod, "btree") && len(idx.Columns) > 0 {
			for _, other := range idxByTable[tblKey] {
				if other.Name == idx.Name || !other.IsValid || other.IsPartial || !strings.EqualFold(other.AccessMethod, "btree") {
					continue
				}
				if len(other.Columns) > len(idx.Columns) && hasLeadingColumns(other.Columns, idx.Columns) {
					findings = append(findings, Finding{
						RuleID:      "CAT003",
						Severity:    SeverityMedium,
						Table:       fullTbl,
						Message:     fmt.Sprintf("Index %q (%s) is a redundant left-prefix of composite index %q (%s).", idx.Name, strings.Join(idx.Columns, ", "), other.Name, strings.Join(other.Columns, ", ")),
						Remediation: fmt.Sprintf("Verify query plans and remove duplicate write amplification: DROP INDEX CONCURRENTLY %s.%s;", idx.Schema, idx.Name),
					})
					break
				}
			}
		}

		if !idx.IsPrimary && !idx.IsUnique && idx.Scans == 0 && idx.SizeBytes >= minUnusedBytes {
			findings = append(findings, Finding{
				RuleID:      "CAT004",
				Severity:    SeverityLow,
				Table:       fullTbl,
				Message:     fmt.Sprintf("Index %q (%s) has 0 index scans and consumes %.1f MiB.", idx.Name, strings.Join(idx.Columns, ", "), float64(idx.SizeBytes)/(1024*1024)),
				Remediation: fmt.Sprintf("Confirm across replicas before dropping: DROP INDEX CONCURRENTLY %s.%s;", idx.Schema, idx.Name),
			})
		}
	}

	for _, sq := range snap.Sequences {
		if sq.UsedRatio < 0.70 {
			continue
		}
		sev := SeverityHigh
		if sq.UsedRatio >= 0.85 {
			sev = SeverityCritical
		}
		findings = append(findings, Finding{
			RuleID:      "CAT005",
			Severity:    sev,
			Table:       sq.Schema + "." + sq.Table,
			Message:     fmt.Sprintf("Sequence %q backing %s.%s (%s) is at %.1f%% capacity (%d / %d).", sq.Sequence, sq.Table, sq.Column, sq.ColumnType, sq.UsedRatio*100, sq.LastValue, sq.MaxCapacity),
			Remediation: "Migrate the column and sequence to BIGINT using an online dual-column expand-and-contract migration before integer overflow halts writes.",
		})
	}

	return findings
}

func calibrateWithCatalog(f Finding, snap *catalog.Snapshot) Finding {
	if snap == nil || f.Table == "" {
		return f
	}
	schema, tbl := lexer.CleanIdentifier(f.Table)
	stats, ok := snap.LookupTable(schema, tbl)
	if !ok {
		return f
	}

	if stats.LiveRows >= hotTableRowThreshold || stats.TotalBytes >= hotTableByteThreshold {
		f.CatalogNote = fmt.Sprintf("Hot table in catalog: %d live rows, %.1f MiB", stats.LiveRows, float64(stats.TotalBytes)/(1024*1024))
		if f.Severity == SeverityHigh || (f.RuleID == "PG003" && f.Severity == SeverityMedium) {
			f.Severity = SeverityCritical
		}
		return f
	}

	if stats.LiveRows < tinyTableRowThreshold && stats.TotalBytes < tinyTableByteThreshold {
		if f.RuleID == "PG003" || f.RuleID == "PG005" || f.RuleID == "PG006" || f.RuleID == "PG010" || f.RuleID == "PG011" {
			f.Severity = SeverityInfo
			f.CatalogNote = fmt.Sprintf("Calibrated down via catalog: small table (%d live rows, %d KiB)", stats.LiveRows, stats.TotalBytes/1024)
		} else {
			f.CatalogNote = fmt.Sprintf("Catalog table size: %d live rows, %d KiB", stats.LiveRows, stats.TotalBytes/1024)
		}
	}
	return f
}

func upperTokens(toks []string) []string {
	out := make([]string, len(toks))
	for i, t := range toks {
		out[i] = strings.ToUpper(t)
	}
	return out
}

func containsWord(up []string, w string) bool {
	for _, t := range up {
		if t == w {
			return true
		}
	}
	return false
}

func hasSeq(up []string, seq ...string) bool {
	if len(seq) == 0 || len(up) < len(seq) {
		return false
	}
	for i := 0; i <= len(up)-len(seq); i++ {
		match := true
		for j := 0; j < len(seq); j++ {
			if up[i+j] != seq[j] {
				match = false
				break
			}
		}
		if match {
			return true
		}
	}
	return false
}

func isCreateIndex(up []string) bool {
	if len(up) < 2 || up[0] != "CREATE" {
		return false
	}
	if up[1] == "INDEX" {
		return true
	}
	return len(up) >= 3 && up[1] == "UNIQUE" && up[2] == "INDEX"
}

func isDropIndex(up []string) bool {
	return len(up) >= 2 && up[0] == "DROP" && up[1] == "INDEX"
}

func parseCreateIndexTarget(rawToks, up []string) (string, []string, bool) {
	if !isCreateIndex(up) {
		return "", nil, false
	}
	onIdx := -1
	for i, t := range up {
		if t == "ON" {
			onIdx = i
			break
		}
	}
	if onIdx < 0 || onIdx+1 >= len(rawToks) {
		return "", nil, false
	}
	tblIdx := onIdx + 1
	if up[tblIdx] == "ONLY" && tblIdx+1 < len(rawToks) {
		tblIdx++
	}
	schema, name := lexer.CleanIdentifier(rawToks[tblIdx])
	fullTbl := schema + "." + name

	var cols []string
	for i := tblIdx + 1; i < len(rawToks); i++ {
		if rawToks[i] == "(" {
			depth := 1
			for j := i + 1; j < len(rawToks) && depth > 0; j++ {
				if rawToks[j] == "(" {
					depth++
					continue
				}
				if rawToks[j] == ")" {
					depth--
					continue
				}
				if depth == 1 && rawToks[j] != "," {
					upTok := up[j]
					if upTok == "ASC" || upTok == "DESC" || upTok == "NULLS" || upTok == "FIRST" || upTok == "LAST" {
						continue
					}
					if j == i+1 || rawToks[j-1] == "," {
						_, col := lexer.CleanIdentifier(rawToks[j])
						cols = append(cols, col)
					}
				}
			}
			break
		}
	}
	return fullTbl, cols, true
}

func extractAlterTableName(rawToks, up []string) string {
	for i := 0; i+2 < len(up); i++ {
		if up[i] == "ALTER" && up[i+1] == "TABLE" {
			idx := i + 2
			if idx+2 < len(up) && up[idx] == "IF" && up[idx+1] == "EXISTS" {
				idx += 2
			}
			if idx < len(up) && up[idx] == "ONLY" {
				idx++
			}
			if idx < len(rawToks) {
				s, n := lexer.CleanIdentifier(rawToks[idx])
				return s + "." + n
			}
		}
	}
	return ""
}

func containsAlterColumnType(up []string) bool {
	for i := 0; i < len(up); i++ {
		if up[i] == "ALTER" && i+1 < len(up) {
			for j := i + 1; j < len(up) && j <= i+6; j++ {
				if up[j] == "," {
					break
				}
				if up[j] == "TYPE" {
					return true
				}
			}
		}
	}
	return false
}

func extractAlterForeignKeyCols(rawToks, up []string) []string {
	for i := 0; i+2 < len(up); i++ {
		if up[i] == "FOREIGN" && up[i+1] == "KEY" && rawToks[i+2] == "(" {
			var cols []string
			for j := i + 3; j < len(rawToks) && rawToks[j] != ")"; j++ {
				if rawToks[j] == "," {
					continue
				}
				_, c := lexer.CleanIdentifier(rawToks[j])
				cols = append(cols, c)
			}
			return cols
		}
	}
	return nil
}

func hasSupportingIndex(fullTbl string, fkCols []string, fileIndexes [][]string, snap *catalog.Snapshot) bool {
	for _, cols := range fileIndexes {
		if hasLeadingColumns(cols, fkCols) {
			return true
		}
	}
	if snap != nil {
		parts := strings.SplitN(fullTbl, ".", 2)
		schema, tbl := "public", fullTbl
		if len(parts) == 2 {
			schema, tbl = parts[0], parts[1]
		}
		for _, idx := range snap.Indexes {
			if strings.EqualFold(idx.Schema, schema) && strings.EqualFold(idx.Table, tbl) && idx.IsValid && !idx.IsPartial {
				if hasLeadingColumns(idx.Columns, fkCols) {
					return true
				}
			}
		}
	}
	return false
}

func hasLeadingColumns(indexCols, prefixCols []string) bool {
	if len(prefixCols) == 0 || len(indexCols) < len(prefixCols) {
		return false
	}
	for i := range prefixCols {
		if !strings.EqualFold(indexCols[i], prefixCols[i]) {
			return false
		}
	}
	return true
}

// IncludeDown makes CheckMigration analyze rollback (".down.sql") files too.
// By default they are skipped: they are not applied by forward deploys.
var IncludeDown = false

func isDownMigration(name string) bool {
	if i := strings.LastIndexAny(name, "/\\"); i >= 0 {
		name = name[i+1:]
	}
	name = strings.ToLower(name)
	if strings.HasSuffix(name, ".down.sql") || name == "down.sql" {
		return true
	}
	// Flyway undo migrations: U<version>__description.sql
	return len(name) > 2 && name[0] == 'u' && name[1] >= '0' && name[1] <= '9' && strings.Contains(name, "__")
}

// parseCreateTableName returns the table created by a CREATE TABLE statement.
// Tables created earlier in the same migration are empty and unused, so lock
// hazards on them are not real.
func parseCreateTableName(rawToks, up []string) (string, bool) {
	if len(up) < 3 || up[0] != "CREATE" {
		return "", false
	}
	i := 1
	for i < len(up) && (up[i] == "TEMP" || up[i] == "TEMPORARY" || up[i] == "UNLOGGED" || up[i] == "GLOBAL" || up[i] == "LOCAL") {
		i++
	}
	if i >= len(up) || up[i] != "TABLE" {
		return "", false
	}
	i++
	if i+2 < len(up) && up[i] == "IF" && up[i+1] == "NOT" && up[i+2] == "EXISTS" {
		i += 3
	}
	if i >= len(rawToks) {
		return "", false
	}
	sch, n := lexer.CleanIdentifier(rawToks[i])
	return sch + "." + n, true
}

// GlobalIndexes holds indexes created by any migration in the scanned set, so a
// foreign key whose index is added by a different migration file is not
// reported by PG008. Populate it with RegisterIndexes before CheckMigration.
var GlobalIndexes = map[string][][]string{}

// RegisterIndexes records every CREATE INDEX target found in sqlText.
func RegisterIndexes(sqlText string) {
	for _, st := range lexer.SplitStatements(sqlText) {
		up := upperTokens(st.Tokens)
		if tbl, cols, ok := parseCreateIndexTarget(st.Tokens, up); ok {
			GlobalIndexes[tbl] = append(GlobalIndexes[tbl], cols)
		}
	}
}

// stripDownSection cuts the rollback half of single-file migrations written for
// goose ("-- +goose Down") or dbmate ("-- migrate:down"). The text before the
// marker is preserved, so reported line numbers stay correct.
func stripDownSection(sqlText string) string {
	lines := strings.Split(sqlText, "\n")
	for i, ln := range lines {
		t := strings.ToLower(strings.Join(strings.Fields(ln), " "))
		if strings.HasPrefix(t, "-- +goose down") || strings.HasPrefix(t, "-- migrate:down") {
			return strings.Join(lines[:i], "\n")
		}
	}
	return sqlText
}

// parseCreateTriggerTable returns the table of a CREATE [OR REPLACE] [CONSTRAINT] TRIGGER statement.
func parseCreateTriggerTable(rawToks, up []string) (string, bool) {
	if len(up) < 5 || up[0] != "CREATE" {
		return "", false
	}
	isTrig := false
	for i := 1; i < len(up) && i <= 4; i++ {
		if up[i] == "TRIGGER" {
			// CREATE EVENT TRIGGER is database-level and locks no table.
			isTrig = up[i-1] != "EVENT"
			break
		}
	}
	if !isTrig {
		return "", false
	}
	for i, t := range up {
		if t == "ON" && i+1 < len(rawToks) {
			sch, n := lexer.CleanIdentifier(rawToks[i+1])
			return sch + "." + n, true
		}
	}
	return "", false
}

// attachPartitionChild returns the child table of ALTER TABLE ... ATTACH PARTITION <child>.
func attachPartitionChild(rawToks, up []string) string {
	for i := 0; i+2 < len(up); i++ {
		if up[i] == "ATTACH" && up[i+1] == "PARTITION" {
			j := i + 2
			if j < len(rawToks) {
				sch, n := lexer.CleanIdentifier(rawToks[j])
				return sch + "." + n
			}
		}
	}
	return ""
}

// intWidth returns the byte width of a PostgreSQL integer type name, or 0 if it is not one.
func intWidth(typ string) int {
	switch strings.ToLower(typ) {
	case "int2":
		return 2
	case "int4":
		return 4
	case "int8":
		return 8
	}
	return 0
}
