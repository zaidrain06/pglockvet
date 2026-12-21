import React from 'react';
import { Globe, Moon, Sun } from 'lucide-react';
import { LOCALES, Locale, TRANSLATIONS } from '../i18n/translations';

interface UtilityControlsProps {
  locale: Locale;
  onChangeLocale: (next: Locale) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export const UtilityControls: React.FC<UtilityControlsProps> = ({
  locale,
  onChangeLocale,
  darkMode,
  onToggleDarkMode,
}) => {
  const t = TRANSLATIONS[locale].common;

  return (
    <div className="flex items-center gap-2 shrink-0">
      <div
        role="group"
        aria-label={t.languageLabel}
        className="inline-flex items-center h-9 p-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
      >
        <Globe className="w-3.5 h-3.5 text-slate-400 ml-2 mr-1 shrink-0" aria-hidden="true" />
        {LOCALES.map((item) => {
          const active = locale === item.code;
          return (
            <button
              key={item.code}
              type="button"
              title={item.name}
              aria-pressed={active}
              onClick={() => onChangeLocale(item.code)}
              className={`h-7 px-2 text-xs font-mono font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onToggleDarkMode}
        aria-label={darkMode ? t.themeToLight : t.themeToDark}
        className="h-9 w-9 flex items-center justify-center rounded-md bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors shrink-0"
      >
        {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      </button>
    </div>
  );
};
