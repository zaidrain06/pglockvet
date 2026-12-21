import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, Plus, RotateCcw, ShieldCheck, Trash2 } from 'lucide-react';
import { Snapshot, TableStats } from '../engine/types';
import { DEFAULT_SNAPSHOT } from '../engine/presets';
import {
  auditCatalog,
  formatBytesBinary,
  isHotTable,
  isTinyTable,
} from '../engine/analyzer';
import { Locale, TRANSLATIONS } from '../i18n/translations';
import { UtilityControls } from './UtilityControls';

interface CatalogManagerProps {
  locale: Locale;
  onChangeLocale: (l: Locale) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  snapshot: Snapshot;
  onChangeSnapshot: (next: Snapshot) => void;
  catalogEnabled: boolean;
  onToggleCatalog: () => void;
}

export const CatalogManager: React.FC<CatalogManagerProps> = ({
  locale,
  onChangeLocale,
  darkMode,
  onToggleDarkMode,
  snapshot,
  onChangeSnapshot,
  catalogEnabled,
  onToggleCatalog,
}) => {
  const t = TRANSLATIONS[locale].catalog;
  const c = TRANSLATIONS[locale].common;
  const pg = TRANSLATIONS[locale].playground;

  const [subTab, setSubTab] = useState<'audit' | 'tables' | 'objects' | 'json'>('audit');
  const [minUnusedMB, setMinUnusedMB] = useState<number>(16);
  const [rawJson, setRawJson] = useState<string>(() => JSON.stringify(snapshot, null, 2));
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [newTableName, setNewTableName] = useState('');
  const [newLiveRows, setNewLiveRows] = useState('1500000');
  const [newSizeMiB, setNewSizeMiB] = useState('640');

  const auditResult = useMemo(
    () => auditCatalog(snapshot, minUnusedMB, locale),
    [snapshot, minUnusedMB, locale]
  );

  const classifyTable = (tb: TableStats): { label: string; colorClass: string } => {
    if (isHotTable(tb)) {
      return {
        label: t.hotLabel,
        colorClass: 'text-red-700 dark:text-red-400 font-medium',
      };
    }
    if (isTinyTable(tb)) {
      return {
        label: t.tinyLabel,
        colorClass: 'text-emerald-700 dark:text-emerald-400 font-medium',
      };
    }
    return {
      label: t.standardLabel,
      colorClass: 'text-slate-600 dark:text-slate-400',
    };
  };

  const syncSnapshot = (next: Snapshot) => {
    onChangeSnapshot(next);
    setRawJson(JSON.stringify(next, null, 2));
    setJsonError(null);
  };

  const handleUpdateTable = (index: number, patch: Partial<TableStats>) => {
    const nextTables = snapshot.tables.map((tb, i) => (i === index ? { ...tb, ...patch } : tb));
    syncSnapshot({ ...snapshot, tables: nextTables });
  };

  const handleRemoveTable = (index: number) => {
    syncSnapshot({
      ...snapshot,
      tables: snapshot.tables.filter((_, i) => i !== index),
    });
  };

  const handleAddTable = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newTableName.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (!cleaned || snapshot.tables.some((tb) => tb.name === cleaned)) return;
    const rows = Math.max(0, Math.round(Number(newLiveRows) || 0));
    const mib = Math.max(0.01, Number(newSizeMiB) || 1);
    const nextTable: TableStats = {
      schema: 'public',
      name: cleaned,
      live_rows: rows,
      dead_rows: Math.round(rows * 0.01),
      total_bytes: Math.round(mib * 1024 * 1024),
    };
    syncSnapshot({ ...snapshot, tables: [...snapshot.tables, nextTable] });
    setNewTableName('');
  };

  const handleToggleIndexValid = (idxPos: number) => {
    const nextIndexes = snapshot.indexes.map((ix, i) =>
      i === idxPos ? { ...ix, is_valid: !ix.is_valid } : ix
    );
    syncSnapshot({ ...snapshot, indexes: nextIndexes });
  };

  const handleUpdateIndexScans = (idxPos: number, scans: number) => {
    const nextIndexes = snapshot.indexes.map((ix, i) =>
      i === idxPos ? { ...ix, scans: Math.max(0, scans) } : ix
    );
    syncSnapshot({ ...snapshot, indexes: nextIndexes });
  };

  const handleUpdateSeqRatio = (seqPos: number, pct: number) => {
    const ratio = Math.min(1, Math.max(0, pct / 100));
    const nextSeqs = snapshot.sequences.map((s, i) =>
      i === seqPos
        ? {
            ...s,
            used_ratio: Number(ratio.toFixed(3)),
            last_value: Math.round(s.max_capacity * ratio),
          }
        : s
    );
    syncSnapshot({ ...snapshot, sequences: nextSeqs });
  };

  const handleJsonChange = (val: string) => {
    setRawJson(val);
    try {
      const parsed = JSON.parse(val) as Snapshot;
      if (!Array.isArray(parsed.tables)) {
        setJsonError(t.jsonNeedTables);
        return;
      }
      setJsonError(null);
      onChangeSnapshot({
        captured_at: parsed.captured_at || new Date().toISOString(),
        server_version: parsed.server_version,
        tables: parsed.tables || [],
        indexes: parsed.indexes || [],
        foreign_keys: parsed.foreign_keys || [],
        sequences: parsed.sequences || [],
      });
    } catch {
      setJsonError(t.jsonInvalidSyntax);
    }
  };

  const handleCopyJson = async () => {
    await navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'catalog.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {t.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-3xl">
            {t.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleCatalog}
            className={`h-9 px-3 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
              catalogEnabled
                ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200'
                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.ddlCalibration}: {catalogEnabled ? c.active : c.off}
          </button>

          <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-md overflow-x-auto">
            <button
              type="button"
              onClick={() => setSubTab('audit')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                subTab === 'audit'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {t.tabAudit(auditResult.findings.length)}
            </button>
            <button
              type="button"
              onClick={() => setSubTab('tables')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                subTab === 'tables'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {t.tabTables(snapshot.tables.length)}
            </button>
            <button
              type="button"
              onClick={() => setSubTab('objects')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                subTab === 'objects'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {t.tabObjects}
            </button>
            <button
              type="button"
              onClick={() => {
                setRawJson(JSON.stringify(snapshot, null, 2));
                setSubTab('json');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                subTab === 'json'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {t.tabRawJson}
            </button>
          </div>

          <UtilityControls
            locale={locale}
            onChangeLocale={onChangeLocale}
            darkMode={darkMode}
            onToggleDarkMode={onToggleDarkMode}
          />
        </div>
      </div>

      {/* Sub-tab 1: Audit */}
      {subTab === 'audit' && (
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-4 p-4 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900">
            <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                AuditCatalog(snap, minUnusedMB)
              </span>
              <span aria-hidden="true">·</span>
              <span>{snapshot.server_version || 'PostgreSQL'}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">
                {pg.engineLabel}: {auditResult.engineSource === 'wasm' ? pg.engineWasm : 'TS'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="min-unused-mb"
                className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap"
              >
                CAT004 minUnusedMB
              </label>
              <input
                id="min-unused-mb"
                type="number"
                min={1}
                step={8}
                value={minUnusedMB}
                onChange={(e) => setMinUnusedMB(Math.max(1, Number(e.target.value) || 16))}
                className="w-20 h-8 px-2 text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
              />
              <span className="text-xs font-mono text-slate-500">MiB</span>
            </div>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
            {auditResult.findings.length === 0 ? (
              <div className="p-10 text-center">
                <ShieldCheck className="w-9 h-9 text-emerald-600 dark:text-emerald-400 mx-auto mb-2.5 stroke-[1.75]" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {t.auditCleanTitle}
                </h3>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {t.auditCleanDesc}
                </p>
              </div>
            ) : (
              auditResult.findings.map((f, idx) => (
                <article key={`${f.rule_id}-${idx}`} className="p-5">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                    <span
                      className={
                        f.severity === 'CRITICAL'
                          ? 'text-red-700 dark:text-red-400 font-semibold'
                          : f.severity === 'HIGH'
                            ? 'text-amber-700 dark:text-amber-400 font-semibold'
                            : f.severity === 'MEDIUM'
                              ? 'text-blue-700 dark:text-blue-400 font-medium'
                              : 'text-slate-600 dark:text-slate-400 font-medium'
                      }
                    >
                      {f.severity}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{f.rule_id}</span>
                    {f.table && (
                      <>
                        <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                        <span className="text-slate-700 dark:text-slate-300">{f.table}</span>
                      </>
                    )}
                  </div>
                  <h4 className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {f.message}
                  </h4>
                  <pre className="mt-3 p-3 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto">
                    {f.remediation}
                  </pre>
                </article>
              ))
            )}
          </div>
        </div>
      )}

      {/* Sub-tab 2: Tables */}
      {subTab === 'tables' && (
        <div className="flex flex-col gap-5">
          <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 font-medium">{t.colTable}</th>
                  <th className="py-3 px-3 font-medium">live_rows</th>
                  <th className="py-3 px-3 font-medium">dead_rows</th>
                  <th className="py-3 px-3 font-medium">total_bytes (MiB)</th>
                  <th className="py-3 px-3 font-medium">{t.colClass}</th>
                  <th className="py-3 px-4 font-medium text-right">{t.colDelete}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {snapshot.tables.map((tb, idx) => {
                  const cls = classifyTable(tb);
                  const sizeMiB = Number((tb.total_bytes / (1024 * 1024)).toFixed(2));
                  return (
                    <tr key={`${tb.schema}.${tb.name}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {tb.schema}.{tb.name}
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="number"
                          min={0}
                          step={50000}
                          aria-label={`${tb.name} live_rows`}
                          value={tb.live_rows}
                          onChange={(e) =>
                            handleUpdateTable(idx, { live_rows: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className="w-32 h-8 px-2 font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="number"
                          min={0}
                          step={1000}
                          aria-label={`${tb.name} dead_rows`}
                          value={tb.dead_rows}
                          onChange={(e) =>
                            handleUpdateTable(idx, { dead_rows: Math.max(0, Number(e.target.value) || 0) })
                          }
                          className="w-28 h-8 px-2 font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={0.01}
                            step={64}
                            aria-label={`${tb.name} MiB`}
                            value={sizeMiB}
                            onChange={(e) =>
                              handleUpdateTable(idx, {
                                total_bytes: Math.max(
                                  1024,
                                  Math.round((Number(e.target.value) || 0) * 1024 * 1024)
                                ),
                              })
                            }
                            className="w-28 h-8 px-2 font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                          />
                          <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap">
                            ({formatBytesBinary(tb.total_bytes)})
                          </span>
                        </div>
                      </td>
                      <td className={`py-3 px-3 whitespace-nowrap ${cls.colorClass}`}>{cls.label}</td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleRemoveTable(idx)}
                          aria-label={`${tb.name} ${t.colDelete}`}
                          className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <form
            onSubmit={handleAddTable}
            className="flex flex-wrap items-end justify-between gap-4 p-4 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900"
          >
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="new-table-name" className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  {t.newTableName}
                </label>
                <input
                  id="new-table-name"
                  type="text"
                  placeholder={t.newTablePlaceholder}
                  value={newTableName}
                  onChange={(e) => setNewTableName(e.target.value)}
                  className="h-9 px-3 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="new-live-rows" className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  live_rows
                </label>
                <input
                  id="new-live-rows"
                  type="number"
                  min="0"
                  value={newLiveRows}
                  onChange={(e) => setNewLiveRows(e.target.value)}
                  className="w-32 h-9 px-3 text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="new-size-mib" className="block text-xs text-slate-500 dark:text-slate-400 mb-1">
                  {t.sizeMiB}
                </label>
                <input
                  id="new-size-mib"
                  type="number"
                  min="0.1"
                  step="16"
                  value={newSizeMiB}
                  onChange={(e) => setNewSizeMiB(e.target.value)}
                  className="w-28 h-9 px-3 text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                />
              </div>
              <button
                type="submit"
                className="h-9 px-3.5 text-xs font-medium rounded-md bg-blue-700 hover:bg-blue-800 text-white transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t.addTable}</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => syncSnapshot(DEFAULT_SNAPSHOT)}
                className="h-9 px-3 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t.restoreDefaults}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadJson}
                className="h-9 px-3 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{t.downloadCatalog}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Sub-tab 3: Objects */}
      {subTab === 'objects' && (
        <div className="flex flex-col gap-6">
          <section className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100">
              {t.indexesHeading(snapshot.indexes.length)}
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">{t.colIndex}</th>
                  <th className="py-2.5 px-3 font-medium">{t.colTableCols}</th>
                  <th className="py-2.5 px-3 font-medium">{t.colSize}</th>
                  <th className="py-2.5 px-3 font-medium">scans</th>
                  <th className="py-2.5 px-4 font-medium text-right">is_valid</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {snapshot.indexes.map((ix, i) => (
                  <tr key={ix.name}>
                    <td className="py-2.5 px-4 font-mono font-medium text-slate-900 dark:text-slate-100">
                      {ix.name}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400">
                      {ix.table} ({ix.columns.join(', ')})
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatBytesBinary(ix.size_bytes)}
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="number"
                        min={0}
                        value={ix.scans}
                        onChange={(e) => handleUpdateIndexScans(i, Number(e.target.value) || 0)}
                        className="w-28 h-7 px-2 font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100"
                      />
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleIndexValid(i)}
                        className={`px-2.5 py-1 text-xs font-mono rounded border transition-colors ${
                          ix.is_valid
                            ? 'border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'
                            : 'border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 font-semibold'
                        }`}
                      >
                        {ix.is_valid ? 'true' : 'false (INVALID)'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100">
              {t.sequencesHeading(snapshot.sequences.length)}
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">{t.colSequence}</th>
                  <th className="py-2.5 px-3 font-medium">{t.colTableCol}</th>
                  <th className="py-2.5 px-3 font-medium">{t.colType}</th>
                  <th className="py-2.5 px-4 font-medium">{t.colFillRatio}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {snapshot.sequences.map((seq, i) => {
                  const pct = Number((seq.used_ratio * 100).toFixed(1));
                  return (
                    <tr key={seq.sequence}>
                      <td className="py-2.5 px-4 font-mono font-medium text-slate-900 dark:text-slate-100">
                        {seq.sequence}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400">
                        {seq.table}.{seq.column}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300">
                        {seq.column_type}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-3 max-w-xs">
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={pct}
                            disabled={seq.column_type === 'int8'}
                            onChange={(e) => handleUpdateSeqRatio(i, Number(e.target.value))}
                            className="flex-1 accent-blue-700"
                          />
                          <span
                            className={`font-mono tabular-nums w-14 text-right ${
                              seq.column_type !== 'int8' && pct > 85
                                ? 'text-red-700 dark:text-red-400 font-semibold'
                                : seq.column_type !== 'int8' && pct > 70
                                  ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                  : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {pct}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          <section className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 text-xs font-semibold text-slate-900 dark:text-slate-100">
              {t.fksHeading(snapshot.foreign_keys.length)}
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-medium">{t.colConstraint}</th>
                  <th className="py-2.5 px-3 font-medium">{t.colChild}</th>
                  <th className="py-2.5 px-3 font-medium">{t.colParent}</th>
                  <th className="py-2.5 px-4 font-medium">{t.colColTypes}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {snapshot.foreign_keys.map((fk) => (
                  <tr key={fk.name}>
                    <td className="py-2.5 px-4 font-mono font-medium text-slate-900 dark:text-slate-100">
                      {fk.name}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300">
                      {fk.table} ({fk.columns.join(', ')})
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-700 dark:text-slate-300">
                      {fk.ref_table}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600 dark:text-slate-400">
                      {(fk.column_types || ['?']).join(', ')} → {(fk.ref_column_types || ['?']).join(', ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {/* Sub-tab 4: Raw JSON */}
      {subTab === 'json' && (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
            <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
              catalog.json · {jsonError ? `${t.jsonErrorPrefix} ${jsonError}` : t.jsonValid}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyJson}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded inline-flex items-center gap-1.5"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? c.copied : c.copy}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadJson}
                className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{c.download}</span>
              </button>
            </div>
          </div>
          <textarea
            value={rawJson}
            onChange={(e) => handleJsonChange(e.target.value)}
            spellCheck={false}
            aria-label="catalog.json"
            className="sql-editor w-full h-[460px] p-4 bg-white dark:bg-slate-950/60 text-xs font-mono leading-6 text-slate-900 dark:text-slate-100 focus:outline-none resize-none"
          />
        </div>
      )}
    </div>
  );
};
