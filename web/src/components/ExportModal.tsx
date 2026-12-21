import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, X } from 'lucide-react';
import { AnalysisResult } from '../engine/types';
import {
  generateGithubAnnotations,
  generatePrMarkdown,
  generateSarifReport,
} from '../engine/analyzer';
import { GO_WASM_MAIN_SOURCE } from '../engine/wasmBridge';
import { Locale, TRANSLATIONS } from '../i18n/translations';

interface ExportModalProps {
  locale: Locale;
  open: boolean;
  onClose: () => void;
  analysis: AnalysisResult;
  catalogEnabled: boolean;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  locale,
  open,
  onClose,
  analysis,
  catalogEnabled,
}) => {
  const t = TRANSLATIONS[locale].exportModal;
  const c = TRANSLATIONS[locale].common;

  const [tab, setTab] = useState<'wasm' | 'pr' | 'sarif' | 'github' | 'cli'>('wasm');
  const [copied, setCopied] = useState(false);

  const prMarkdown = useMemo(
    () => generatePrMarkdown(analysis.findings, analysis.safeMigrationSql, analysis.filename, locale),
    [analysis, locale]
  );
  const sarifJson = useMemo(
    () => generateSarifReport(analysis.findings, analysis.filename),
    [analysis]
  );
  const githubAnnotations = useMemo(
    () => generateGithubAnnotations(analysis.findings, analysis.filename, locale),
    [analysis, locale]
  );

  const cliCommand = useMemo(() => {
    const catFlag = catalogEnabled ? '--catalog catalog.json ' : '';
    const comments =
      locale === 'en'
        ? {
            s1: '# 1. Install pglockvet',
            s2: '# 2. Check migrations (PG001–PG011)',
            s3: '# 3. Live catalog snapshot & health audit (CAT001–CAT006)',
            s4: '# 4. Build Pure Go -> WebAssembly (Single Source of Truth)',
          }
        : locale === 'ru'
          ? {
              s1: '# 1. Установка pglockvet',
              s2: '# 2. Проверка миграций (PG001–PG011)',
              s3: '# 3. Снимок каталога и аудит здоровья (CAT001–CAT006)',
              s4: '# 4. Сборка Pure Go -> WebAssembly (Single Source of Truth)',
            }
          : {
              s1: '# 1. pglockvet kurulumu',
              s2: '# 2. Migration kontrolü (PG001–PG011)',
              s3: '# 3. Canlı katalog snapshot & sağlık denetimi (CAT001–CAT006)',
              s4: '# 4. Pure Go -> WebAssembly derleme (Single Source of Truth)',
            };
    return [
      comments.s1,
      'go install github.com/zaidrain06/pglockvet/cmd/pglockvet@latest',
      '',
      comments.s2,
      `pglockvet check ${catFlag}--format sarif ./migrations`,
      '',
      comments.s3,
      'pglockvet audit --db "$DATABASE_URL" --min-unused-mb 16',
      '',
      comments.s4,
      'GOOS=js GOARCH=wasm go build -ldflags="-s -w" -o web/public/pglockvet.wasm ./cmd/pglockvet-wasm',
      'cp "$(go env GOROOT)/lib/wasm/wasm_exec.js" web/public/wasm_exec.js 2>/dev/null || cp "$(go env GOROOT)/misc/wasm/wasm_exec.js" web/public/wasm_exec.js',
    ].join('\n');
  }, [catalogEnabled, locale]);

  if (!open) return null;

  const activeContent =
    tab === 'wasm'
      ? GO_WASM_MAIN_SOURCE
      : tab === 'pr'
        ? prMarkdown
        : tab === 'sarif'
          ? sarifJson
          : tab === 'github'
            ? githubAnnotations
            : cliCommand;

  const activeFilename =
    tab === 'wasm'
      ? 'main.go'
      : tab === 'pr'
        ? 'pglockvet-pr-report.md'
        : tab === 'sarif'
          ? 'pglockvet.sarif'
          : tab === 'github'
            ? 'github-annotations.txt'
            : 'pglockvet-cli.sh';

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activeContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const blob = new Blob([activeContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFilename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden shadow-xl">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 id="export-modal-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={c.close}
            className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 pt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md overflow-x-auto">
            {(
              [
                ['wasm', 'cmd/pglockvet-wasm/main.go'],
                ['pr', t.tabPr],
                ['sarif', t.tabSarif],
                ['github', t.tabGithub],
                ['cli', t.tabCli],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  tab === id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              className="h-8 px-3 text-xs font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? c.copied : c.copy}</span>
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="h-8 px-3 text-xs font-medium rounded bg-blue-700 hover:bg-blue-800 text-white transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{c.download}</span>
            </button>
          </div>
        </div>

        <div className="p-5">
          {tab === 'wasm' && (
            <p className="text-xs text-slate-600 dark:text-slate-400 mb-2.5">
              <code className="font-mono text-slate-900 dark:text-slate-200">
                GOOS=js GOARCH=wasm go build -o public/pglockvet.wasm ./cmd/pglockvet-wasm
              </code>{' '}
              — {t.wasmNote}
            </p>
          )}
          <pre className="h-[360px] p-4 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-mono leading-5 text-slate-800 dark:text-slate-200 overflow-auto">
            {activeContent}
          </pre>
        </div>
      </div>
    </div>
  );
};
