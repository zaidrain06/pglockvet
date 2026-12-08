package lexer

import "testing"

func TestSplitStatementsHandlesDollarQuotesAndNestedComments(t *testing.T) {
	sql := `
-- pglockvet-ignore: PG001
CREATE INDEX idx_users_email ON users (email);

/* Outer comment /* nested ; inside comment */ still comment */
CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS trigger AS $fn$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$fn$ LANGUAGE plpgsql;

ALTER TABLE "public"."orders" ADD COLUMN note text DEFAULT 'a;b''c';
`
	stmts := SplitStatements(sql)
	if len(stmts) != 3 {
		t.Fatalf("expected 3 statements, got %d: %#v", len(stmts), stmts)
	}
	if !stmts[0].IgnoredRules["PG001"] {
		t.Fatalf("expected PG001 ignore directive on first statement, got %#v", stmts[0].IgnoredRules)
	}
	if stmts[0].StartLine != 3 {
		t.Fatalf("expected statement 1 start line 3, got %d", stmts[0].StartLine)
	}
}
