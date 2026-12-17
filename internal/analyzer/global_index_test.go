package analyzer

import "testing"

func TestGlobalIndexSuppressesPG008(t *testing.T) {
	fk := "ALTER TABLE orders ADD CONSTRAINT fk FOREIGN KEY (user_id) REFERENCES users(id) NOT VALID;"
	GlobalIndexes = map[string][][]string{}
	if countRule(CheckMigration("a.sql", fk, nil), "PG008") != 1 {
		t.Fatalf("PG008 expected without any index")
	}
	RegisterIndexes("CREATE INDEX CONCURRENTLY idx ON orders (user_id);")
	if countRule(CheckMigration("a.sql", fk, nil), "PG008") != 0 {
		t.Fatalf("PG008 must be suppressed by index from another migration")
	}
	GlobalIndexes = map[string][][]string{}
}
