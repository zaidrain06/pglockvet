//go:build js && wasm

package main

import (
	"bytes"
	"encoding/json"
	"syscall/js"

	"github.com/zaidrain06/pglockvet/internal/analyzer"
	"github.com/zaidrain06/pglockvet/internal/catalog"
	"github.com/zaidrain06/pglockvet/internal/report"
)

type analyzeOptions struct {
	Mode        string `json:"mode"`          // "check" | "audit"
	Filename    string `json:"filename"`      // e.g. "20261221_orders.sql"
	MinUnusedMB int64  `json:"min_unused_mb"` // default 16 for audit mode
	Format      string `json:"format"`        // optional: "text" | "json" | "sarif" | "github"
}

type wasmResponse struct {
	Findings []analyzer.Finding `json:"findings"`
	Rendered string             `json:"rendered,omitempty"`
	Error    string             `json:"error,omitempty"`
}

func marshalResponse(resp wasmResponse) string {
	b, err := json.Marshal(resp)
	if err != nil {
		return `{"findings":[],"error":"failed to marshal wasm response"}`
	}
	return string(b)
}

func pglockvetAnalyze(_ js.Value, args []js.Value) any {
	if len(args) < 1 {
		return marshalResponse(wasmResponse{Error: "expected at least 1 argument: (sql, catalogJSON?, optionsJSON?)"})
	}

	sqlText := args[0].String()

	var snap *catalog.Snapshot
	if len(args) >= 2 && args[1].Type() == js.TypeString {
		rawCat := args[1].String()
		if rawCat != "" && rawCat != "null" {
			var parsed catalog.Snapshot
			if err := json.Unmarshal([]byte(rawCat), &parsed); err != nil {
				return marshalResponse(wasmResponse{Error: "invalid catalog JSON: " + err.Error()})
			}
			snap = &parsed
		}
	}

	opts := analyzeOptions{
		Mode:        "check",
		Filename:    "migration.sql",
		MinUnusedMB: 16,
	}
	if len(args) >= 3 && args[2].Type() == js.TypeString {
		rawOpts := args[2].String()
		if rawOpts != "" && rawOpts != "null" {
			if err := json.Unmarshal([]byte(rawOpts), &opts); err != nil {
				return marshalResponse(wasmResponse{Error: "invalid options JSON: " + err.Error()})
			}
		}
	}

	if opts.Filename == "" {
		opts.Filename = "migration.sql"
	}
	if opts.MinUnusedMB <= 0 {
		opts.MinUnusedMB = 16
	}

	var findings []analyzer.Finding
	switch opts.Mode {
	case "audit":
		if snap == nil {
			return marshalResponse(wasmResponse{Error: "catalog snapshot is required for audit mode"})
		}
		findings = analyzer.AuditCatalog(snap, opts.MinUnusedMB)
	default:
		analyzer.GlobalIndexes = map[string][][]string{}
		analyzer.RegisterIndexes(sqlText)
		findings = analyzer.CheckMigration(opts.Filename, sqlText, snap)
	}

	if findings == nil {
		findings = []analyzer.Finding{}
	}

	resp := wasmResponse{Findings: findings}

	if opts.Format != "" {
		var buf bytes.Buffer
		if err := report.Render(&buf, opts.Format, findings); err != nil {
			resp.Error = "report render failed: " + err.Error()
		} else {
			resp.Rendered = buf.String()
		}
	}

	return marshalResponse(resp)
}

func main() {
	js.Global().Set("pglockvetAnalyze", js.FuncOf(pglockvetAnalyze))
	select {}
}
