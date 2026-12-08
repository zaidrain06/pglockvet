package report

import (
	"bytes"
	"strings"
	"testing"

	"github.com/zaidrain06/pglockvet/internal/analyzer"
)

func TestRenderFormats(t *testing.T) {
	sample := []analyzer.Finding{{
		RuleID:      "PG001",
		Severity:    analyzer.SeverityCritical,
		LockMode:    "SHARE",
		File:        "migrations/001.sql",
		Line:        4,
		Table:       "public.orders",
		Message:     "CREATE INDEX without CONCURRENTLY",
		Remediation: "Use CREATE INDEX CONCURRENTLY",
	}}

	for _, fmtName := range []string{"text", "json", "sarif"} {
		var buf bytes.Buffer
		if err := Render(&buf, fmtName, sample); err != nil {
			t.Fatalf("Render(%s) failed: %v", fmtName, err)
		}
		if !strings.Contains(buf.String(), "PG001") {
			t.Fatalf("Render(%s) output missing PG001: %s", fmtName, buf.String())
		}
	}
}
