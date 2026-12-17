package analyzer

import "testing"

func TestGooseDownSectionIgnored(t *testing.T) {
	sql := "-- +goose Up\nCREATE TABLE a (id int);\n-- +goose Down\nDROP INDEX idx_a;\nALTER TABLE a DROP COLUMN id;\n"
	if got := CheckMigration("20240101_a.sql", sql, nil); len(got) != 0 {
		t.Fatalf("goose Down section must be ignored, got %d findings", len(got))
	}
	up := "-- +goose Up\nCREATE INDEX idx_a ON a (id);\n-- +goose Down\nDROP INDEX idx_a;\n"
	got := CheckMigration("20240101_b.sql", up, nil)
	if countRule(got, "PG001") != 1 || got[0].Line != 2 {
		t.Fatalf("expected one PG001 on line 2, got %+v", got)
	}
}

func TestDbmateAndFlywayUndo(t *testing.T) {
	if got := CheckMigration("1_x.sql", "-- migrate:up\n-- migrate:down\nDROP INDEX i;\n", nil); len(got) != 0 {
		t.Fatalf("dbmate down ignored")
	}
	if got := CheckMigration("U2__undo.sql", "DROP INDEX i;", nil); len(got) != 0 {
		t.Fatalf("flyway undo ignored")
	}
	if got := CheckMigration("V2__add.sql", "DROP INDEX i;", nil); len(got) == 0 {
		t.Fatalf("flyway versioned must be analyzed")
	}
}
