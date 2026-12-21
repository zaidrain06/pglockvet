import { useEffect, useMemo, useState } from 'react';
import { checkMigration } from './engine/analyzer';
import { DEFAULT_SNAPSHOT, MIGRATION_PRESETS } from './engine/presets';
import {
  AnalyzedStatement,
  MigrationPreset,
  RuleDefinition,
  Snapshot,
} from './engine/types';
import { initPglockvetWasm } from './engine/wasmBridge';
import { Locale, TRANSLATIONS } from './i18n/translations';
import { RULE_TEXTS_I18N } from './i18n/domainCopy';
import { PlaygroundView } from './components/PlaygroundView';
import { LockSimulator } from './components/LockSimulator';
import { CatalogManager } from './components/CatalogManager';
import { RulesExplorer } from './components/RulesExplorer';
import { ExportModal } from './components/ExportModal';

type ActiveView = 'playground' | 'simulator' | 'catalog' | 'rules';

const STORAGE_SNAPSHOT_KEY = 'pglockvet_snapshot_v2';
const STORAGE_THEME_KEY = 'pglockvet_theme_v1';
const STORAGE_LANG_KEY = 'pglockvet_lang_v1';

function readInitialLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_LANG_KEY);
    if (saved === 'tr' || saved === 'en' || saved === 'ru') {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  if (typeof navigator !== 'undefined') {
    const lang = (navigator.language || '').toLowerCase();
    if (lang.startsWith('tr')) return 'tr';
    if (lang.startsWith('ru')) return 'ru';
  }
  return 'en';
}

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('playground');
  const [locale, setLocale] = useState<Locale>(readInitialLocale);
  const [activePresetId, setActivePresetId] = useState<string>(MIGRATION_PRESETS[0].id);
  const [filename, setFilename] = useState<string>(MIGRATION_PRESETS[0].filename);
  const [sql, setSql] = useState<string>(MIGRATION_PRESETS[0].sql);
  const [catalogEnabled, setCatalogEnabled] = useState<boolean>(true);
  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [simulatedStatement, setSimulatedStatement] = useState<AnalyzedStatement | null>(null);
  const [wasmReadyTick, setWasmReadyTick] = useState<number>(0);

  const [snapshot, setSnapshot] = useState<Snapshot>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SNAPSHOT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Snapshot;
        if (
          Array.isArray(parsed.tables) &&
          Array.isArray(parsed.indexes) &&
          Array.isArray(parsed.foreign_keys) &&
          Array.isArray(parsed.sequences)
        ) {
          return parsed;
        }
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_SNAPSHOT;
  });

  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  // Auto-detect public/pglockvet.wasm at boot
  useEffect(() => {
    let active = true;
    initPglockvetWasm().then((res) => {
      if (active && res.status === 'ready') {
        setWasmReadyTick((t) => t + 1);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage errors
    }
  }, [darkMode]);

  useEffect(() => {
    document.documentElement.lang = locale;
    try {
      localStorage.setItem(STORAGE_LANG_KEY, locale);
    } catch {
      // ignore storage errors
    }
  }, [locale]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SNAPSHOT_KEY, JSON.stringify(snapshot));
    } catch {
      // ignore storage errors
    }
  }, [snapshot]);

  const analysis = useMemo(
    () => {
      void wasmReadyTick;
      return checkMigration(filename, sql, catalogEnabled ? snapshot : null, locale);
    },
    [filename, sql, catalogEnabled, snapshot, wasmReadyTick, locale]
  );

  const handleSelectPreset = (preset: MigrationPreset) => {
    setActivePresetId(preset.id);
    setFilename(preset.filename);
    setSql(preset.sql);
  };

  const handleChangeSql = (nextSql: string) => {
    setSql(nextSql);
    const matching = MIGRATION_PRESETS.find((p) => p.sql === nextSql);
    setActivePresetId(matching ? matching.id : 'custom');
  };

  const handleSimulateStatement = (stmt: AnalyzedStatement) => {
    setSimulatedStatement(stmt);
    setActiveView('simulator');
  };

  const handleLoadRuleExample = (rule: RuleDefinition) => {
    const localizedName = RULE_TEXTS_I18N[locale][rule.id]?.name ?? rule.name;
    setSql(`-- ${rule.id}: ${localizedName}\n${rule.badExample}`);
    setFilename(`test_${rule.id.toLowerCase()}.sql`);
    setActivePresetId('custom');
    setActiveView('playground');
  };

  const t = TRANSLATIONS[locale];
  const toggleDarkMode = () => setDarkMode((d) => !d);

  const navItems: { id: ActiveView; label: string }[] = [
    { id: 'playground', label: t.nav.playground },
    { id: 'simulator', label: t.nav.simulator },
    { id: 'catalog', label: t.nav.catalog },
    { id: 'rules', label: t.nav.rules },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-950/95 backdrop-blur-xs border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveView('playground')}
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 font-mono"
          >
            pglockvet
          </button>

          <nav aria-label="Main navigation" className="flex items-center gap-5 sm:gap-7 overflow-x-auto">
            {navItems.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`h-14 text-sm font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    isActive
                      ? 'border-blue-700 dark:border-blue-400 text-slate-900 dark:text-white'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setExportOpen(true)}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {t.nav.exportCta}
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 py-6">
        {activeView === 'playground' && (
          <PlaygroundView
            locale={locale}
            onChangeLocale={setLocale}
            sql={sql}
            onChangeSql={handleChangeSql}
            filename={filename}
            onChangeFilename={setFilename}
            catalogEnabled={catalogEnabled}
            onToggleCatalog={() => setCatalogEnabled((v) => !v)}
            activePresetId={activePresetId}
            onSelectPreset={handleSelectPreset}
            analysis={analysis}
            onSimulateStatement={handleSimulateStatement}
            darkMode={darkMode}
            onToggleDarkMode={toggleDarkMode}
          />
        )}

        {activeView === 'simulator' && (
          <LockSimulator
            locale={locale}
            onChangeLocale={setLocale}
            darkMode={darkMode}
            onToggleDarkMode={toggleDarkMode}
            statements={analysis.statements}
            selectedStatement={simulatedStatement}
            snapshot={snapshot}
          />
        )}

        {activeView === 'catalog' && (
          <CatalogManager
            locale={locale}
            onChangeLocale={setLocale}
            darkMode={darkMode}
            onToggleDarkMode={toggleDarkMode}
            snapshot={snapshot}
            onChangeSnapshot={setSnapshot}
            catalogEnabled={catalogEnabled}
            onToggleCatalog={() => setCatalogEnabled((v) => !v)}
          />
        )}

        {activeView === 'rules' && (
          <RulesExplorer
            locale={locale}
            onChangeLocale={setLocale}
            darkMode={darkMode}
            onToggleDarkMode={toggleDarkMode}
            onLoadRuleExample={handleLoadRuleExample}
            onOpenCatalogAudit={() => setActiveView('catalog')}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
          <span>{t.footer}</span>
          <a
            href="https://github.com/zaidrain06/pglockvet"
            target="_blank"
            rel="noreferrer"
            className="hover:text-slate-900 dark:hover:text-slate-200 transition-colors"
          >
            github.com/zaidrain06/pglockvet
          </a>
        </div>
      </footer>

      <ExportModal
        locale={locale}
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        analysis={analysis}
        catalogEnabled={catalogEnabled}
      />
    </div>
  );
}
