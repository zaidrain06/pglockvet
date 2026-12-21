import React, { useEffect, useMemo, useState } from 'react';
import { Pause, Play, RotateCcw, ShieldAlert, ShieldCheck } from 'lucide-react';
import { AnalyzedStatement, LockMode, Snapshot } from '../engine/types';
import { PG_LOCK_CONFLICTS } from '../engine/presets';
import { formatBytesBinary, isHotTable } from '../engine/analyzer';
import { Locale, TRANSLATIONS } from '../i18n/translations';
import { LOCK_MODE_EXAMPLES_I18N } from '../i18n/domainCopy';
import { UtilityControls } from './UtilityControls';

interface LockSimulatorProps {
  locale: Locale;
  onChangeLocale: (l: Locale) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  statements: AnalyzedStatement[];
  selectedStatement: AnalyzedStatement | null;
  snapshot: Snapshot;
}

type SimLockMode = 'ACCESS EXCLUSIVE' | 'SHARE' | 'SHARE ROW EXCLUSIVE' | 'SHARE UPDATE EXCLUSIVE';

interface AppLane {
  id: string;
  label: string;
  opType: 'SELECT' | 'INSERT' | 'UPDATE';
  lockMode: 'ACCESS SHARE' | 'ROW EXCLUSIVE';
  arriveAt: number;
  execDuration: number;
  startAt: number;
  endAt: number;
  waitDuration: number;
  blocked: boolean;
}

const TOTAL_TIMELINE = 18;
const DDL_ARRIVE_AT = 1.5;

const SIM_LOCK_MODES: SimLockMode[] = [
  'ACCESS EXCLUSIVE',
  'SHARE',
  'SHARE ROW EXCLUSIVE',
  'SHARE UPDATE EXCLUSIVE',
];

function mapToSimLock(mode?: LockMode): SimLockMode {
  if (
    mode === 'ACCESS EXCLUSIVE' ||
    mode === 'SHARE' ||
    mode === 'SHARE ROW EXCLUSIVE' ||
    mode === 'SHARE UPDATE EXCLUSIVE'
  ) {
    return mode;
  }
  return 'ACCESS EXCLUSIVE';
}

export const LockSimulator: React.FC<LockSimulatorProps> = ({
  locale,
  onChangeLocale,
  darkMode,
  onToggleDarkMode,
  statements,
  selectedStatement,
  snapshot,
}) => {
  const t = TRANSLATIONS[locale].simulator;
  const c = TRANSLATIONS[locale].common;
  const nLoc = locale === 'ru' ? 'ru-RU' : locale === 'en' ? 'en-US' : 'tr-TR';

  const [lockMode, setLockMode] = useState<SimLockMode>(() =>
    mapToSimLock(selectedStatement?.lockMode)
  );
  const [tableName, setTableName] = useState<string>(
    selectedStatement?.table && snapshot.tables.some((tb) => tb.name === selectedStatement.table)
      ? selectedStatement.table
      : snapshot.tables[0]?.name || 'orders'
  );
  const [longQueryDuration, setLongQueryDuration] = useState<number>(7.5);
  const [ddlExecDuration, setDdlExecDuration] = useState<number>(() =>
    selectedStatement && selectedStatement.estimatedRewriteSec > 0
      ? Math.min(8, Math.max(0.5, selectedStatement.estimatedRewriteSec))
      : 1.8
  );
  const [lockTimeoutEnabled, setLockTimeoutEnabled] = useState<boolean>(
    Boolean(selectedStatement?.hasLockTimeout)
  );
  const [lockTimeoutSec, setLockTimeoutSec] = useState<number>(2.0);
  const [currentTime, setCurrentTime] = useState<number>(10.5);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  useEffect(() => {
    if (!selectedStatement) return;
    setLockMode(mapToSimLock(selectedStatement.lockMode));
    if (
      selectedStatement.table &&
      snapshot.tables.some((tb) => tb.name === selectedStatement.table)
    ) {
      setTableName(selectedStatement.table);
    }
    setDdlExecDuration(
      selectedStatement.estimatedRewriteSec > 0
        ? Math.min(8, Math.max(0.6, selectedStatement.estimatedRewriteSec))
        : 1.2
    );
    setLockTimeoutEnabled(selectedStatement.hasLockTimeout);
    setCurrentTime(0);
    setIsPlaying(true);
  }, [selectedStatement, snapshot.tables]);

  useEffect(() => {
    if (!isPlaying) return;
    let frameId: number;
    let lastTs = performance.now();

    const step = (now: number) => {
      const deltaSec = ((now - lastTs) / 1000) * 2.2;
      lastTs = now;
      setCurrentTime((prev) => {
        if (prev + deltaSec >= TOTAL_TIMELINE) {
          setIsPlaying(false);
          return TOTAL_TIMELINE;
        }
        return prev + deltaSec;
      });
      frameId = requestAnimationFrame(step);
    };

    frameId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frameId);
  }, [isPlaying]);

  const activeTable = useMemo(
    () => snapshot.tables.find((tb) => tb.name === tableName) || snapshot.tables[0],
    [snapshot.tables, tableName]
  );

  const estimatedTraffic = useMemo(() => {
    if (!activeTable) return { readsPerSec: 400, writesPerSec: 80 };
    if (isHotTable(activeTable)) {
      const scale = Math.min(8, Math.max(1, activeTable.live_rows / 5_000_000));
      return {
        readsPerSec: Math.round(950 * scale),
        writesPerSec: Math.round(220 * scale),
      };
    }
    return { readsPerSec: 60, writesPerSec: 8 };
  }, [activeTable]);

  const sim = useMemo(() => {
    const conflictsWithLongSelect = PG_LOCK_CONFLICTS[lockMode]['ACCESS SHARE'];
    const conflictsWithReads = PG_LOCK_CONFLICTS[lockMode]['ACCESS SHARE'];
    const conflictsWithWrites = PG_LOCK_CONFLICTS[lockMode]['ROW EXCLUSIVE'];

    const longQueryStart = 0;
    const longQueryEnd = longQueryDuration;

    const rawAcquireAt =
      conflictsWithLongSelect && longQueryEnd > DDL_ARRIVE_AT ? longQueryEnd : DDL_ARRIVE_AT;
    const rawWait = Math.max(0, rawAcquireAt - DDL_ARRIVE_AT);

    const abortedByTimeout = lockTimeoutEnabled && rawWait > lockTimeoutSec;
    const ddlWaitEnd = abortedByTimeout ? DDL_ARRIVE_AT + lockTimeoutSec : rawAcquireAt;
    const ddlExecStart = abortedByTimeout ? ddlWaitEnd : rawAcquireAt;
    const ddlExecEnd = abortedByTimeout
      ? ddlWaitEnd
      : Math.min(TOTAL_TIMELINE, rawAcquireAt + ddlExecDuration);

    const templates: {
      id: string;
      label: string;
      opType: 'SELECT' | 'INSERT' | 'UPDATE';
      lockMode: 'ACCESS SHARE' | 'ROW EXCLUSIVE';
      arriveAt: number;
      execDuration: number;
    }[] = [
      { id: 'q1', label: t.appQueryLabel('SELECT', 1), opType: 'SELECT', lockMode: 'ACCESS SHARE', arriveAt: 2.2, execDuration: 0.7 },
      { id: 'q2', label: t.appQueryLabel('INSERT', 1), opType: 'INSERT', lockMode: 'ROW EXCLUSIVE', arriveAt: 3.1, execDuration: 0.8 },
      { id: 'q3', label: t.appQueryLabel('SELECT', 2), opType: 'SELECT', lockMode: 'ACCESS SHARE', arriveAt: 4.4, execDuration: 0.7 },
      { id: 'q4', label: t.appQueryLabel('UPDATE', 1), opType: 'UPDATE', lockMode: 'ROW EXCLUSIVE', arriveAt: 5.5, execDuration: 0.9 },
      { id: 'q5', label: t.appQueryLabel('SELECT', 3), opType: 'SELECT', lockMode: 'ACCESS SHARE', arriveAt: 6.8, execDuration: 0.7 },
      { id: 'q6', label: t.appQueryLabel('INSERT', 2), opType: 'INSERT', lockMode: 'ROW EXCLUSIVE', arriveAt: 8.6, execDuration: 0.8 },
    ];

    const appLanes: AppLane[] = templates.map((q) => {
      const conflicts = PG_LOCK_CONFLICTS[lockMode][q.lockMode];
      const isDuringDdlWindow = q.arriveAt >= DDL_ARRIVE_AT && q.arriveAt < ddlExecEnd;
      if (conflicts && isDuringDdlWindow) {
        const startAt = ddlExecEnd;
        const waitDuration = Math.max(0, startAt - q.arriveAt);
        return {
          ...q,
          startAt,
          endAt: Math.min(TOTAL_TIMELINE, startAt + q.execDuration),
          waitDuration,
          blocked: waitDuration > 0.05,
        };
      }
      return {
        ...q,
        startAt: q.arriveAt,
        endAt: Math.min(TOTAL_TIMELINE, q.arriveAt + q.execDuration),
        waitDuration: 0,
        blocked: false,
      };
    });

    const blockingWindowSec =
      conflictsWithReads || conflictsWithWrites
        ? Math.max(0, ddlExecEnd - DDL_ARRIVE_AT)
        : 0;

    const impactedReadsPerSec = conflictsWithReads ? estimatedTraffic.readsPerSec : 0;
    const impactedWritesPerSec = conflictsWithWrites ? estimatedTraffic.writesPerSec : 0;
    const totalImpactedQueries = Math.round(
      (impactedReadsPerSec + impactedWritesPerSec) * blockingWindowSec
    );

    const maxQueryWaitSec = appLanes.reduce((acc, q) => Math.max(acc, q.waitDuration), 0);

    let outcome: 'safe' | 'timeout_protected' | 'write_outage' | 'full_outage' = 'safe';
    if (abortedByTimeout) {
      outcome = 'timeout_protected';
    } else if (conflictsWithReads && blockingWindowSec >= 1.5) {
      outcome = 'full_outage';
    } else if (conflictsWithWrites && blockingWindowSec >= 1.0) {
      outcome = 'write_outage';
    }

    return {
      conflictsWithReads,
      conflictsWithWrites,
      longQueryStart,
      longQueryEnd,
      ddlWaitEnd,
      ddlExecStart,
      ddlExecEnd,
      abortedByTimeout,
      appLanes,
      blockingWindowSec,
      totalImpactedQueries,
      maxQueryWaitSec,
      outcome,
    };
  }, [lockMode, longQueryDuration, ddlExecDuration, lockTimeoutEnabled, lockTimeoutSec, estimatedTraffic, t]);

  const toPercent = (sec: number) => `${Math.min(100, Math.max(0, (sec / TOTAL_TIMELINE) * 100))}%`;
  const widthPercent = (start: number, end: number) =>
    `${Math.max(0.6, ((Math.min(TOTAL_TIMELINE, end) - Math.max(0, start)) / TOTAL_TIMELINE) * 100)}%`;

  const timeTicks = [0, 3, 6, 9, 12, 15, 18];

  const ddlStatements = useMemo(
    () => statements.filter((s) => s.lockMode !== 'NONE' && s.lockMode !== 'RUNTIME_ERROR'),
    [statements]
  );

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
          {ddlStatements.length > 0 && (
            <div className="flex items-center gap-2">
              <label
                htmlFor="sim-stmt-picker"
                className="text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
              >
                {t.loadFromEditor}
              </label>
              <select
                id="sim-stmt-picker"
                defaultValue=""
                onChange={(e) => {
                  const st = ddlStatements.find((s) => String(s.index) === e.target.value);
                  if (!st) return;
                  setLockMode(mapToSimLock(st.lockMode));
                  if (st.table && snapshot.tables.some((tb) => tb.name === st.table)) {
                    setTableName(st.table);
                  }
                  setDdlExecDuration(
                    st.estimatedRewriteSec > 0 ? Math.min(8, Math.max(0.6, st.estimatedRewriteSec)) : 1.2
                  );
                  setLockTimeoutEnabled(st.hasLockTimeout);
                }}
                className="h-9 px-3 text-xs font-mono bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 max-w-[230px]"
              >
                <option value="" disabled>
                  {t.pickStatement}
                </option>
                {ddlStatements.map((s) => (
                  <option key={s.index} value={s.index}>
                    L{s.startLine}: {s.kind} ({s.table || '-'})
                  </option>
                ))}
              </select>
            </div>
          )}
          <UtilityControls
            locale={locale}
            onChangeLocale={onChangeLocale}
            darkMode={darkMode}
            onToggleDarkMode={onToggleDarkMode}
          />
        </div>
      </div>

      {/* Controls Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5 p-5 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="sim-lock-mode" className="text-xs font-medium text-slate-600 dark:text-slate-400">
            {t.lockModeLabel}
          </label>
          <select
            id="sim-lock-mode"
            value={lockMode}
            onChange={(e) => setLockMode(e.target.value as SimLockMode)}
            className="h-9 px-2.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
          >
            {SIM_LOCK_MODES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {LOCK_MODE_EXAMPLES_I18N[locale][lockMode]}
          </span>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="sim-table" className="text-xs font-medium text-slate-600 dark:text-slate-400">
            {t.targetTableLabel}
          </label>
          <select
            id="sim-table"
            value={tableName}
            onChange={(e) => setTableName(e.target.value)}
            className="h-9 px-2.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
          >
            {snapshot.tables.map((tb) => (
              <option key={tb.name} value={tb.name}>
                {tb.name} ({formatBytesBinary(tb.total_bytes)})
              </option>
            ))}
          </select>
          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {t.rowsAndTraffic(
              (activeTable?.live_rows || 0).toLocaleString(nLoc),
              estimatedTraffic.readsPerSec,
              estimatedTraffic.writesPerSec
            )}
          </span>
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="sim-long-query" className="font-medium text-slate-600 dark:text-slate-400">
              {t.longSelectDuration}
            </label>
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {longQueryDuration.toFixed(1)}s
            </span>
          </div>
          <input
            id="sim-long-query"
            type="range"
            min={0}
            max={12}
            step={0.5}
            value={longQueryDuration}
            onChange={(e) => setLongQueryDuration(Number(e.target.value))}
            className="w-full accent-blue-700"
          />
          <div className="flex items-center justify-between text-xs mt-1">
            <label htmlFor="sim-ddl-exec" className="font-medium text-slate-600 dark:text-slate-400">
              {t.ddlExecDuration}
            </label>
            <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
              {ddlExecDuration.toFixed(1)}s
            </span>
          </div>
          <input
            id="sim-ddl-exec"
            type="range"
            min={0.2}
            max={8}
            step={0.2}
            value={ddlExecDuration}
            onChange={(e) => setDdlExecDuration(Number(e.target.value))}
            className="w-full accent-blue-700"
          />
        </div>

        <div className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t.lockTimeoutGuard}
            </span>
            <button
              type="button"
              onClick={() => setLockTimeoutEnabled((v) => !v)}
              className={`px-3 py-1 text-xs font-medium rounded border transition-colors whitespace-nowrap ${
                lockTimeoutEnabled
                  ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : 'bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              {lockTimeoutEnabled ? c.active : c.off}
            </button>
          </div>
          <div className={lockTimeoutEnabled ? 'opacity-100' : 'opacity-45 pointer-events-none'}>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="text-slate-500 dark:text-slate-400">{t.timeoutLimit}</span>
              <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                {lockTimeoutSec.toFixed(1)}s
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={6}
              step={0.5}
              value={lockTimeoutSec}
              onChange={(e) => setLockTimeoutSec(Number(e.target.value))}
              className="w-full accent-emerald-600"
            />
          </div>
        </div>
      </div>

      {/* Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">{t.outcomeLabel}</div>
          <div className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold">
            {sim.outcome === 'full_outage' && (
              <>
                <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                <span className="text-red-700 dark:text-red-400">{t.outcomeFullOutage}</span>
              </>
            )}
            {sim.outcome === 'write_outage' && (
              <>
                <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="text-amber-700 dark:text-amber-400">{t.outcomeWriteOutage}</span>
              </>
            )}
            {sim.outcome === 'timeout_protected' && (
              <>
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-emerald-700 dark:text-emerald-400">{t.outcomeTimeoutProtected}</span>
              </>
            )}
            {sim.outcome === 'safe' && (
              <>
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-emerald-700 dark:text-emerald-400">{t.outcomeSafe}</span>
              </>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">{t.blockedQueriesLabel}</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span
              className={`text-2xl font-mono font-semibold tabular-nums ${
                sim.totalImpactedQueries > 1000
                  ? 'text-red-700 dark:text-red-400'
                  : sim.totalImpactedQueries > 0
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {sim.totalImpactedQueries.toLocaleString(nLoc)}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t.queriesUnit}</span>
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">{t.maxQueueWaitLabel}</div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {sim.maxQueryWaitSec.toFixed(1)}s
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{t.p100Latency}</span>
          </div>
        </div>

        <div className="px-5 py-3.5">
          <div className="text-xs text-slate-500 dark:text-slate-400">{t.affectedOpsLabel}</div>
          <div className="mt-1.5 text-sm font-mono font-medium text-slate-900 dark:text-slate-100">
            {sim.conflictsWithReads
              ? t.opsAll
              : sim.conflictsWithWrites
                ? t.opsWritesOnly
                : t.opsNone}
          </div>
        </div>
      </div>

      {/* Main Gantt Timeline */}
      <section className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (currentTime >= TOTAL_TIMELINE - 0.1) setCurrentTime(0);
                setIsPlaying((p) => !p);
              }}
              className="h-8 px-3 text-xs font-medium rounded bg-blue-700 hover:bg-blue-800 text-white transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? t.pause : t.play}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setCurrentTime(0);
              }}
              className="h-8 px-2.5 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{c.reset}</span>
            </button>
          </div>

          <div className="flex items-center gap-3 flex-1 max-w-md">
            <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
              t = {currentTime.toFixed(1)}s
            </span>
            <input
              type="range"
              aria-label="Timeline"
              min={0}
              max={TOTAL_TIMELINE}
              step={0.1}
              value={currentTime}
              onChange={(e) => {
                setIsPlaying(false);
                setCurrentTime(Number(e.target.value));
              }}
              className="w-full accent-blue-700"
            />
            <span className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
              {TOTAL_TIMELINE}s
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-2.5 rounded-xs bg-emerald-600 inline-block" />
              {t.legendRunning}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-2.5 rounded-xs bg-amber-500 inline-block" />
              {t.legendQueued}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3 h-2.5 rounded-xs bg-red-600 inline-block" />
              {t.legendHolding}
            </span>
          </div>
        </div>

        <div className="p-5 overflow-x-auto">
          <div className="min-w-[740px]">
            <div className="flex items-center mb-3">
              <div className="w-56 shrink-0 text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.laneHeader}
              </div>
              <div className="flex-1 relative h-5">
                {timeTicks.map((tick) => (
                  <span
                    key={tick}
                    style={{ left: toPercent(tick) }}
                    className="absolute -translate-x-1/2 text-[11px] font-mono tabular-nums text-slate-400 dark:text-slate-500"
                  >
                    {tick}s
                  </span>
                ))}
              </div>
            </div>

            <div className="relative divide-y divide-slate-100 dark:divide-slate-800/80 border-t border-b border-slate-200 dark:border-slate-800">
              <div
                aria-hidden="true"
                style={{ left: `calc(14rem + (100% - 14rem) * ${currentTime / TOTAL_TIMELINE})` }}
                className="pointer-events-none absolute top-0 bottom-0 w-px bg-blue-600 dark:bg-blue-400 z-20"
              />

              {/* Lane 1 */}
              <div className="flex items-center py-3">
                <div className="w-56 shrink-0 pr-4">
                  <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                    {t.longSelectLane}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    ACCESS SHARE
                  </div>
                </div>
                <div className="flex-1 relative h-8 bg-slate-50 dark:bg-slate-950/60 rounded">
                  {longQueryDuration > 0 && (
                    <div
                      style={{
                        left: toPercent(sim.longQueryStart),
                        width: widthPercent(
                          sim.longQueryStart,
                          Math.min(sim.longQueryEnd, currentTime)
                        ),
                        opacity: currentTime >= sim.longQueryStart ? 1 : 0.25,
                      }}
                      className="absolute top-1 bottom-1 rounded-xs bg-emerald-600/90 dark:bg-emerald-600 flex items-center px-2 overflow-hidden"
                    >
                      <span className="text-[11px] font-mono text-white whitespace-nowrap truncate">
                        SELECT ({longQueryDuration.toFixed(1)}s)
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Lane 2 */}
              <div className="flex items-center py-3 bg-slate-50/50 dark:bg-slate-800/20">
                <div className="w-56 shrink-0 pr-4">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {t.ddlLanePrefix} ({tableName})
                  </div>
                  <div className="text-[11px] font-mono text-red-700 dark:text-red-400 truncate">
                    {lockMode}
                  </div>
                </div>
                <div className="flex-1 relative h-8 bg-slate-100/80 dark:bg-slate-950 rounded">
                  {sim.ddlWaitEnd > DDL_ARRIVE_AT && (
                    <div
                      style={{
                        left: toPercent(DDL_ARRIVE_AT),
                        width: widthPercent(
                          DDL_ARRIVE_AT,
                          Math.min(sim.ddlWaitEnd, Math.max(DDL_ARRIVE_AT, currentTime))
                        ),
                        opacity: currentTime >= DDL_ARRIVE_AT ? 1 : 0.2,
                      }}
                      className="absolute top-1 bottom-1 rounded-xs bg-amber-500 flex items-center px-2 overflow-hidden"
                    >
                      <span className="text-[11px] font-mono font-medium text-slate-950 whitespace-nowrap truncate">
                        {t.queuedLabel((sim.ddlWaitEnd - DDL_ARRIVE_AT).toFixed(1))}
                      </span>
                    </div>
                  )}

                  {sim.abortedByTimeout && currentTime >= sim.ddlWaitEnd && (
                    <div
                      style={{ left: toPercent(sim.ddlWaitEnd) }}
                      className="absolute top-1 bottom-1 ml-1.5 flex items-center"
                    >
                      <span className="text-[11px] font-mono font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {t.abortedByTimeout}
                      </span>
                    </div>
                  )}

                  {!sim.abortedByTimeout && (
                    <div
                      style={{
                        left: toPercent(sim.ddlExecStart),
                        width: widthPercent(
                          sim.ddlExecStart,
                          Math.min(sim.ddlExecEnd, Math.max(sim.ddlExecStart, currentTime))
                        ),
                        opacity: currentTime >= sim.ddlExecStart ? 1 : 0.2,
                      }}
                      className={`absolute top-1 bottom-1 rounded-xs flex items-center px-2 overflow-hidden ${
                        lockMode === 'SHARE UPDATE EXCLUSIVE' ? 'bg-blue-600' : 'bg-red-600'
                      }`}
                    >
                      <span className="text-[11px] font-mono text-white whitespace-nowrap truncate">
                        {t.holdingLockLabel(ddlExecDuration.toFixed(1))}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* App Query Lanes */}
              {sim.appLanes.map((lane) => {
                const visibleWaitEnd = Math.min(lane.startAt, Math.max(lane.arriveAt, currentTime));
                const visibleRunEnd = Math.min(lane.endAt, Math.max(lane.startAt, currentTime));
                return (
                  <div key={lane.id} className="flex items-center py-2.5">
                    <div className="w-56 shrink-0 pr-4">
                      <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                        {lane.label}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {lane.lockMode} ·{' '}
                        {lane.blocked
                          ? t.waitedSuffix(lane.waitDuration.toFixed(1))
                          : t.noBlockSuffix}
                      </div>
                    </div>
                    <div className="flex-1 relative h-7 bg-slate-50 dark:bg-slate-950/60 rounded">
                      {lane.blocked && currentTime >= lane.arriveAt && (
                        <div
                          style={{
                            left: toPercent(lane.arriveAt),
                            width: widthPercent(lane.arriveAt, visibleWaitEnd),
                          }}
                          className="absolute top-1 bottom-1 rounded-xs bg-amber-400/90 dark:bg-amber-500/85 flex items-center px-1.5 overflow-hidden"
                        >
                          <span className="text-[10px] font-mono font-medium text-slate-950 whitespace-nowrap truncate">
                            {t.blockedBadge}
                          </span>
                        </div>
                      )}
                      {currentTime >= lane.startAt && (
                        <div
                          style={{
                            left: toPercent(lane.startAt),
                            width: widthPercent(lane.startAt, visibleRunEnd),
                          }}
                          className="absolute top-1 bottom-1 rounded-xs bg-emerald-600/85 flex items-center px-1.5 overflow-hidden"
                        >
                          <span className="text-[10px] font-mono text-white whitespace-nowrap">
                            OK
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
