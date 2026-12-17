package analyzer

import "testing"

func countRule(fs []Finding, id string) int {
	n := 0
	for _, f := range fs {
		if f.RuleID == id {
			n++
		}
	}
	return n
}

func TestDownMigrationSkipped(t *testing.T) {
	sql := "DROP INDEX idx_a;\nALTER TABLE users DROP COLUMN x;"
	if got := CheckMigration("000001_x.down.sql", sql, nil); len(got) != 0 {
		t.Fatalf("expected no findings for down migration, got %d", len(got))
	}
	if got := CheckMigration("000001_x.up.sql", sql, nil); len(got) == 0 {
		t.Fatalf("expected findings for up migration")
	}
}

func TestNewTableExempt(t *testing.T) {
	sql := "CREATE TABLE teams (id int);\nCREATE INDEX idx_t ON teams (id);\nALTER TABLE teams ADD COLUMN y int;\nALTER TABLE teams ALTER COLUMN y TYPE bigint;"
	got := CheckMigration("001.sql", sql, nil)
	for _, id := range []string{"PG001", "PG003", "PG004"} {
		if countRule(got, id) != 0 {
			t.Fatalf("%s must not fire on table created in same migration", id)
		}
	}
	sql2 := "CREATE INDEX idx_t ON teams (id);"
	if countRule(CheckMigration("002.sql", sql2, nil), "PG001") != 1 {
		t.Fatalf("PG001 must still fire on pre-existing table")
	}
}
