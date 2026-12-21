import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Database,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  AnalysisResult,
  AnalyzedStatement,
  Finding,
  MigrationPreset,
  Severity,
} from '../engine/types';
import { MIGRATION_PRESETS } from '../engine/presets';
import { Locale, TRANSLATIONS } from '../i18n/translations';
import { PRESET_TITLES_I18N } from '../i18n/domainCopy';
import { UtilityControls } from './UtilityControls';

interface PlaygroundViewProps {
  locale: Locale;
  onChangeLocale: (l: Locale) => void;
  sql: string;
  onChangeSql: (sql: string) => void;
  filename: string;
  onChangeFilename: (name: string) => void;
  catalogEnabled: boolean;
  onToggleCatalog: () => void;
  activePresetId: string;
  onSelectPreset: (preset: MigrationPreset) => void;
  analysis: AnalysisResult;
  onSimulateStatement: (stmt: AnalyzedStatement) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

function severityTextClass(sev: Severity): string {
  switch (sev) {
    case 'CRITICAL':
      return 'text-red-700 dark:text-red-400 font-semibold';
    case 'HIGH':
      return 'text-amber-700 dark:text-amber-400 font-semibold';
    case 'MEDIUM':
      return 'text-blue-700 dark:text-blue-400 font-medium';
    case 'LOW':
      return 'text-slate-600 dark:text-slate-400 font-medium';
    case 'INFO':
      return 'text-emerald-700 dark:text-emerald-400 font-medium';
  }
}

export const PlaygroundView: React.FC<PlaygroundViewProps> = ({
  locale,
  onChangeLocale,
  sql,
  onChangeSql,
  filename,
  onChangeFilename,
  catalogEnabled,
  onToggleCatalog,
  activePresetId,
  onSelectPreset,
  analysis,
  onSimulateStatement,
  darkMode,
  onToggleDarkMode,
}) => {
  const t = TRANSLATIONS[locale].playground;
  const c = TRANSLATIONS[locale].common;
  const presetCopy = PRESET_TITLES_I18N[locale];

  const [rightTab, setRightTab] = useState<'findings' | 'safe' | 'statements' | 'json'>('findings');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | Severity>('ALL');
  const [copiedSafe, setCopiedSafe] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [selectedLine, setSelectedLine] = useState<number | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  const lines = useMemo(() => sql.split('\n'), [sql]);

  const lineSeverityMap = useMemo(() => {
    const map = new Map<number, Severity>();
    const rank: Record<Severity, number> = { INFO: 1, LOW: 2, MEDIUM: 3, HIGH: 4, CRITICAL: 5 };
    for (const f of analysis.findings) {
      if (!f.line) continue;
      const prev = map.get(f.line);
      if (!prev || rank[f.severity] > rank[prev]) {
        map.set(f.line, f.severity);
      }
    }
    return map;
  }, [analysis.findings]);

  const filteredFindings = useMemo(() => {
    if (severityFilter === 'ALL') return analysis.findings;
    return analysis.findings.filter((f) => f.severity === severityFilter);
  }, [analysis.findings, severityFilter]);

  const handleScrollSync = () => {
    if (textareaRef.current && gutterRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  const handleJumpToLine = (line: number) => {
    setSelectedLine(line);
    if (!textareaRef.current) return;
    const allLines = sql.split('\n');
    let charPos = 0;
    for (let i = 0; i < Math.min(line - 1, allLines.length); i++) {
      charPos += allLines[i].length + 1;
    }
    textareaRef.current.focus();
    textareaRef.current.setSelectionRange(charPos, charPos + (allLines[line - 1]?.length || 0));
    textareaRef.current.scrollTop = Math.max(0, (line - 4) * 24);
    handleScrollSync();
  };

  const handleCopySafe = async () => {
    await navigator.clipboard.writeText(analysis.safeMigrationSql);
    setCopiedSafe(true);
    setTimeout(() => setCopiedSafe(false), 1800);
  };

  const handleCopySql = async () => {
    await navigator.clipboard.writeText(sql);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 1800);
  };

  const handleApplySafeSql = () => {
    onChangeSql(analysis.safeMigrationSql);
    setRightTab('findings');
  };

  const handleInsertIgnoreComment = (finding: Finding) => {
    if (!finding.line) return;
    const allLines = sql.split('\n');
    const idx = Math.max(0, finding.line - 1);
    const comment = `-- pglockvet-ignore: ${finding.rule_id}`;
    allLines.splice(idx, 0, comment);
    onChangeSql(allLines.join('\n'));
  };

  const riskiestStatement = useMemo(() => {
    if (analysis.statements.length === 0) return null;
    return (
      analysis.statements.find((s) => s.findings.length > 0 && s.table) ||
      analysis.statements.find((s) => s.lockMode !== 'NONE' && s.lockMode !== 'RUNTIME_ERROR') ||
      analysis.statements[0]
    );
  }, [analysis.statements]);

  return (
    <div className="flex flex-col gap-6">
      {/* Workspace Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label
              htmlFor="preset-select"
              className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
            >
              {t.scenario}
            </label>
            <select
              id="preset-select"
              value={activePresetId}
              onChange={(e) => {
                const found = MIGRATION_PRESETS.find((p) => p.id === e.target.value);
                if (found) onSelectPreset(found);
              }}
              className="h-9 px-3 text-sm font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {MIGRATION_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {presetCopy[preset.id]?.title || preset.title}
                </option>
              ))}
              {!MIGRATION_PRESETS.some((p) => p.id === activePresetId) && (
                <option value="custom">{t.customMigration}</option>
              )}
            </select>
          </div>

          <button
            type="button"
            onClick={onToggleCatalog}
            className={`h-9 px-3 text-xs font-medium rounded-md border transition-colors flex items-center gap-2 whitespace-nowrap shrink-0 ${
              catalogEnabled
                ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200'
                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            <span>
              catalog.json: {catalogEnabled ? c.active : c.off}
            </span>
          </button>

          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono whitespace-nowrap">
            {t.engineLabel}: {analysis.engineSource === 'wasm' ? t.engineWasm : t.engineTs}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {riskiestStatement && (
            <button
              type="button"
              onClick={() => onSimulateStatement(riskiestStatement)}
              className="h-9 px-3.5 text-xs font-medium rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>{t.simulateLocks}</span>
            </button>
          )}
          <UtilityControls
            locale={locale}
            onChangeLocale={onChangeLocale}
            darkMode={darkMode}
            onToggleDarkMode={onToggleDarkMode}
          />
        </div>
      </div>

      {/* Inline KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">CRITICAL</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className={`text-2xl font-mono font-semibold tabular-nums ${
                analysis.summary.critical > 0
                  ? 'text-red-700 dark:text-red-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {analysis.summary.critical}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {analysis.summary.critical > 0 ? t.blocking : t.clean}
            </span>
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">HIGH / MEDIUM / INFO</div>
          <div className="mt-1 flex items-baseline gap-1.5 font-mono tabular-nums">
            <span
              className={`text-2xl font-semibold ${
                analysis.summary.high > 0
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {analysis.summary.high}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              / {analysis.summary.medium} / {analysis.summary.info}
            </span>
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">{t.heaviestLock}</div>
          <div className="mt-1.5 text-sm font-mono font-semibold truncate text-slate-900 dark:text-slate-100">
            {analysis.summary.maxLockMode}
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">lock_timeout</div>
          <div className="mt-1.5 text-sm font-mono font-medium text-slate-900 dark:text-slate-100">
            {analysis.hasLockTimeout ? (
              <span className="text-emerald-700 dark:text-emerald-400">
                {t.defined} ({analysis.lockTimeoutValue})
              </span>
            ) : (
              <span className="text-amber-700 dark:text-amber-400">{t.undefinedTimeout}</span>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 col-span-2 lg:col-span-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">{t.statementsExempt}</div>
          <div className="mt-1 flex items-baseline gap-2 font-mono tabular-nums">
            <span className="text-2xl font-semibold text-slate-900 dark:text-slate-100">
              {analysis.statements.length}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-sans">
              {t.stmtCountSuffix(analysis.summary.exemptCount)}
            </span>
          </div>
        </div>
      </div>

      {/* Main 2-Column Split Workbench */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: SQL Editor */}
        <section className="lg:col-span-6 flex flex-col border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-hidden min-h-[540px]">
          <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <input
                type="text"
                value={filename}
                onChange={(e) => onChangeFilename(e.target.value)}
                aria-label={t.filenameAria}
                className="h-7 px-2 text-xs font-mono font-medium bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 min-w-0 w-full max-w-[260px] focus:outline-none focus:ring-1 focus:ring-blue-600"
              />
              <span className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
                {lines.length} {c.lines}
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleCopySql}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                {copiedSql ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSql ? c.copied : c.copy}</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeSql('')}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{c.clear}</span>
              </button>
            </div>
          </div>

          <div className="relative flex flex-1 min-h-[460px] bg-white dark:bg-slate-950/60">
            <div
              ref={gutterRef}
              aria-hidden="true"
              className="w-12 py-4 pr-3 text-right select-none overflow-hidden border-r border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 font-mono text-xs leading-6 tabular-nums shrink-0"
            >
              {lines.map((_, idx) => {
                const ln = idx + 1;
                const sev = lineSeverityMap.get(ln);
                const isSelected = selectedLine === ln;
                return (
                  <div
                    key={ln}
                    className={`h-6 ${
                      sev === 'CRITICAL'
                        ? 'text-red-600 dark:text-red-400 font-semibold'
                        : sev === 'HIGH'
                          ? 'text-amber-600 dark:text-amber-400 font-semibold'
                          : sev === 'MEDIUM'
                            ? 'text-blue-600 dark:text-blue-400 font-medium'
                            : sev === 'INFO'
                              ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                              : isSelected
                                ? 'text-slate-900 dark:text-white font-semibold'
                                : 'text-slate-400 dark:text-slate-600'
                    }`}
                  >
                    {ln}
                  </div>
                );
              })}
            </div>

            <textarea
              ref={textareaRef}
              value={sql}
              onChange={(e) => onChangeSql(e.target.value)}
              onScroll={handleScrollSync}
              spellCheck={false}
              aria-label="PostgreSQL migration SQL"
              placeholder={t.sqlPlaceholder}
              className="sql-editor flex-1 w-full p-4 bg-transparent text-[13px] leading-6 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 resize-none focus:outline-none whitespace-pre overflow-auto"
            />
          </div>

          <div className="px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center justify-between gap-2">
            <span>
              {t.suppressHintPrefix}{' '}
              <code className="text-slate-700 dark:text-slate-300">-- pglockvet-ignore: PG001, PG003</code>
            </span>
            {analysis.suppressedCount > 0 && (
              <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                {t.suppressedCount(analysis.suppressedCount)}
              </span>
            )}
          </div>
        </section>

        {/* Right: Findings, Safe SQL, Statements, Raw Go JSON */}
        <section className="lg:col-span-6 flex flex-col border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-hidden min-h-[540px]">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
            <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-md overflow-x-auto">
              <button
                type="button"
                onClick={() => setRightTab('findings')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  rightTab === 'findings'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t.tabFindings(analysis.findings.length)}
              </button>
              <button
                type="button"
                onClick={() => setRightTab('safe')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  rightTab === 'safe'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t.tabSafeSql}
              </button>
              <button
                type="button"
                onClick={() => setRightTab('statements')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  rightTab === 'statements'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t.tabStatements(analysis.statements.length)}
              </button>
              <button
                type="button"
                onClick={() => setRightTab('json')}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  rightTab === 'json'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t.tabFindingJson}
              </button>
            </div>

            {rightTab === 'findings' && analysis.findings.length > 0 && (
              <div className="hidden sm:flex items-center gap-1 text-xs">
                {(['ALL', 'CRITICAL', 'HIGH', 'MEDIUM', 'INFO'] as const).map((sev) => (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => setSeverityFilter(sev)}
                    className={`px-2 py-1 rounded text-[11px] font-mono transition-colors whitespace-nowrap ${
                      severityFilter === sev
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {sev === 'ALL' ? c.all : sev}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto">
            {rightTab === 'findings' && (
              <>
                {analysis.skippedReason ? (
                  <div className="h-full flex flex-col items-center justify-center text-center px-8 py-14">
                    <ShieldCheck className="w-10 h-10 text-blue-600 dark:text-blue-400 mb-3 stroke-[1.75]" />
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {t.skippedTitle}
                    </h3>
                    <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-md leading-relaxed">
                      {analysis.skippedReason}
                    </p>
                  </div>
                ) : analysis.findings.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center px-8 py-14">
                    <ShieldCheck className="w-10 h-10 text-emerald-600 dark:text-emerald-400 mb-3 stroke-[1.75]" />
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {t.cleanTitle}
                    </h3>
                    <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-md leading-relaxed">
                      {t.cleanBody(analysis.summary.exemptCount)}
                    </p>
                  </div>
                ) : filteredFindings.length === 0 ? (
                  <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    {t.noFindingsForFilter}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredFindings.map((finding, fIdx) => {
                      const matchedStmt = analysis.statements.find(
                        (s) => finding.line && finding.line >= s.startLine && finding.line <= s.endLine
                      );
                      return (
                        <article
                          key={`${finding.rule_id}-${finding.line || 0}-${fIdx}`}
                          className="p-5 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={severityTextClass(finding.severity)}>
                                {finding.severity}
                              </span>
                              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                              <span className="text-slate-900 dark:text-slate-100 font-semibold">
                                {finding.rule_id}
                              </span>
                              {finding.line && (
                                <>
                                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                                  <button
                                    type="button"
                                    onClick={() => handleJumpToLine(finding.line!)}
                                    className="text-blue-700 dark:text-blue-400 hover:underline tabular-nums"
                                  >
                                    {t.linePrefix} {finding.line}
                                  </button>
                                </>
                              )}
                              {finding.table && (
                                <>
                                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                                  <span className="text-slate-700 dark:text-slate-300">{finding.table}</span>
                                </>
                              )}
                              {finding.lock_mode && (
                                <>
                                  <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                                  <span className="text-slate-600 dark:text-slate-400">{finding.lock_mode}</span>
                                </>
                              )}
                            </div>
                          </div>

                          <h4 className="mt-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {finding.message}
                          </h4>

                          {finding.catalog_note && (
                            <p className="mt-2 text-xs font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 rounded border border-amber-200/80 dark:border-amber-900/60">
                              {finding.catalog_note}
                            </p>
                          )}

                          <div className="mt-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded p-3">
                            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                              {t.remediationLabel}
                            </div>
                            <pre className="text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto leading-5">
                              {finding.remediation}
                            </pre>
                          </div>

                          <div className="mt-3 flex flex-wrap items-center gap-3">
                            {matchedStmt && (
                              <button
                                type="button"
                                onClick={() => onSimulateStatement(matchedStmt)}
                                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1"
                              >
                                <span>{t.simulateInQueue}</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {finding.line && (
                              <button
                                type="button"
                                onClick={() => handleInsertIgnoreComment(finding)}
                                className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                              >
                                -- pglockvet-ignore: {finding.rule_id} ({t.addIgnorePrefix})
                              </button>
                            )}
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </>
            )}

            {rightTab === 'safe' && (
              <div className="p-5 flex flex-col gap-4 h-full">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {t.safeSqlTitle}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {t.safeSqlDesc}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopySafe}
                      className="h-8 px-3 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {copiedSafe ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedSafe ? c.copied : c.copy}</span>
                    </button>
                    {analysis.findings.length > 0 && (
                      <button
                        type="button"
                        onClick={handleApplySafeSql}
                        className="h-8 px-3 text-xs font-medium rounded bg-blue-700 hover:bg-blue-800 text-white transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{t.applyToEditor}</span>
                      </button>
                    )}
                  </div>
                </div>

                <pre className="flex-1 p-4 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono leading-6 text-slate-800 dark:text-slate-200 overflow-auto">
                  {analysis.safeMigrationSql}
                </pre>
              </div>
            )}

            {rightTab === 'statements' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4 font-medium">{t.colLine}</th>
                      <th className="py-2.5 px-3 font-medium">{t.colStatement}</th>
                      <th className="py-2.5 px-3 font-medium">{t.colTable}</th>
                      <th className="py-2.5 px-3 font-medium">{t.colLockMode}</th>
                      <th className="py-2.5 px-4 font-medium text-right">{t.colStatus}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {analysis.statements.map((stmt) => (
                      <tr
                        key={stmt.index}
                        onClick={() => handleJumpToLine(stmt.startLine)}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                      >
                        <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          L{stmt.startLine}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {stmt.kind}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300">
                          {stmt.table || '—'}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {stmt.lockMode}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          {stmt.createdInSameMigration && stmt.kind !== 'CREATE TABLE' ? (
                            <span className="text-emerald-700 dark:text-emerald-400">{t.newTableExempt}</span>
                          ) : stmt.findings.length > 0 ? (
                            <span className="text-red-700 dark:text-red-400 font-medium tabular-nums">
                              {stmt.findings.map((f) => f.rule_id).join(', ')}
                            </span>
                          ) : (
                            <span className="text-slate-500 dark:text-slate-400">{t.statusClean}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {rightTab === 'json' && (
              <div className="p-4 h-full flex flex-col">
                <div className="text-xs text-slate-500 dark:text-slate-400 mb-2">
                  {t.jsonHelperPrefix}{' '}
                  <code className="font-mono text-slate-700 dark:text-slate-300">[]analyzer.Finding</code>{' '}
                  {t.jsonHelperSuffix}
                </div>
                <pre className="flex-1 p-4 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono leading-5 text-slate-800 dark:text-slate-200 overflow-auto">
                  {JSON.stringify(analysis.findings, null, 2)}
                </pre>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
