package main

import (
	"context"
	"database/sql"
	"flag"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	_ "github.com/lib/pq"

	"github.com/zaidrain06/pglockvet/internal/analyzer"
	"github.com/zaidrain06/pglockvet/internal/catalog"
	"github.com/zaidrain06/pglockvet/internal/report"
)

var version = "0.2.0"

func main() {
	if len(os.Args) < 2 {
		printUsage()
		os.Exit(2)
	}

	switch os.Args[1] {
	case "check":
		os.Exit(runCheck(os.Args[2:]))
	case "audit":
		os.Exit(runAudit(os.Args[2:]))
	case "snapshot":
		os.Exit(runSnapshot(os.Args[2:]))
	case "version", "--version", "-v":
		fmt.Printf("pglockvet v%s\n", version)
		os.Exit(0)
	case "help", "--help", "-h":
		printUsage()
		os.Exit(0)
	default:
		fmt.Fprintf(os.Stderr, "unknown subcommand %q\n\n", os.Args[1])
		printUsage()
		os.Exit(2)
	}
}

func printUsage() {
	fmt.Fprintf(os.Stderr, `pglockvet v%s — Catalog-Aware PostgreSQL Migration Lock Analyzer & Schema Health Auditor

Usage:
  pglockvet check    [--db URL | --catalog FILE] [--format text|json|sarif|github] [--sarif-out FILE] [--fail-on high] <files-or-dirs...>
  pglockvet audit    (--db URL | --catalog FILE) [--format text|json|sarif|github] [--sarif-out FILE] [--min-unused-mb 16] [--fail-on high]
  pglockvet snapshot --db URL --out catalog.json
  pglockvet version
`, version)
}

func resolveCatalog(dbURL, catalogPath string) (*catalog.Snapshot, error) {
	if catalogPath != "" {
		return catalog.LoadSnapshot(catalogPath)
	}
	if dbURL != "" {
		db, err := sql.Open("postgres", dbURL)
		if err != nil {
			return nil, err
		}
		defer db.Close()
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		return catalog.CaptureLive(ctx, db)
	}
	return nil, nil
}

func runCheck(args []string) int {
	fsFlags := flag.NewFlagSet("check", flag.ContinueOnError)
	dbURL := fsFlags.String("db", "", "Optional read-only PostgreSQL connection URL for live table-size calibration")
	catFile := fsFlags.String("catalog", "", "Optional JSON catalog snapshot created by 'pglockvet snapshot'")
	format := fsFlags.String("format", "text", "Output format: text | json | sarif | github")
	sarifOut := fsFlags.String("sarif-out", "", "Optional file path to also write SARIF 2.1.0 output")
	failOn := fsFlags.String("fail-on", "high", "Exit with code 1 when a finding meets or exceeds severity (info|low|medium|high|critical)")

	if err := fsFlags.Parse(args); err != nil {
		return 2
	}
	targets := fsFlags.Args()
	if len(targets) == 0 {
		fmt.Fprintln(os.Stderr, "error: at least one .sql file or directory is required")
		return 2
	}

	threshold, err := analyzer.ParseSeverity(*failOn)
	if err != nil {
		fmt.Fprintf(os.Stderr, "error: %v\n", err)
		return 2
	}

	snap, err := resolveCatalog(*dbURL, *catFile)
	if err != nil {
		fmt.Fprintf(os.Stderr, "error loading catalog: %v\n", err)
		return 2
	}

	sqlFiles, err := collectSQLFiles(targets)
	if err != nil {
		fmt.Fprintf(os.Stderr, "error scanning paths: %v\n", err)
		return 2
	}

	for _, f := range sqlFiles {
		if raw, err := os.ReadFile(f); err == nil {
			analyzer.RegisterIndexes(string(raw))
		}
	}

	var allFindings []analyzer.Finding
	for _, f := range sqlFiles {
		raw, err := os.ReadFile(f)
		if err != nil {
			fmt.Fprintf(os.Stderr, "error reading %s: %v\n", f, err)
			return 2
		}
		allFindings = append(allFindings, analyzer.CheckMigration(filepath.ToSlash(f), string(raw), snap)...)
	}

	if err := report.Render(os.Stdout, *format, allFindings); err != nil {
		fmt.Fprintf(os.Stderr, "error rendering report: %v\n", err)
		return 2
	}

	if *sarifOut != "" {
		sf, err := os.Create(*sarifOut)
		if err != nil {
			fmt.Fprintf(os.Stderr, "error creating SARIF file: %v\n", err)
			return 2
		}
		defer sf.Close()
		if err := report.Render(sf, "sarif", allFindings); err != nil {
			fmt.Fprintf(os.Stderr, "error rendering SARIF report: %v\n", err)
			return 2
		}
	}

	for _, f := range allFindings {
		if f.Severity.Rank() >= threshold.Rank() {
			return 1
		}
	}
	return 0
}

func runAudit(args []string) int {
	fsFlags := flag.NewFlagSet("audit", flag.ContinueOnError)
	dbURL := fsFlags.String("db", os.Getenv("DATABASE_URL"), "Read-only PostgreSQL connection URL (or $DATABASE_URL)")
	catFile := fsFlags.String("catalog", "", "Path to JSON catalog snapshot")
	format := fsFlags.String("format", "text", "Output format: text | json | sarif | github")
	sarifOut := fsFlags.String("sarif-out", "", "Optional file path to also write SARIF 2.1.0 output")
	minUnusedMB := fsFlags.Int64("min-unused-mb", 16, "Minimum index size in MiB before flagging 0-scan indexes")
	failOn := fsFlags.String("fail-on", "high", "Exit with code 1 when a finding meets or exceeds severity")

	if err := fsFlags.Parse(args); err != nil {
		return 2
	}
	if *dbURL == "" && *catFile == "" {
		fmt.Fprintln(os.Stderr, "error: either --db (or $DATABASE_URL) or --catalog must be provided")
		return 2
	}

	threshold, err := analyzer.ParseSeverity(*failOn)
	if err != nil {
		fmt.Fprintf(os.Stderr, "error: %v\n", err)
		return 2
	}

	snap, err := resolveCatalog(*dbURL, *catFile)
	if err != nil {
		fmt.Fprintf(os.Stderr, "error loading catalog: %v\n", err)
		return 2
	}

	findings := analyzer.AuditCatalog(snap, *minUnusedMB)
	if err := report.Render(os.Stdout, *format, findings); err != nil {
		fmt.Fprintf(os.Stderr, "error rendering report: %v\n", err)
		return 2
	}

	if *sarifOut != "" {
		sf, err := os.Create(*sarifOut)
		if err != nil {
			fmt.Fprintf(os.Stderr, "error creating SARIF file: %v\n", err)
			return 2
		}
		defer sf.Close()
		if err := report.Render(sf, "sarif", findings); err != nil {
			fmt.Fprintf(os.Stderr, "error rendering SARIF report: %v\n", err)
			return 2
		}
	}

	for _, f := range findings {
		if f.Severity.Rank() >= threshold.Rank() {
			return 1
		}
	}
	return 0
}

func runSnapshot(args []string) int {
	fsFlags := flag.NewFlagSet("snapshot", flag.ContinueOnError)
	dbURL := fsFlags.String("db", os.Getenv("DATABASE_URL"), "Read-only PostgreSQL connection URL")
	outPath := fsFlags.String("out", "catalog.json", "Output JSON snapshot path")

	if err := fsFlags.Parse(args); err != nil {
		return 2
	}
	if *dbURL == "" {
		fmt.Fprintln(os.Stderr, "error: --db (or $DATABASE_URL) is required")
		return 2
	}

	snap, err := resolveCatalog(*dbURL, "")
	if err != nil {
		fmt.Fprintf(os.Stderr, "error capturing live catalog: %v\n", err)
		return 2
	}
	if err := catalog.SaveSnapshot(*outPath, snap); err != nil {
		fmt.Fprintf(os.Stderr, "error writing snapshot: %v\n", err)
		return 2
	}
	fmt.Printf("✓ Saved zero-PII catalog snapshot (%d tables, %d indexes, %d foreign keys, %d sequences) to %s\n",
		len(snap.Tables), len(snap.Indexes), len(snap.ForeignKeys), len(snap.Sequences), *outPath)
	return 0
}

func collectSQLFiles(paths []string) ([]string, error) {
	var files []string
	for _, p := range paths {
		info, err := os.Stat(p)
		if err != nil {
			return nil, err
		}
		if !info.IsDir() {
			files = append(files, p)
			continue
		}
		err = filepath.WalkDir(p, func(cur string, d fs.DirEntry, walkErr error) error {
			if walkErr != nil {
				return walkErr
			}
			if !d.IsDir() && strings.HasSuffix(strings.ToLower(d.Name()), ".sql") {
				files = append(files, cur)
			}
			return nil
		})
		if err != nil {
			return nil, err
		}
	}
	sort.Strings(files)
	return files, nil
}
