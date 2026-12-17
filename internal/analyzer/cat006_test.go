package analyzer

import (
	"encoding/json"
	"testing"

	"github.com/zaidrain06/pglockvet/internal/catalog"
)

func fkSnap(child, parent string) *catalog.Snapshot {
	return &catalog.Snapshot{ForeignKeys: []catalog.ForeignKeyInfo{{
		Schema: "public", Table: "orders", Name: "orders_user_fk", Columns: []string{"user_id"},
		RefSchema: "public", RefTable: "users", IsValid: true,
		ColumnTypes: []string{child}, RefColumnTypes: []string{parent},
	}}}
}

func TestCAT006Widths(t *testing.T) {
	if got := AuditCatalog(fkSnap("int4", "int8"), 16); countRule(got, "CAT006") != 1 || got[len(got)-1].Severity != SeverityHigh {
		t.Fatalf("int4->int8 must be HIGH, got %+v", got)
	}
	if got := AuditCatalog(fkSnap("int8", "int4"), 16); countRule(got, "CAT006") != 1 {
		t.Fatalf("int8->int4 must raise CAT006")
	}
	for _, g := range AuditCatalog(fkSnap("int8", "int4"), 16) {
		if g.RuleID == "CAT006" && g.Severity != SeverityMedium {
			t.Fatalf("int8->int4 must be MEDIUM")
		}
	}
	if countRule(AuditCatalog(fkSnap("int8", "int8"), 16), "CAT006") != 0 {
		t.Fatalf("equal widths must not raise CAT006")
	}
	if countRule(AuditCatalog(fkSnap("uuid", "uuid"), 16), "CAT006") != 0 {
		t.Fatalf("non-integer types must be ignored")
	}
}

func TestOldSnapshotJSONStillLoads(t *testing.T) {
	raw := `{"foreign_keys":[{"schema":"public","table":"o","name":"fk","columns":["a"],"ref_schema":"public","ref_table":"u","is_valid":true}]}`
	var s catalog.Snapshot
	if err := json.Unmarshal([]byte(raw), &s); err != nil {
		t.Fatal(err)
	}
	if countRule(AuditCatalog(&s, 16), "CAT006") != 0 {
		t.Fatalf("snapshots without type metadata must not raise CAT006")
	}
}
