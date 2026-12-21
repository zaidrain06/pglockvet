import { Finding, Snapshot, WasmAnalyzeOptions, WasmResponse } from './types';

declare global {
  interface Window {
    Go?: new () => {
      importObject: WebAssembly.Imports;
      run: (instance: WebAssembly.Instance) => Promise<void>;
    };
    pglockvetAnalyze?: (sql: string, catalogJSON: string, optionsJSON: string) => string;
  }
}

export type WasmStatus = 'checking' | 'ready' | 'fallback' | 'error';

export interface WasmRuntimeState {
  status: WasmStatus;
  message: string;
}

let cachedReady = false;

export function isWasmReady(): boolean {
  return cachedReady && typeof window !== 'undefined' && typeof window.pglockvetAnalyze === 'function';
}

/**
 * Attempts to boot /pglockvet.wasm if compiled from cmd/pglockvet-wasm/main.go
 * and placed alongside Go's wasm_exec.js in public/.
 * Falls back cleanly to the schema-synced TypeScript engine when absent.
 */
function resolveAssetUrl(filename: string): string {
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${filename}`;
}

export async function initPglockvetWasm(): Promise<WasmRuntimeState> {
  if (typeof window === 'undefined') {
    return { status: 'fallback', message: 'Non-browser environment — TS engine active' };
  }

  if (typeof window.pglockvetAnalyze === 'function') {
    cachedReady = true;
    return { status: 'ready', message: 'Go WASM engine active (pglockvet.wasm)' };
  }

  try {
    const wasmUrl = resolveAssetUrl('pglockvet.wasm');
    const execUrl = resolveAssetUrl('wasm_exec.js');
    // Check if pglockvet.wasm exists in public/
    const headResp = await fetch(wasmUrl, { method: 'HEAD' });
    const contentType = headResp.headers.get('content-type') || '';
    if (!headResp.ok || contentType.includes('text/html')) {
      return {
        status: 'fallback',
        message: 'TS Fallback engine (pglockvet.wasm not found)',
      };
    }

    // Load wasm_exec.js if Go class is not already loaded
    if (!window.Go) {
      await loadScript(execUrl);
    }

    if (!window.Go) {
      return {
        status: 'fallback',
        message: 'wasm_exec.js unavailable — TS engine active',
      };
    }

    const go = new window.Go();
    const wasmResp = await fetch(wasmUrl);
    const wasmBytes = await wasmResp.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(wasmBytes, go.importObject);
    void go.run(instance);

    // Wait briefly for main() to register window.pglockvetAnalyze
    for (let i = 0; i < 20; i++) {
      if (typeof window.pglockvetAnalyze === 'function') {
        cachedReady = true;
        return { status: 'ready', message: 'Go WASM motoru aktif (pglockvet.wasm)' };
      }
      await new Promise((r) => setTimeout(r, 25));
    }

    return {
      status: 'error',
      message: 'WASM yüklendi ancak window.pglockvetAnalyze kayıt edilmedi',
    };
  } catch {
    return {
      status: 'fallback',
      message: 'TS Fallback motoru (17 kural birebir senkron)',
    };
  }
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      resolve();
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

export function runWasmAnalyze(
  sql: string,
  snap: Snapshot | null,
  options: WasmAnalyzeOptions
): WasmResponse | null {
  if (!isWasmReady() || !window.pglockvetAnalyze) {
    return null;
  }
  try {
    const raw = window.pglockvetAnalyze(
      sql,
      snap ? JSON.stringify(snap) : '',
      JSON.stringify(options)
    );
    const parsed = JSON.parse(raw) as WasmResponse;
    if (!Array.isArray(parsed.findings)) {
      parsed.findings = [] as Finding[];
    }
    return parsed;
  } catch (err) {
    return {
      findings: [],
      error: err instanceof Error ? err.message : 'WASM çağrı hatası',
    };
  }
}

export const GO_WASM_MAIN_SOURCE = `//go:build js && wasm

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
	Mode        string \`json:"mode"\`          // "check" | "audit"
	Filename    string \`json:"filename"\`      // ör: "20261221_orders.sql"
	MinUnusedMB int64  \`json:"min_unused_mb"\` // audit için varsayılan 16
	Format      string \`json:"format"\`        // opsiyonel: "text" | "json" | "sarif" | "github"
}

type wasmResponse struct {
	Findings []analyzer.Finding \`json:"findings"\`
	Rendered string             \`json:"rendered,omitempty"\`
	Error    string             \`json:"error,omitempty"\`
}

func pglockvetAnalyze(_ js.Value, args []js.Value) any {
	sqlText := args[0].String()

	var snap *catalog.Snapshot
	if len(args) >= 2 && args[1].Type() == js.TypeString {
		if raw := args[1].String(); raw != "" && raw != "null" {
			var parsed catalog.Snapshot
			if err := json.Unmarshal([]byte(raw), &parsed); err != nil {
				b, _ := json.Marshal(wasmResponse{Error: "invalid catalog JSON: " + err.Error()})
				return string(b)
			}
			snap = &parsed
		}
	}

	opts := analyzeOptions{Mode: "check", Filename: "migration.sql", MinUnusedMB: 16}
	if len(args) >= 3 && args[2].Type() == js.TypeString {
		if raw := args[2].String(); raw != "" && raw != "null" {
			_ = json.Unmarshal([]byte(raw), &opts)
		}
	}
	if opts.MinUnusedMB <= 0 {
		opts.MinUnusedMB = 16
	}

	var findings []analyzer.Finding
	if opts.Mode == "audit" && snap != nil {
		findings = analyzer.AuditCatalog(snap, opts.MinUnusedMB)
	} else {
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
		if err := report.Render(&buf, opts.Format, findings); err == nil {
			resp.Rendered = buf.String()
		}
	}

	b, _ := json.Marshal(resp)
	return string(b)
}

func main() {
	js.Global().Set("pglockvetAnalyze", js.FuncOf(pglockvetAnalyze))
	select {}
}`;
