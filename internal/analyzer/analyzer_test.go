package analyzer

import (
	"context"
	"database/sql"
	"os"
	"strings"
	"testing"

	_ "github.com/lib/pq"

	"github.com/zaidrain06/pglockvet/internal/catalog"
)

func TestCheckMigrationDetectsCoreHazards(t *testing.T) {
	sqlSrc := `
BEGIN;
CREATE INDEX CONCURRENTLY idx_orders_user ON orders (user_id);
COMMIT;

CREATE INDEX idx_events_ts ON events (created_at);

ALTER TABLE events ALTER COLUMN payload TYPE jsonb;

BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE orders ADD CONSTRAINT fk_orders_account FOREIGN KEY (account_id) REFERENCES accounts (id);
ALTER TABLE orders ADD COLUMN rand_token text DEFAULT random();
ALTER TABLE orders ALTER COLUMN account_id SET NOT NULL;
COMMIT;
`
	snap := &catalog.Snapshot{
		Tables: []catalog.TableStats{
			{Schema: "public", Name: "events", LiveRows: 12_500_000, TotalBytes: 2 * 1024 * 1024 * 1024},
			{Schema: "public", Name: "country_codes", LiveRows: 240, TotalBytes: 32 * 1024},
		},
	}

	findings := CheckMigration("001_hazards.sql", sqlSrc, snap)
	gotRules := make(map[string]Finding)
	for _, f := range findings {
		gotRules[f.RuleID] = f
	}

	expected := []string{"PG001", "PG002", "PG003", "PG004", "PG005", "PG006", "PG007", "PG008"}
	for _, rule := range expected {
		if _, ok := gotRules[rule]; !ok {
			t.Errorf("expected finding for rule %s, got findings: %#v", rule, findings)
		}
	}

	if f := gotRules["PG003"]; f.Severity != SeverityCritical || !strings.Contains(f.CatalogNote, "Hot table") {
		t.Errorf("expected PG003 on 12.5M-row events table to escalate to CRITICAL with hot-table note, got %#v", f)
	}
}

func TestCatalogCalibrationDowngradesSmallLookupTable(t *testing.T) {
	sqlSrc := `ALTER TABLE country_codes ALTER COLUMN iso_code SET NOT NULL;`
	snap := &catalog.Snapshot{
		Tables: []catalog.TableStats{
			{Schema: "public", Name: "country_codes", LiveRows: 195, TotalBytes: 24 * 1024},
		},
	}

	findings := CheckMigration("002_lookup.sql", sqlSrc, snap)
	if len(findings) == 0 {
		t.Fatal("expected calibrated findings, got none")
	}
	for _, f := range findings {
		if f.Severity != SeverityInfo {
			t.Errorf("expected small lookup table finding %s to calibrate down to INFO, got %s", f.RuleID, f.Severity)
		}
	}
}

func TestSafeValidatedNotNullAndIndexedFKPassCleanly(t *testing.T) {
	sqlSrc := `
CREATE INDEX CONCURRENTLY idx_invoices_customer_id ON invoices (customer_id);

BEGIN;
SET LOCAL lock_timeout = '2s';
ALTER TABLE invoices ADD CONSTRAINT fk_invoices_customer FOREIGN KEY (customer_id) REFERENCES customers (id) NOT VALID;
ALTER TABLE invoices ADD CONSTRAINT chk_invoices_total_nn CHECK (total_cents IS NOT NULL) NOT VALID;
COMMIT;

ALTER TABLE invoices VALIDATE CONSTRAINT fk_invoices_customer;
ALTER TABLE invoices VALIDATE CONSTRAINT chk_invoices_total_nn;

BEGIN;
SET LOCAL lock_timeout = '2s';
ALTER TABLE invoices ALTER COLUMN total_cents SET NOT NULL;
COMMIT;
`
	findings := CheckMigration("003_safe_expand_contract.sql", sqlSrc, nil)
	if len(findings) != 0 {
		t.Fatalf("expected 0 findings on zero-downtime expand-contract migration, got: %#v", findings)
	}
}

func TestAuditCatalogFindsAllFiveProductionHazards(t *testing.T) {
	snap := &catalog.Snapshot{
		Indexes: []catalog.IndexInfo{
			{Schema: "public", Table: "orders", Name: "orders_pkey", AccessMethod: "btree", Columns: []string{"id"}, IsPrimary: true, IsUnique: true, IsValid: true, Scans: 9500},
			{Schema: "public", Table: "orders", Name: "idx_orders_tenant", AccessMethod: "btree", Columns: []string{"tenant_id"}, IsValid: true, Scans: 120},
			{Schema: "public", Table: "orders", Name: "idx_orders_tenant_created", AccessMethod: "btree", Columns: []string{"tenant_id", "created_at"}, IsValid: true, Scans: 8400},
			{Schema: "public", Table: "orders", Name: "idx_orders_broken", AccessMethod: "btree", Columns: []string{"status"}, IsValid: false, Scans: 0},
			{Schema: "public", Table: "orders", Name: "idx_orders_unused_blob", AccessMethod: "btree", Columns: []string{"legacy_ref"}, IsValid: true, Scans: 0, SizeBytes: 48 * 1024 * 1024},
		},
		ForeignKeys: []catalog.ForeignKeyInfo{
			{Schema: "public", Table: "orders", Name: "fk_orders_customer", Columns: []string{"customer_id"}, RefSchema: "public", RefTable: "customers", IsValid: true},
			{Schema: "public", Table: "orders", Name: "fk_orders_tenant", Columns: []string{"tenant_id"}, RefSchema: "public", RefTable: "tenants", IsValid: true},
		},
		Sequences: []catalog.SequenceInfo{
			{Schema: "public", Table: "orders", Column: "id", Sequence: "orders_id_seq", ColumnType: "int4", LastValue: 1_900_000_000, MaxCapacity: 2_147_483_647, UsedRatio: 0.8847},
		},
	}

	findings := AuditCatalog(snap, 16)
	got := make(map[string]bool)
	for _, f := range findings {
		got[f.RuleID] = true
	}

	for _, id := range []string{"CAT001", "CAT002", "CAT003", "CAT004", "CAT005"} {
		if !got[id] {
			t.Errorf("expected catalog rule %s to fire, got findings: %#v", id, findings)
		}
	}
}

func TestLivePostgresIntegrationIfConfigured(t *testing.T) {
	dsn := os.Getenv("PGLOCKVET_TEST_DSN")
	if dsn == "" {
		t.Skip("PGLOCKVET_TEST_DSN not set; skipping live PostgreSQL catalog integration test")
	}

	db, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	defer db.Close()

	ctx := context.Background()
	setupSQL := `
		DROP TABLE IF EXISTS lv_orders CASCADE;
		DROP TABLE IF EXISTS lv_customers CASCADE;
		CREATE TABLE lv_customers (id SERIAL PRIMARY KEY, email TEXT NOT NULL);
		CREATE TABLE lv_orders (
			id SERIAL PRIMARY KEY,
			customer_id INT NOT NULL REFERENCES lv_customers(id),
			tenant_id INT NOT NULL,
			created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
		);
		CREATE INDEX idx_lv_orders_tenant ON lv_orders (tenant_id);
		CREATE INDEX idx_lv_orders_tenant_created ON lv_orders (tenant_id, created_at);
		SELECT setval('lv_orders_id_seq', 1950000000, true);
	`
	if _, err := db.ExecContext(ctx, setupSQL); err != nil {
		t.Fatalf("setup live schema: %v", err)
	}

	snap, err := catalog.CaptureLive(ctx, db)
	if err != nil {
		t.Fatalf("CaptureLive failed: %v", err)
	}

	findings := AuditCatalog(snap, 16)
	got := make(map[string]bool)
	for _, f := range findings {
		if strings.Contains(f.Table, "lv_orders") {
			got[f.RuleID] = true
		}
	}
	for _, id := range []string{"CAT001", "CAT003", "CAT005"} {
		if !got[id] {
			t.Errorf("live postgres integration expected %s on lv_orders, got: %#v", id, findings)
		}
	}
}
