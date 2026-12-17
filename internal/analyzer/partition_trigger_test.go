package analyzer

import "testing"

func TestPG010AttachPartition(t *testing.T) {
	bad := "ALTER TABLE events ATTACH PARTITION events_2024 FOR VALUES FROM ('2024-01-01') TO ('2025-01-01');"
	if countRule(CheckMigration("a.sql", bad, nil), "PG010") != 1 {
		t.Fatalf("PG010 expected")
	}
	good := "ALTER TABLE events_2024 ADD CONSTRAINT c CHECK (ts >= '2024-01-01') NOT VALID;\nALTER TABLE events_2024 VALIDATE CONSTRAINT c;\n" + bad
	if countRule(CheckMigration("b.sql", good, nil), "PG010") != 0 {
		t.Fatalf("PG010 must not fire with a validated check")
	}
	fresh := "CREATE TABLE events_2024 (ts timestamptz);\n" + bad
	if countRule(CheckMigration("c.sql", fresh, nil), "PG010") != 0 {
		t.Fatalf("PG010 must not fire on a table created in the same migration")
	}
	ign := "-- pglockvet-ignore: PG010\n" + bad
	if countRule(CheckMigration("d.sql", ign, nil), "PG010") != 0 {
		t.Fatalf("ignore comment must suppress PG010")
	}
}

func TestPG011IgnoresEventTrigger(t *testing.T) {
	sql := "CREATE EVENT TRIGGER t ON ddl_command_end EXECUTE FUNCTION f();"
	if countRule(CheckMigration("e.sql", sql, nil), "PG011") != 0 {
		t.Fatalf("event triggers must not raise PG011")
	}
}

func TestPG011Triggers(t *testing.T) {
	create := "CREATE TRIGGER trg AFTER INSERT ON orders FOR EACH ROW EXECUTE FUNCTION f();"
	if countRule(CheckMigration("a.sql", create, nil), "PG011") != 1 {
		t.Fatalf("PG011 expected on CREATE TRIGGER")
	}
	guarded := "SET lock_timeout = '3s';\n" + create
	if countRule(CheckMigration("b.sql", guarded, nil), "PG011") != 0 {
		t.Fatalf("PG011 must not fire with lock_timeout")
	}
	dis := "ALTER TABLE orders DISABLE TRIGGER trg;"
	got := CheckMigration("c.sql", dis, nil)
	if countRule(got, "PG011") != 1 || countRule(got, "PG003") != 0 {
		t.Fatalf("expected PG011 only on DISABLE TRIGGER, got %+v", got)
	}
}
