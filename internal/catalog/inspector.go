package catalog

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"time"
)

// TableStats captures non-sensitive catalog telemetry for a single PostgreSQL relation.
type TableStats struct {
	Schema     string `json:"schema"`
	Name       string `json:"name"`
	LiveRows   int64  `json:"live_rows"`
	DeadRows   int64  `json:"dead_rows"`
	TotalBytes int64  `json:"total_bytes"`
}

// IndexInfo describes an index stored in pg_catalog.
type IndexInfo struct {
	Schema       string   `json:"schema"`
	Table        string   `json:"table"`
	Name         string   `json:"name"`
	AccessMethod string   `json:"access_method"`
	Columns      []string `json:"columns"`
	IsUnique     bool     `json:"is_unique"`
	IsPrimary    bool     `json:"is_primary"`
	IsValid      bool     `json:"is_valid"`
	IsPartial    bool     `json:"is_partial"`
	Scans        int64    `json:"scans"`
	SizeBytes    int64    `json:"size_bytes"`
}

// ForeignKeyInfo describes a foreign key constraint on a table.
type ForeignKeyInfo struct {
	Schema    string   `json:"schema"`
	Table     string   `json:"table"`
	Name      string   `json:"name"`
	Columns   []string `json:"columns"`
	RefSchema string   `json:"ref_schema"`
	RefTable  string   `json:"ref_table"`
	IsValid   bool     `json:"is_valid"`
	// ColumnTypes and RefColumnTypes hold pg_type names (int2, int4, int8, ...)
	// of the FK columns and the referenced columns. Older snapshots omit them.
	ColumnTypes    []string `json:"column_types,omitempty"`
	RefColumnTypes []string `json:"ref_column_types,omitempty"`
}

// SequenceInfo captures integer capacity utilization for sequences backing columns.
type SequenceInfo struct {
	Schema      string  `json:"schema"`
	Table       string  `json:"table"`
	Column      string  `json:"column"`
	Sequence    string  `json:"sequence"`
	ColumnType  string  `json:"column_type"`
	LastValue   int64   `json:"last_value"`
	MaxCapacity int64   `json:"max_capacity"`
	UsedRatio   float64 `json:"used_ratio"`
}

// Snapshot holds a portable, zero-PII representation of a PostgreSQL database catalog.
type Snapshot struct {
	CapturedAt  time.Time        `json:"captured_at"`
	ServerVer   string           `json:"server_version,omitempty"`
	Tables      []TableStats     `json:"tables"`
	Indexes     []IndexInfo      `json:"indexes"`
	ForeignKeys []ForeignKeyInfo `json:"foreign_keys"`
	Sequences   []SequenceInfo   `json:"sequences"`
}

// LookupTable finds table statistics by schema and relation name.
func (s *Snapshot) LookupTable(schema, table string) (TableStats, bool) {
	if s == nil {
		return TableStats{}, false
	}
	if schema == "" {
		schema = "public"
	}
	for _, t := range s.Tables {
		if strings.EqualFold(t.Schema, schema) && strings.EqualFold(t.Name, table) {
			return t, true
		}
	}
	return TableStats{}, false
}

// LoadSnapshot reads a JSON catalog snapshot from disk.
func LoadSnapshot(path string) (*Snapshot, error) {
	raw, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var snap Snapshot
	if err := json.Unmarshal(raw, &snap); err != nil {
		return nil, fmt.Errorf("decode catalog snapshot: %w", err)
	}
	return &snap, nil
}

// SaveSnapshot writes a catalog snapshot to disk as formatted JSON.
func SaveSnapshot(path string, snap *Snapshot) error {
	raw, err := json.MarshalIndent(snap, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(path, append(raw, '\n'), 0o644)
}

// CaptureLive inspects pg_catalog inside a strictly read-only transaction with a 5s statement_timeout.
func CaptureLive(ctx context.Context, db *sql.DB) (*Snapshot, error) {
	tx, err := db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return nil, fmt.Errorf("begin read-only transaction: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	if _, err := tx.ExecContext(ctx, "SET LOCAL statement_timeout = '5000ms'"); err != nil {
		return nil, fmt.Errorf("set statement_timeout: %w", err)
	}

	snap := &Snapshot{CapturedAt: time.Now().UTC()}
	_ = tx.QueryRowContext(ctx, "SHOW server_version").Scan(&snap.ServerVer)

	tblRows, err := tx.QueryContext(ctx, `
		SELECT
			n.nspname AS schema_name,
			c.relname AS table_name,
			COALESCE(s.n_live_tup, c.reltuples::bigint, 0) AS live_rows,
			COALESCE(s.n_dead_tup, 0) AS dead_rows,
			pg_total_relation_size(c.oid) AS total_bytes
		FROM pg_class c
		JOIN pg_namespace n ON n.oid = c.relnamespace
		LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
		WHERE c.relkind IN ('r', 'p')
		  AND n.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
		  AND n.nspname NOT LIKE 'pg_temp%'
		ORDER BY total_bytes DESC
	`)
	if err != nil {
		return nil, fmt.Errorf("query table stats: %w", err)
	}
	for tblRows.Next() {
		var t TableStats
		if err := tblRows.Scan(&t.Schema, &t.Name, &t.LiveRows, &t.DeadRows, &t.TotalBytes); err != nil {
			tblRows.Close()
			return nil, err
		}
		snap.Tables = append(snap.Tables, t)
	}
	tblRows.Close()

	idxRows, err := tx.QueryContext(ctx, `
		SELECT
			ns.nspname AS schema_name,
			tbl.relname AS table_name,
			idx_cls.relname AS index_name,
			am.amname AS access_method,
			COALESCE(
				ARRAY_TO_STRING(
					ARRAY(
						SELECT COALESCE(att.attname, '<expr>')
						FROM generate_subscripts(i.indkey, 1) AS k(pos)
						LEFT JOIN pg_attribute att
						  ON att.attrelid = i.indrelid AND att.attnum = i.indkey[k.pos]
						WHERE k.pos < i.indnkeyatts
						ORDER BY k.pos
					),
					','
				),
				''
			) AS key_columns,
			i.indisunique,
			i.indisprimary,
			i.indisvalid,
			(i.indpred IS NOT NULL) AS is_partial,
			COALESCE(st.idx_scan, 0) AS idx_scans,
			pg_relation_size(idx_cls.oid) AS size_bytes
		FROM pg_index i
		JOIN pg_class idx_cls ON idx_cls.oid = i.indexrelid
		JOIN pg_class tbl ON tbl.oid = i.indrelid
		JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
		JOIN pg_am am ON am.oid = idx_cls.relam
		LEFT JOIN pg_stat_user_indexes st ON st.indexrelid = idx_cls.oid
		WHERE ns.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
		  AND ns.nspname NOT LIKE 'pg_temp%'
		ORDER BY ns.nspname, tbl.relname, idx_cls.relname
	`)
	if err != nil {
		return nil, fmt.Errorf("query index catalog: %w", err)
	}
	for idxRows.Next() {
		var inf IndexInfo
		var colCSV string
		if err := idxRows.Scan(
			&inf.Schema, &inf.Table, &inf.Name, &inf.AccessMethod, &colCSV,
			&inf.IsUnique, &inf.IsPrimary, &inf.IsValid, &inf.IsPartial, &inf.Scans, &inf.SizeBytes,
		); err != nil {
			idxRows.Close()
			return nil, err
		}
		if colCSV != "" {
			inf.Columns = strings.Split(colCSV, ",")
		}
		snap.Indexes = append(snap.Indexes, inf)
	}
	idxRows.Close()

	fkRows, err := tx.QueryContext(ctx, `
		SELECT
			ns.nspname AS schema_name,
			tbl.relname AS table_name,
			con.conname AS constraint_name,
			ARRAY_TO_STRING(
				ARRAY(
					SELECT att.attname
					FROM generate_subscripts(con.conkey, 1) AS k(pos)
					JOIN pg_attribute att
					  ON att.attrelid = con.conrelid AND att.attnum = con.conkey[k.pos]
					ORDER BY k.pos
				),
				','
			) AS fk_columns,
			ref_ns.nspname AS ref_schema,
			ref_tbl.relname AS ref_table,
			con.convalidated,
			ARRAY_TO_STRING(
				ARRAY(
					SELECT t.typname
					FROM generate_subscripts(con.conkey, 1) AS k(pos)
					JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = con.conkey[k.pos]
					JOIN pg_type t ON t.oid = a.atttypid
					ORDER BY k.pos
				),
				','
			) AS fk_types,
			ARRAY_TO_STRING(
				ARRAY(
					SELECT t.typname
					FROM generate_subscripts(con.confkey, 1) AS k(pos)
					JOIN pg_attribute a ON a.attrelid = con.confrelid AND a.attnum = con.confkey[k.pos]
					JOIN pg_type t ON t.oid = a.atttypid
					ORDER BY k.pos
				),
				','
			) AS ref_types
		FROM pg_constraint con
		JOIN pg_class tbl ON tbl.oid = con.conrelid
		JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
		JOIN pg_class ref_tbl ON ref_tbl.oid = con.confrelid
		JOIN pg_namespace ref_ns ON ref_ns.oid = ref_tbl.relnamespace
		WHERE con.contype = 'f'
		  AND ns.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
		ORDER BY ns.nspname, tbl.relname, con.conname
	`)
	if err != nil {
		return nil, fmt.Errorf("query foreign keys: %w", err)
	}
	for fkRows.Next() {
		var fk ForeignKeyInfo
		var colCSV, typeCSV, refTypeCSV string
		if err := fkRows.Scan(&fk.Schema, &fk.Table, &fk.Name, &colCSV, &fk.RefSchema, &fk.RefTable, &fk.IsValid, &typeCSV, &refTypeCSV); err != nil {
			fkRows.Close()
			return nil, err
		}
		if typeCSV != "" {
			fk.ColumnTypes = strings.Split(typeCSV, ",")
		}
		if refTypeCSV != "" {
			fk.RefColumnTypes = strings.Split(refTypeCSV, ",")
		}
		if colCSV != "" {
			fk.Columns = strings.Split(colCSV, ",")
		}
		snap.ForeignKeys = append(snap.ForeignKeys, fk)
	}
	fkRows.Close()

	seqRows, err := tx.QueryContext(ctx, `
		SELECT
			tbl_ns.nspname AS schema_name,
			tbl.relname AS table_name,
			att.attname AS column_name,
			seq_cls.relname AS sequence_name,
			typ.typname AS column_type,
			COALESCE(ps.last_value, 0) AS last_val,
			CASE typ.typname
				WHEN 'int2' THEN 32767::bigint
				WHEN 'int4' THEN 2147483647::bigint
				ELSE COALESCE(ps.max_value, 9223372036854775807::bigint)
			END AS max_cap
		FROM pg_depend dep
		JOIN pg_class seq_cls ON seq_cls.oid = dep.objid AND seq_cls.relkind = 'S'
		JOIN pg_namespace seq_ns ON seq_ns.oid = seq_cls.relnamespace
		JOIN pg_class tbl ON tbl.oid = dep.refobjid AND tbl.relkind IN ('r', 'p')
		JOIN pg_namespace tbl_ns ON tbl_ns.oid = tbl.relnamespace
		JOIN pg_attribute att ON att.attrelid = tbl.oid AND att.attnum = dep.refobjsubid
		JOIN pg_type typ ON typ.oid = att.atttypid
		JOIN pg_sequences ps ON ps.schemaname = seq_ns.nspname AND ps.sequencename = seq_cls.relname
		WHERE typ.typname IN ('int2', 'int4')
		  AND tbl_ns.nspname NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
	`)
	if err == nil {
		for seqRows.Next() {
			var sq SequenceInfo
			if err := seqRows.Scan(&sq.Schema, &sq.Table, &sq.Column, &sq.Sequence, &sq.ColumnType, &sq.LastValue, &sq.MaxCapacity); err != nil {
				seqRows.Close()
				return nil, err
			}
			if sq.MaxCapacity > 0 {
				sq.UsedRatio = float64(sq.LastValue) / float64(sq.MaxCapacity)
			}
			snap.Sequences = append(snap.Sequences, sq)
		}
		seqRows.Close()
	}

	return snap, nil
}
