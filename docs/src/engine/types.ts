// Exact 1:1 JSON contract matching github.com/zaidrain06/pglockvet
// internal/analyzer/analyzer.go & internal/catalog/inspector.go

export type Severity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';

export type LockMode =
  | 'ACCESS SHARE'
  | 'ROW SHARE'
  | 'ROW EXCLUSIVE'
  | 'SHARE UPDATE EXCLUSIVE'
  | 'SHARE'
  | 'SHARE ROW EXCLUSIVE'
  | 'EXCLUSIVE'
  | 'ACCESS EXCLUSIVE'
  | 'RUNTIME_ERROR'
  | 'NONE';

export interface Finding {
  rule_id: string;
  severity: Severity;
  lock_mode?: string;
  file?: string;
  line?: number;
  table?: string;
  message: string;
  remediation: string;
  catalog_note?: string;
}

export interface TableStats {
  schema: string;
  name: string;
  live_rows: number;
  dead_rows: number;
  total_bytes: number;
}

export interface IndexInfo {
  schema: string;
  table: string;
  name: string;
  access_method: string;
  columns: string[];
  is_unique: boolean;
  is_primary: boolean;
  is_valid: boolean;
  is_partial: boolean;
  scans: number;
  size_bytes: number;
}

export interface ForeignKeyInfo {
  schema: string;
  table: string;
  name: string;
  columns: string[];
  ref_schema: string;
  ref_table: string;
  is_valid: boolean;
  column_types?: string[];
  ref_column_types?: string[];
}

export interface SequenceInfo {
  schema: string;
  table: string;
  column: string;
  sequence: string;
  column_type: 'int2' | 'int4' | 'int8' | string;
  last_value: number;
  max_capacity: number;
  used_ratio: number;
}

export interface Snapshot {
  captured_at: string;
  server_version?: string;
  tables: TableStats[];
  indexes: IndexInfo[];
  foreign_keys: ForeignKeyInfo[];
  sequences: SequenceInfo[];
}

export interface RuleDefinition {
  id: string;
  category: 'migration' | 'catalog';
  name: string;
  defaultSeverity: Severity;
  lockMode: string;
  summary: string;
  whyDangerous: string;
  remediation: string;
  badExample: string;
  goodExample: string;
}

export interface AnalyzedStatement {
  index: number;
  sql: string;
  startLine: number;
  endLine: number;
  kind: string;
  table?: string;
  lockMode: LockMode;
  inTransaction: boolean;
  hasLockTimeout: boolean;
  createdInSameMigration: boolean;
  estimatedRewriteSec: number;
  findings: Finding[];
}

export interface AnalysisResult {
  engineSource: 'wasm' | 'ts-fallback';
  filename: string;
  skippedReason?: string;
  catalogEnabled: boolean;
  statements: AnalyzedStatement[];
  findings: Finding[];
  suppressedCount: number;
  createdTables: string[];
  hasLockTimeout: boolean;
  lockTimeoutValue?: string;
  safeMigrationSql: string;
  summary: {
    critical: number;
    high: number;
    medium: number;
    low: number;
    info: number;
    exemptCount: number;
    maxLockMode: string;
  };
}

export interface MigrationPreset {
  id: string;
  title: string;
  filename: string;
  category: string;
  description: string;
  sql: string;
}

export interface WasmAnalyzeOptions {
  mode: 'check' | 'audit';
  filename?: string;
  min_unused_mb?: number;
  format?: '' | 'text' | 'json' | 'sarif' | 'github';
}

export interface WasmResponse {
  findings: Finding[];
  rendered?: string;
  error?: string;
}
