import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';
import {
  LOCK_MODES_ORDER,
  PG_LOCK_CONFLICTS,
  RULE_CATALOG,
} from '../engine/presets';
import { LockMode, RuleDefinition } from '../engine/types';
import { Locale, TRANSLATIONS } from '../i18n/translations';
import { LOCK_MODE_EXAMPLES_I18N, RULE_TEXTS_I18N } from '../i18n/domainCopy';
import { UtilityControls } from './UtilityControls';

interface RulesExplorerProps {
  locale: Locale;
  onChangeLocale: (l: Locale) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onLoadRuleExample: (rule: RuleDefinition) => void;
  onOpenCatalogAudit: () => void;
}

export const RulesExplorer: React.FC<RulesExplorerProps> = ({
  locale,
  onChangeLocale,
  darkMode,
  onToggleDarkMode,
  onLoadRuleExample,
  onOpenCatalogAudit,
}) => {
  const t = TRANSLATIONS[locale].rules;
  const ruleTexts = RULE_TEXTS_I18N[locale];
  const lockExamples = LOCK_MODE_EXAMPLES_I18N[locale];

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'migration' | 'catalog'>('all');
  const [selectedLock, setSelectedLock] =
    useState<Exclude<LockMode, 'NONE' | 'RUNTIME_ERROR'>>('ACCESS EXCLUSIVE');

  const filteredRules = useMemo(() => {
    const q = query.trim().toLowerCase();
    return RULE_CATALOG.filter((r) => {
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (!q) return true;
      const localized = ruleTexts[r.id];
      return (
        r.id.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        (localized?.name.toLowerCase().includes(q) ?? false) ||
        (localized?.whyDangerous.toLowerCase().includes(q) ?? false) ||
        r.summary.toLowerCase().includes(q) ||
        r.lockMode.toLowerCase().includes(q)
      );
    });
  }, [query, categoryFilter, ruleTexts]);

  return (
    <div className="flex flex-col gap-10">
      <section className="flex flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              {t.title}
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              {t.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded-md">
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  categoryFilter === 'all'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {t.filterAll}
              </button>
              <button
                type="button"
                onClick={() => setCategoryFilter('migration')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  categoryFilter === 'migration'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                PG001–PG011 (11)
              </button>
              <button
                type="button"
                onClick={() => setCategoryFilter('catalog')}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  categoryFilter === 'catalog'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                CAT001–CAT006 (6)
              </button>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full h-9 pl-9 pr-3 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <UtilityControls
              locale={locale}
              onChangeLocale={onChangeLocale}
              darkMode={darkMode}
              onToggleDarkMode={onToggleDarkMode}
            />
          </div>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800">
          {filteredRules.map((rule) => {
            const localized = ruleTexts[rule.id];
            return (
              <article key={rule.id} className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{rule.id}</span>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                    <span
                      className={
                        rule.defaultSeverity === 'CRITICAL'
                          ? 'text-red-700 dark:text-red-400 font-semibold'
                          : rule.defaultSeverity === 'HIGH'
                            ? 'text-amber-700 dark:text-amber-400 font-semibold'
                            : rule.defaultSeverity === 'MEDIUM'
                              ? 'text-blue-700 dark:text-blue-400 font-medium'
                              : 'text-slate-600 dark:text-slate-400 font-medium'
                      }
                    >
                      {rule.defaultSeverity}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                    <span className="text-slate-600 dark:text-slate-400">{rule.lockMode}</span>
                    <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                    <span className="text-slate-500 dark:text-slate-400 font-sans">
                      {rule.category === 'migration' ? 'pglockvet check' : 'pglockvet audit'}
                    </span>
                  </div>

                  {rule.category === 'migration' ? (
                    <button
                      type="button"
                      onClick={() => onLoadRuleExample(rule)}
                      className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>{t.tryInPlayground}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenCatalogAudit}
                      className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <span>{t.viewInAudit}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <h2 className="mt-2 text-base font-semibold text-slate-900 dark:text-slate-100">
                  {localized?.name ?? rule.name}
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {localized?.whyDangerous ?? rule.whyDangerous}
                </p>

                <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="p-3.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] font-medium text-red-700 dark:text-red-400 mb-1.5">
                      {t.riskyExample}
                    </div>
                    <pre className="text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto leading-5">
                      {rule.badExample}
                    </pre>
                  </div>
                  <div className="p-3.5 rounded bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 mb-1.5">
                      {t.safeAlternative}
                    </div>
                    <pre className="text-xs font-mono text-slate-800 dark:text-slate-200 overflow-x-auto leading-5">
                      {rule.goodExample}
                    </pre>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Interactive 8x8 Lock Conflict Matrix */}
      <section className="flex flex-col gap-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {t.matrixTitle}
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {t.matrixSubtitle}
          </p>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 font-medium min-w-[200px]">{t.matrixColRequested}</th>
                {LOCK_MODES_ORDER.map((col) => (
                  <th
                    key={col}
                    className="py-3 px-2 font-mono text-[10px] font-medium text-center whitespace-nowrap"
                  >
                    {col
                      .split(' ')
                      .map((w) => w[0])
                      .join('')}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {LOCK_MODES_ORDER.map((rowMode) => {
                const isSelected = selectedLock === rowMode;
                return (
                  <tr
                    key={rowMode}
                    onClick={() => setSelectedLock(rowMode)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-blue-50/70 dark:bg-blue-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-mono font-medium text-slate-900 dark:text-slate-100">
                        {rowMode}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {lockExamples[rowMode]}
                      </div>
                    </td>
                    {LOCK_MODES_ORDER.map((colMode) => {
                      const conflicts = PG_LOCK_CONFLICTS[rowMode][colMode];
                      return (
                        <td
                          key={colMode}
                          title={`${rowMode} vs ${colMode}: ${conflicts ? t.conflictYes : 'OK'}`}
                          className="py-2.5 px-2 text-center font-mono"
                        >
                          {conflicts ? (
                            <span className="text-red-700 dark:text-red-400 font-semibold">
                              {t.conflictYes}
                            </span>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-600">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-2">
          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
            {selectedLock}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {t.examplesLabel} {lockExamples[selectedLock]}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {t.conflictsCountLabel}{' '}
            <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {LOCK_MODES_ORDER.filter((m) => PG_LOCK_CONFLICTS[selectedLock][m]).length} / 8
            </strong>
          </span>
        </div>
      </section>
    </div>
  );
};
