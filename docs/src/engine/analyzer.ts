import {
  AnalysisResult,
  AnalyzedStatement,
  Finding,
  LockMode,
  Severity,
  Snapshot,
  TableStats,
} from './types';
import { isWasmReady, runWasmAnalyze } from './wasmBridge';
import { Locale } from '../i18n/translations';

interface RawStatement {
  sql: string;
  startLine: number;
  endLine: number;
  leadingComments: string[];
}

const LOCK_RANK: Record<string, number> = {
  NONE: 0,
  'ACCESS SHARE': 1,
  'ROW SHARE': 2,
  'ROW EXCLUSIVE': 3,
  'SHARE UPDATE EXCLUSIVE': 4,
  SHARE: 5,
  'SHARE ROW EXCLUSIVE': 6,
  EXCLUSIVE: 7,
  'ACCESS EXCLUSIVE': 8,
  RUNTIME_ERROR: 9,
};

// Exact pglockvet Go catalog thresholds
export const HOT_LIVE_ROWS = 1_000_000;
export const HOT_TOTAL_BYTES = 536_870_912; // 512 MiB
export const TINY_LIVE_ROWS = 1_000;
export const TINY_TOTAL_BYTES = 1_048_576; // 1 MiB

function numLocale(locale: Locale): string {
  return locale === 'ru' ? 'ru-RU' : locale === 'en' ? 'en-US' : 'tr-TR';
}

export function formatBytesBinary(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GiB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KiB`;
  return `${bytes} B`;
}

export function isDownMigrationFilename(filename: string, locale: Locale = 'tr'): string | null {
  const base = filename.trim().split('/').pop() || filename.trim();
  if (/\.down\.sql$/i.test(base)) {
    if (locale === 'en') return `Rollback file (*.down.sql) skipped by default: ${base}`;
    if (locale === 'ru') return `Файл отката (*.down.sql) пропущен по умолчанию: ${base}`;
    return `Rollback dosyası (*.down.sql) varsayılan olarak atlandı: ${base}`;
  }
  if (/^U\d+__.*\.sql$/i.test(base)) {
    if (locale === 'en') return `Flyway undo file (U*__*.sql) skipped by default: ${base}`;
    if (locale === 'ru') return `Файл отката Flyway (U*__*.sql) пропущен по умолчанию: ${base}`;
    return `Flyway undo dosyası (U*__*.sql) varsayılan olarak atlandı: ${base}`;
  }
  return null;
}

function normalizeTableName(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/["`]/g, '')
    .replace(/^only\s+/i, '')
    .trim()
    .toLowerCase();
  const parts = cleaned.split('.');
  return parts[parts.length - 1] || undefined;
}

function splitSqlStatements(source: string): RawStatement[] {
  const statements: RawStatement[] = [];
  let current = '';
  let currentStartLine = 1;
  let line = 1;
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;
  let dollarTag: string | null = null;
  let hasCodeInCurrent = false;
  let pendingComments: string[] = [];
  let lineCommentBuf = '';
  let skipDownSection = false;

  const len = source.length;
  for (let i = 0; i < len; i++) {
    const ch = source[i];
    const next = i + 1 < len ? source[i + 1] : '';

    if (ch === '\n') {
      if (inLineComment) {
        inLineComment = false;
        const trimmedComment = lineCommentBuf.trim();
        if (
          /^--\s*\+goose\s+Down\b/i.test(trimmedComment) ||
          /^--\s*migrate:down\b/i.test(trimmedComment)
        ) {
          skipDownSection = true;
        } else if (
          /^--\s*\+goose\s+Up\b/i.test(trimmedComment) ||
          /^--\s*migrate:up\b/i.test(trimmedComment)
        ) {
          skipDownSection = false;
        }
        if (!hasCodeInCurrent && !skipDownSection) {
          pendingComments.push(trimmedComment);
        }
        lineCommentBuf = '';
      }
      if (!skipDownSection && hasCodeInCurrent) {
        current += ch;
      }
      line++;
      continue;
    }

    if (inLineComment) {
      lineCommentBuf += ch;
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i++;
      }
      continue;
    }

    if (dollarTag !== null) {
      if (!skipDownSection) current += ch;
      if (ch === '$' && source.startsWith(dollarTag, i)) {
        for (let k = 1; k < dollarTag.length; k++) {
          if (!skipDownSection) current += source[i + k];
        }
        i += dollarTag.length - 1;
        dollarTag = null;
      }
      continue;
    }

    if (inSingle) {
      if (!skipDownSection) current += ch;
      if (ch === "'" && next === "'") {
        if (!skipDownSection) current += next;
        i++;
      } else if (ch === "'") {
        inSingle = false;
      }
      continue;
    }

    if (inDouble) {
      if (!skipDownSection) current += ch;
      if (ch === '"' && next === '"') {
        if (!skipDownSection) current += next;
        i++;
      } else if (ch === '"') {
        inDouble = false;
      }
      continue;
    }

    if (ch === '-' && next === '-') {
      inLineComment = true;
      lineCommentBuf = '--';
      i++;
      continue;
    }

    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i++;
      continue;
    }

    if (skipDownSection) continue;

    if (ch === "'") {
      if (!hasCodeInCurrent) {
        hasCodeInCurrent = true;
        currentStartLine = line;
      }
      inSingle = true;
      current += ch;
      continue;
    }

    if (ch === '"') {
      if (!hasCodeInCurrent) {
        hasCodeInCurrent = true;
        currentStartLine = line;
      }
      inDouble = true;
      current += ch;
      continue;
    }

    if (ch === '$') {
      const match = source.slice(i).match(/^\$[A-Za-z_0-9]*\$/);
      if (match) {
        if (!hasCodeInCurrent) {
          hasCodeInCurrent = true;
          currentStartLine = line;
        }
        dollarTag = match[0];
        current += dollarTag;
        i += dollarTag.length - 1;
        continue;
      }
    }

    if (ch === ';') {
      const trimmed = current.trim();
      if (trimmed.length > 0) {
        statements.push({
          sql: trimmed,
          startLine: currentStartLine,
          endLine: line,
          leadingComments: pendingComments,
        });
      }
      current = '';
      hasCodeInCurrent = false;
      pendingComments = [];
      continue;
    }

    if (!hasCodeInCurrent && !/\s/.test(ch)) {
      hasCodeInCurrent = true;
      currentStartLine = line;
    }

    if (hasCodeInCurrent) {
      current += ch;
    }
  }

  const tail = current.trim();
  if (tail.length > 0 && !skipDownSection) {
    statements.push({
      sql: tail,
      startLine: currentStartLine,
      endLine: line,
      leadingComments: pendingComments,
    });
  }

  return statements;
}

// Exact Go inline suppression format: -- pglockvet-ignore: PG001, PG003
function parseIgnoreDirectives(comments: string[]): Set<string> {
  const ignored = new Set<string>();
  for (const c of comments) {
    const m = c.match(/pglockvet-ignore:\s*([A-Za-z0-9_,\s]+)/i);
    if (m) {
      for (const token of m[1].split(/[,\s]+/)) {
        const rule = token.trim().toUpperCase();
        if (rule) ignored.add(rule);
      }
    }
  }
  return ignored;
}

function findTableStats(snap: Snapshot | null, table?: string): TableStats | undefined {
  if (!snap || !table) return undefined;
  return snap.tables.find((t) => t.name.toLowerCase() === table.toLowerCase());
}

export function isHotTable(t?: TableStats): boolean {
  if (!t) return false;
  return t.live_rows >= HOT_LIVE_ROWS || t.total_bytes >= HOT_TOTAL_BYTES;
}

export function isTinyTable(t?: TableStats): boolean {
  if (!t) return false;
  return t.live_rows < TINY_LIVE_ROWS && t.total_bytes < TINY_TOTAL_BYTES;
}

function estimateRewriteSeconds(t?: TableStats): number {
  if (!t) return 4.5;
  const gib = t.total_bytes / (1024 * 1024 * 1024);
  return Math.max(0.3, Number((gib * 2.4).toFixed(1)));
}

function calibrateWithCatalog(
  ruleId: string,
  baseSeverity: Severity,
  stats: TableStats | undefined,
  locale: Locale
): { severity: Severity; catalog_note?: string } {
  if (!stats) return { severity: baseSeverity };
  const rowsStr = stats.live_rows.toLocaleString(numLocale(locale));
  const sizeStr = formatBytesBinary(stats.total_bytes);

  if (isHotTable(stats)) {
    const escalated = baseSeverity === 'HIGH' || ruleId === 'PG003';
    const note =
      locale === 'en'
        ? escalated
          ? `Hot table (${stats.name}: ${rowsStr} rows, ${sizeStr}) — escalated ${baseSeverity} -> CRITICAL.`
          : `Hot table (${stats.name}: ${rowsStr} rows, ${sizeStr}).`
        : locale === 'ru'
          ? escalated
            ? `Горячая таблица (${stats.name}: ${rowsStr} строк, ${sizeStr}) — повышено ${baseSeverity} -> CRITICAL.`
            : `Горячая таблица (${stats.name}: ${rowsStr} строк, ${sizeStr}).`
          : escalated
            ? `Sıcak tablo (${stats.name}: ${rowsStr} satır, ${sizeStr}) — önem seviyesi ${baseSeverity} -> CRITICAL yükseltildi.`
            : `Sıcak tablo (${stats.name}: ${rowsStr} satır, ${sizeStr}).`;
    return {
      severity: escalated ? 'CRITICAL' : baseSeverity,
      catalog_note: note,
    };
  }

  if (isTinyTable(stats) && (ruleId === 'PG003' || ruleId === 'PG005' || ruleId === 'PG006')) {
    const note =
      locale === 'en'
        ? `Tiny table (${stats.name}: ${rowsStr} rows, ${sizeStr}) — downgraded ${baseSeverity} -> INFO.`
        : locale === 'ru'
          ? `Маленькая таблица (${stats.name}: ${rowsStr} строк, ${sizeStr}) — снижено ${baseSeverity} -> INFO.`
          : `Küçük tablo (${stats.name}: ${rowsStr} satır, ${sizeStr}) — önem seviyesi ${baseSeverity} -> INFO düşürüldü.`;
    return {
      severity: 'INFO',
      catalog_note: note,
    };
  }

  return { severity: baseSeverity };
}

function normalizeColList(raw: string): string[] {
  return raw
    .split(',')
    .map((c) => c.trim().replace(/["`]/g, '').split(/\s+/)[0].toLowerCase())
    .filter(Boolean);
}

function hasLeadingIndexMatch(indexCols: string[], targetCols: string[]): boolean {
  if (targetCols.length === 0 || indexCols.length < targetCols.length) return false;
  for (let i = 0; i < targetCols.length; i++) {
    if (indexCols[i].toLowerCase() !== targetCols[i].toLowerCase()) return false;
  }
  return true;
}

function pickMsg(locale: Locale, tr: string, en: string, ru: string): string {
  return locale === 'en' ? en : locale === 'ru' ? ru : tr;
}

export function checkMigration(
  filename: string,
  sqlText: string,
  snap: Snapshot | null,
  locale: Locale = 'tr'
): AnalysisResult {
  const skippedReason = isDownMigrationFilename(filename, locale);
  const wasmResult = isWasmReady()
    ? runWasmAnalyze(sqlText, snap, { mode: 'check', filename })
    : null;

  const rawStatements = skippedReason ? [] : splitSqlStatements(sqlText);
  const createdTables = new Set<string>();
  const migrationIndexes = new Map<string, string[][]>();
  const validatedNotNullCols = new Set<string>();
  const validatedCheckConstraints = new Set<string>();

  for (const raw of rawStatements) {
    const idxMatch = raw.sql.match(
      /^CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?(?:\S+\s+)?ON\s+(?:ONLY\s+)?([^\s(]+)\s*(?:USING\s+\w+\s*)?\(([^)]+)\)/i
    );
    if (idxMatch) {
      const tbl = normalizeTableName(idxMatch[1]);
      if (tbl) {
        const list = migrationIndexes.get(tbl) || [];
        list.push(normalizeColList(idxMatch[2]));
        migrationIndexes.set(tbl, list);
      }
    }
  }

  let inTransaction = false;
  let hasLockTimeout = false;
  let lockTimeoutValue: string | undefined;
  let suppressedCount = 0;
  let exemptCount = 0;

  const statements: AnalyzedStatement[] = [];
  const tsFindings: Finding[] = [];
  const safeRewrites: string[] = [];

  const pendingNotNullChecks = new Map<string, { table: string; col: string }>();
  const pendingPartitionChecks = new Map<string, string>();

  rawStatements.forEach((raw, idx) => {
    const compact = raw.sql.replace(/\s+/g, ' ').trim();
    const ignores = parseIgnoreDirectives(raw.leadingComments);

    let kind = 'SQL';
    let table: string | undefined;
    let lockMode: LockMode = 'NONE';
    let createdInSameMigration = false;
    let estimatedRewriteSec = 0;
    const stmtFindings: Finding[] = [];

    const pushFinding = (f: Finding) => {
      if (ignores.has(f.rule_id) || ignores.has('ALL')) {
        suppressedCount++;
        return;
      }
      stmtFindings.push(f);
      tsFindings.push(f);
    };

    if (/^(BEGIN|START\s+TRANSACTION)\b/i.test(compact)) {
      kind = 'BEGIN';
      inTransaction = true;
    } else if (/^(COMMIT|END|ROLLBACK)\b/i.test(compact)) {
      kind = compact.split(/\s+/)[0].toUpperCase();
      inTransaction = false;
    } else if (/^SET\s+(?:LOCAL\s+)?lock_timeout\s*(?:=|TO)\s*([^\s;]+)/i.test(compact)) {
      kind = 'SET lock_timeout';
      const m = compact.match(/lock_timeout\s*(?:=|TO)\s*(['"]?[^'";]+['"]?)/i);
      const val = m ? m[1].replace(/['"]/g, '').trim() : '0';
      if (val !== '0' && val !== '0ms' && val !== '0s') {
        hasLockTimeout = true;
        lockTimeoutValue = val;
      } else {
        hasLockTimeout = false;
        lockTimeoutValue = undefined;
      }
      safeRewrites.push(raw.sql + ';');
    } else if (/^RESET\s+(?:lock_timeout|ALL)\b/i.test(compact)) {
      kind = 'RESET';
      hasLockTimeout = false;
      lockTimeoutValue = undefined;
      safeRewrites.push(raw.sql + ';');
    } else if (/^SET\s+/i.test(compact)) {
      kind = 'SET';
      safeRewrites.push(raw.sql + ';');
    } else if (/^CREATE\s+(?:TEMP(?:ORARY)?\s+|UNLOGGED\s+)?TABLE\b/i.test(compact)) {
      kind = 'CREATE TABLE';
      const m = compact.match(
        /CREATE\s+(?:TEMP(?:ORARY)?\s+|UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([^\s(]+)/i
      );
      table = normalizeTableName(m?.[1]);
      if (table) createdTables.add(table);
      createdInSameMigration = true;
      safeRewrites.push(raw.sql + ';');
    } else if (/^CREATE\s+EVENT\s+TRIGGER\b/i.test(compact)) {
      kind = 'CREATE EVENT TRIGGER';
      lockMode = 'NONE';
      safeRewrites.push(raw.sql + ';');
    } else if (/^CREATE\s+(?:OR\s+REPLACE\s+)?(?:CONSTRAINT\s+)?TRIGGER\b/i.test(compact)) {
      kind = 'CREATE TRIGGER';
      const m = compact.match(/\bON\s+([^\s(]+)/i);
      table = normalizeTableName(m?.[1]);
      createdInSameMigration = Boolean(table && createdTables.has(table));
      if (createdInSameMigration) {
        exemptCount++;
        safeRewrites.push(raw.sql + ';');
      } else {
        lockMode = 'SHARE ROW EXCLUSIVE';
        if (!hasLockTimeout) {
          const stats = findTableStats(snap, table);
          const cal = calibrateWithCatalog('PG011', 'HIGH', stats, locale);
          const tbl = table || 'table';
          pushFinding({
            rule_id: 'PG011',
            severity: cal.severity,
            lock_mode: 'SHARE ROW EXCLUSIVE',
            file: filename,
            line: raw.startLine,
            table,
            message: pickMsg(
              locale,
              `Aktif lock_timeout olmadan "${tbl}" üzerinde CREATE TRIGGER çalıştırılıyor.`,
              `CREATE TRIGGER on "${tbl}" without active SET lock_timeout.`,
              `CREATE TRIGGER на "${tbl}" выполняется без активного SET lock_timeout.`
            ),
            remediation: `SET lock_timeout = '2s';\n${raw.sql};\nRESET lock_timeout;`,
            catalog_note: cal.catalog_note,
          });
          safeRewrites.push(`SET lock_timeout = '2s';\n${raw.sql};\nRESET lock_timeout;`);
        } else {
          safeRewrites.push(raw.sql + ';');
        }
      }
    } else if (/^(TRUNCATE|LOCK\s+TABLE)\b/i.test(compact)) {
      const isTruncate = /^TRUNCATE\b/i.test(compact);
      kind = isTruncate ? 'TRUNCATE' : 'LOCK TABLE';
      const m = compact.match(/^(?:TRUNCATE(?:\s+TABLE)?|LOCK\s+TABLE)\s+(?:ONLY\s+)?([^\s,;]+)/i);
      table = normalizeTableName(m?.[1]);
      lockMode = 'ACCESS EXCLUSIVE';
      const stats = findTableStats(snap, table);
      const cal = calibrateWithCatalog('PG009', 'HIGH', stats, locale);
      const tbl = table || 'table';
      pushFinding({
        rule_id: 'PG009',
        severity: cal.severity,
        lock_mode: 'ACCESS EXCLUSIVE',
        file: filename,
        line: raw.startLine,
        table,
        message: pickMsg(
          locale,
          `Migration içinde ${kind} (${tbl}) ACCESS EXCLUSIVE kilidi ile tüm trafiği durdurur.`,
          `${kind} on "${tbl}" in migration acquires ACCESS EXCLUSIVE and blocks all traffic.`,
          `${kind} для "${tbl}" в миграции берёт ACCESS EXCLUSIVE и останавливает весь трафик.`
        ),
        remediation: isTruncate
          ? pickMsg(
              locale,
              `-- ${kind} yerine kontrollü batch DELETE kullanın`,
              `-- Replace ${kind} with batched DELETE`,
              `-- Замените ${kind} на порционное удаление (batch DELETE)`
            )
          : pickMsg(
              locale,
              '-- Migration dosyalarında açık LOCK TABLE kullanmayın',
              '-- Avoid explicit LOCK TABLE in migrations',
              '-- Не используйте явный LOCK TABLE в миграциях'
            ),
        catalog_note: cal.catalog_note,
      });
      safeRewrites.push(`-- REMOVED (${kind} ${tbl})`);
    } else if (/^VACUUM\b/i.test(compact)) {
      kind = 'VACUUM';
      lockMode = /VACUUM\s+FULL/i.test(compact) ? 'ACCESS EXCLUSIVE' : 'SHARE UPDATE EXCLUSIVE';
      if (inTransaction) {
        lockMode = 'RUNTIME_ERROR';
        pushFinding({
          rule_id: 'PG002',
          severity: 'CRITICAL',
          lock_mode: 'RUNTIME_ERROR',
          file: filename,
          line: raw.startLine,
          message: pickMsg(
            locale,
            'VACUUM açık bir BEGIN...COMMIT transaction bloğu içinde çalıştırılamaz.',
            'VACUUM cannot run inside an explicit BEGIN...COMMIT transaction block.',
            'VACUUM нельзя выполнять внутри явного блока транзакции BEGIN...COMMIT.'
          ),
          remediation: pickMsg(
            locale,
            'VACUUM komutunu transaction bloğu dışına alın.',
            'Move VACUUM outside the transaction block.',
            'Вынесите VACUUM за пределы блока транзакции.'
          ),
        });
      }
      safeRewrites.push(raw.sql + ';');
    } else if (/^CREATE\s+(?:UNIQUE\s+)?INDEX\b/i.test(compact)) {
      const isConcurrent = /\bCONCURRENTLY\b/i.test(compact);
      kind = isConcurrent ? 'CREATE INDEX CONCURRENTLY' : 'CREATE INDEX';
      const m = compact.match(/\bON\s+(?:ONLY\s+)?([^\s(]+)/i);
      table = normalizeTableName(m?.[1]);
      createdInSameMigration = Boolean(table && createdTables.has(table));
      const stats = findTableStats(snap, table);

      if (isConcurrent) {
        if (inTransaction) {
          lockMode = 'RUNTIME_ERROR';
          pushFinding({
            rule_id: 'PG002',
            severity: 'CRITICAL',
            lock_mode: 'RUNTIME_ERROR',
            file: filename,
            line: raw.startLine,
            table,
            message: pickMsg(
              locale,
              'CREATE INDEX CONCURRENTLY açık bir BEGIN...COMMIT transaction bloğu içinde hata verir.',
              'CREATE INDEX CONCURRENTLY fails inside an explicit BEGIN...COMMIT transaction block.',
              'CREATE INDEX CONCURRENTLY вызывает ошибку внутри блока BEGIN...COMMIT.'
            ),
            remediation: `-- Run outside transaction:\n${raw.sql};`,
          });
        } else {
          lockMode = 'SHARE UPDATE EXCLUSIVE';
        }
        safeRewrites.push(raw.sql + ';');
      } else if (createdInSameMigration) {
        lockMode = 'NONE';
        exemptCount++;
        safeRewrites.push(raw.sql + ';');
      } else {
        lockMode = 'SHARE';
        estimatedRewriteSec = estimateRewriteSeconds(stats);
        const fixedSql = raw.sql.replace(
          /^CREATE\s+(UNIQUE\s+)?INDEX\s+(?!CONCURRENTLY)/i,
          (_, u) => `CREATE ${u ? 'UNIQUE ' : ''}INDEX CONCURRENTLY IF NOT EXISTS `
        );
        const cal = calibrateWithCatalog('PG001', 'CRITICAL', stats, locale);
        const tbl = table || 'table';
        pushFinding({
          rule_id: 'PG001',
          severity: cal.severity,
          lock_mode: 'SHARE',
          file: filename,
          line: raw.startLine,
          table,
          message: pickMsg(
            locale,
            `"${tbl}" üzerinde CONCURRENTLY olmadan CREATE INDEX yazmaları (INSERT/UPDATE/DELETE) bloke eder.`,
            `CREATE INDEX without CONCURRENTLY on "${tbl}" blocks all writes (INSERT/UPDATE/DELETE).`,
            `CREATE INDEX без CONCURRENTLY на "${tbl}" блокирует всю запись (INSERT/UPDATE/DELETE).`
          ),
          remediation: `${fixedSql};`,
          catalog_note: cal.catalog_note,
        });
        safeRewrites.push(`${fixedSql};`);
      }
    } else if (/^DROP\s+INDEX\b/i.test(compact)) {
      const isConcurrent = /\bCONCURRENTLY\b/i.test(compact);
      kind = isConcurrent ? 'DROP INDEX CONCURRENTLY' : 'DROP INDEX';
      if (isConcurrent) {
        if (inTransaction) {
          lockMode = 'RUNTIME_ERROR';
          pushFinding({
            rule_id: 'PG002',
            severity: 'CRITICAL',
            lock_mode: 'RUNTIME_ERROR',
            file: filename,
            line: raw.startLine,
            message: pickMsg(
              locale,
              'DROP INDEX CONCURRENTLY bir transaction bloğu içinde çalıştırılamaz.',
              'DROP INDEX CONCURRENTLY cannot run inside a transaction block.',
              'DROP INDEX CONCURRENTLY нельзя выполнять внутри блока транзакции.'
            ),
            remediation: `-- Run outside transaction:\n${raw.sql};`,
          });
        } else {
          lockMode = 'SHARE UPDATE EXCLUSIVE';
        }
        safeRewrites.push(raw.sql + ';');
      } else {
        lockMode = 'ACCESS EXCLUSIVE';
        const fixed = raw.sql.replace(/^DROP\s+INDEX\s+/i, 'DROP INDEX CONCURRENTLY ');
        pushFinding({
          rule_id: 'PG001',
          severity: 'CRITICAL',
          lock_mode: 'ACCESS EXCLUSIVE',
          file: filename,
          line: raw.startLine,
          message: pickMsg(
            locale,
            'CONCURRENTLY olmadan DROP INDEX ACCESS EXCLUSIVE kilidi alır ve tüm trafiği bloke eder.',
            'DROP INDEX without CONCURRENTLY acquires ACCESS EXCLUSIVE and blocks reads and writes.',
            'DROP INDEX без CONCURRENTLY берёт ACCESS EXCLUSIVE и блокирует чтение и запись.'
          ),
          remediation: `${fixed};`,
        });
        safeRewrites.push(`${fixed};`);
      }
    } else if (/^ALTER\s+TABLE\b/i.test(compact)) {
      kind = 'ALTER TABLE';
      const tblMatch = compact.match(/^ALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?(?:ONLY\s+)?([^\s]+)/i);
      table = normalizeTableName(tblMatch?.[1]);
      createdInSameMigration = Boolean(table && createdTables.has(table));
      const stats = findTableStats(snap, table);

      const validateMatch = compact.match(/\bVALIDATE\s+CONSTRAINT\s+(\S+)/i);
      if (validateMatch && table) {
        kind = 'VALIDATE CONSTRAINT';
        lockMode = 'SHARE UPDATE EXCLUSIVE';
        const cname = validateMatch[1].replace(/["`]/g, '').toLowerCase();
        const nn = pendingNotNullChecks.get(cname);
        if (nn) validatedNotNullCols.add(`${nn.table}.${nn.col}`);
        const pTbl = pendingPartitionChecks.get(cname);
        if (pTbl) validatedCheckConstraints.add(pTbl);
        validatedCheckConstraints.add(table);
        safeRewrites.push(raw.sql + ';');
      } else if (createdInSameMigration) {
        lockMode = 'NONE';
        exemptCount++;
        safeRewrites.push(raw.sql + ';');
      } else {
        const isAttachPartition = /\bATTACH\s+PARTITION\s+(\S+)/i.test(compact);
        const isTriggerToggle = /\b(ENABLE|DISABLE)\s+(?:REPLICA\s+|ALWAYS\s+)?TRIGGER\b/i.test(compact);
        const isAlterType = /\bALTER\s+(?:COLUMN\s+)?\S+\s+(?:SET\s+DATA\s+)?TYPE\b/i.test(compact);
        const isSetNotNull = /\bALTER\s+(?:COLUMN\s+)?(\S+)\s+SET\s+NOT\s+NULL\b/i.test(compact);
        const isAddFk = /\bFOREIGN\s+KEY\b/i.test(compact) || /\bREFERENCES\b/i.test(compact);
        const isAddCheck = /\bADD\s+(?:CONSTRAINT\s+(\S+)\s+)?CHECK\s*\((.+)\)/i.test(compact);
        const isNotValid = /\bNOT\s+VALID\b/i.test(compact);
        const addColDefaultMatch = compact.match(
          /\bADD\s+(?:COLUMN\s+)?(?:IF\s+NOT\s+EXISTS\s+)?(\S+)\s+(.+?)\s+DEFAULT\s+(.+)$/i
        );

        if (isAddCheck && isNotValid && table) {
          const chkMatch = compact.match(/ADD\s+CONSTRAINT\s+(\S+)\s+CHECK\s*\(([^)]+)\)/i);
          if (chkMatch) {
            const cname = chkMatch[1].replace(/["`]/g, '').toLowerCase();
            const expr = chkMatch[2];
            const nnMatch = expr.match(/(\S+)\s+IS\s+NOT\s+NULL/i);
            if (nnMatch) {
              pendingNotNullChecks.set(cname, {
                table,
                col: nnMatch[1].replace(/["`]/g, '').toLowerCase(),
              });
            }
            pendingPartitionChecks.set(cname, table);
          }
        }

        lockMode = isAttachPartition
          ? 'SHARE UPDATE EXCLUSIVE'
          : isTriggerToggle || isAddFk
            ? 'SHARE ROW EXCLUSIVE'
            : 'ACCESS EXCLUSIVE';

        let stmtSafeSql = raw.sql + ';';
        const tbl = table || 'table';

        if (isTriggerToggle && !hasLockTimeout) {
          const cal = calibrateWithCatalog('PG011', 'HIGH', stats, locale);
          pushFinding({
            rule_id: 'PG011',
            severity: cal.severity,
            lock_mode: 'SHARE ROW EXCLUSIVE',
            file: filename,
            line: raw.startLine,
            table,
            message: pickMsg(
              locale,
              `Aktif lock_timeout olmadan "${tbl}" üzerinde ENABLE/DISABLE TRIGGER çalıştırılıyor.`,
              `ENABLE/DISABLE TRIGGER on "${tbl}" without active SET lock_timeout.`,
              `ENABLE/DISABLE TRIGGER на "${tbl}" выполняется без активного SET lock_timeout.`
            ),
            remediation: `SET lock_timeout = '2s';\n${raw.sql};\nRESET lock_timeout;`,
            catalog_note: cal.catalog_note,
          });
          stmtSafeSql = `SET lock_timeout = '2s';\n${raw.sql};\nRESET lock_timeout;`;
        } else if (!hasLockTimeout && !isAttachPartition) {
          const cal = calibrateWithCatalog('PG003', 'MEDIUM', stats, locale);
          pushFinding({
            rule_id: 'PG003',
            severity: cal.severity,
            lock_mode: lockMode,
            file: filename,
            line: raw.startLine,
            table,
            message: pickMsg(
              locale,
              `Aktif SET lock_timeout olmadan "${tbl}" üzerinde ALTER TABLE çalıştırılıyor (Lock-Queue Amplification riski).`,
              `ALTER TABLE on "${tbl}" without active SET lock_timeout (lock-queue amplification risk).`,
              `ALTER TABLE на "${tbl}" без активного SET lock_timeout (риск лавинной очереди блокировок).`
            ),
            remediation: `SET lock_timeout = '2s';\n${raw.sql};\nRESET lock_timeout;`,
            catalog_note: cal.catalog_note,
          });
        }

        if (isAlterType) {
          const m = compact.match(/\bALTER\s+(?:COLUMN\s+)?(\S+)\s+(?:SET\s+DATA\s+)?TYPE\s+([^\s,;]+)/i);
          const col = m?.[1] || 'col';
          const newType = m?.[2] || 'bigint';
          estimatedRewriteSec = estimateRewriteSeconds(stats);
          const cal = calibrateWithCatalog('PG004', 'CRITICAL', stats, locale);
          const fix = [
            `-- PG004 Expand-Contract (${tbl}.${col} -> ${newType})`,
            `SET lock_timeout = '2s';`,
            `ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS ${col}_v2 ${newType};`,
            `RESET lock_timeout;`,
          ].join('\n');
          pushFinding({
            rule_id: 'PG004',
            severity: cal.severity,
            lock_mode: 'ACCESS EXCLUSIVE',
            file: filename,
            line: raw.startLine,
            table,
            message: pickMsg(
              locale,
              `"${tbl}.${col}" sütununu ${newType} tipine çevirmek ACCESS EXCLUSIVE kilidi altında tam tablo yeniden yazımı (rewrite) yapar.`,
              `Changing "${tbl}.${col}" type to ${newType} triggers a full table rewrite under ACCESS EXCLUSIVE.`,
              `Изменение типа "${tbl}.${col}" на ${newType} вызывает полную перезапись таблицы под ACCESS EXCLUSIVE.`
            ),
            remediation: fix,
            catalog_note: cal.catalog_note,
          });
          stmtSafeSql = fix;
        }

        if ((isAddFk || isAddCheck) && !isNotValid) {
          const cMatch = compact.match(/ADD\s+CONSTRAINT\s+(\S+)/i);
          const cname = cMatch?.[1] || `chk_${tbl}_constraint`;
          estimatedRewriteSec = Math.max(1.2, estimateRewriteSeconds(stats) * 0.45);
          const cal = calibrateWithCatalog('PG005', 'HIGH', stats, locale);
          const fix = [
            `SET lock_timeout = '2s';`,
            `${raw.sql} NOT VALID;`,
            `ALTER TABLE ${tbl} VALIDATE CONSTRAINT ${cname};`,
            `RESET lock_timeout;`,
          ].join('\n');
          const cType = isAddFk ? 'FOREIGN KEY' : 'CHECK';
          pushFinding({
            rule_id: 'PG005',
            severity: cal.severity,
            lock_mode: isAddFk ? 'SHARE ROW EXCLUSIVE' : 'ACCESS EXCLUSIVE',
            file: filename,
            line: raw.startLine,
            table,
            message: pickMsg(
              locale,
              `"${tbl}" üzerinde NOT VALID olmadan ${cType} kısıtı eklemek doğrulama taraması boyunca yazmaları bloke eder.`,
              `Adding ${cType} constraint on "${tbl}" without NOT VALID blocks writes during full validation scan.`,
              `Добавление ограничения ${cType} на "${tbl}" без NOT VALID блокирует запись на время проверки.`
            ),
            remediation: fix,
            catalog_note: cal.catalog_note,
          });
          stmtSafeSql = fix;
        }

        if (isAddFk && table) {
          const fkMatch = compact.match(/FOREIGN\s+KEY\s*\(([^)]+)\)/i);
          const fkCols = fkMatch ? normalizeColList(fkMatch[1]) : [];
          if (fkCols.length > 0) {
            const hasInMigration = (migrationIndexes.get(table) || []).some((cols) =>
              hasLeadingIndexMatch(cols, fkCols)
            );
            const hasInCatalog = (snap?.indexes || []).some(
              (ix) =>
                ix.table.toLowerCase() === table &&
                ix.is_valid &&
                !ix.is_partial &&
                hasLeadingIndexMatch(ix.columns, fkCols)
            );
            if (!hasInMigration && !hasInCatalog) {
              const idxSql = `CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_${table}_${fkCols.join('_')} ON ${table} (${fkCols.join(', ')});`;
              pushFinding({
                rule_id: 'PG008',
                severity: 'MEDIUM',
                lock_mode: 'SHARE ROW EXCLUSIVE',
                file: filename,
                line: raw.startLine,
                table,
                message: pickMsg(
                  locale,
                  `"${table}(${fkCols.join(', ')})" foreign key sütunları için migration veya katalogda öncül indeks bulunamadı.`,
                  `No supporting leading index found in migration or catalog for FK "${table}(${fkCols.join(', ')})".`,
                  `В миграции и каталоге не найден ведущий индекс для FK "${table}(${fkCols.join(', ')})".`
                ),
                remediation: idxSql,
              });
              stmtSafeSql = `${idxSql}\n${stmtSafeSql}`;
            }
          }
        }

        if (isSetNotNull && table) {
          const m = compact.match(/\bALTER\s+(?:COLUMN\s+)?(\S+)\s+SET\s+NOT\s+NULL\b/i);
          const col = (m?.[1] || 'col').replace(/["`]/g, '').toLowerCase();
          if (!validatedNotNullCols.has(`${table}.${col}`)) {
            estimatedRewriteSec = Math.max(1.2, estimateRewriteSeconds(stats) * 0.4);
            const chkName = `chk_${table}_${col}_nn`;
            const cal = calibrateWithCatalog('PG006', 'HIGH', stats, locale);
            const fix = [
              `SET lock_timeout = '2s';`,
              `ALTER TABLE ${table} ADD CONSTRAINT ${chkName} CHECK (${col} IS NOT NULL) NOT VALID;`,
              `ALTER TABLE ${table} VALIDATE CONSTRAINT ${chkName};`,
              `ALTER TABLE ${table} ALTER COLUMN ${col} SET NOT NULL;`,
              `RESET lock_timeout;`,
            ].join('\n');
            pushFinding({
              rule_id: 'PG006',
              severity: cal.severity,
              lock_mode: 'ACCESS EXCLUSIVE',
              file: filename,
              line: raw.startLine,
              table,
              message: pickMsg(
                locale,
                `"${table}.${col}" için doğrulanmış CHECK (${col} IS NOT NULL) olmadan SET NOT NULL tam tablo taraması yapar.`,
                `SET NOT NULL on "${table}.${col}" without pre-validated CHECK (${col} IS NOT NULL) scans the full table under ACCESS EXCLUSIVE.`,
                `SET NOT NULL для "${table}.${col}" без проверенного CHECK (${col} IS NOT NULL) сканирует всю таблицу под ACCESS EXCLUSIVE.`
              ),
              remediation: fix,
              catalog_note: cal.catalog_note,
            });
            stmtSafeSql = fix;
          }
        }

        if (addColDefaultMatch) {
          const col = addColDefaultMatch[1];
          const colType = addColDefaultMatch[2].replace(/\bNOT\s+NULL\b/i, '').trim();
          const defExpr = addColDefaultMatch[3].trim();
          const isVolatile = /\b(RANDOM|CLOCK_TIMESTAMP|TIMEOFDAY|GEN_RANDOM_UUID|UUID_GENERATE_V\d)\s*\(/i.test(
            defExpr
          );
          if (isVolatile) {
            estimatedRewriteSec = estimateRewriteSeconds(stats);
            const cal = calibrateWithCatalog('PG007', 'CRITICAL', stats, locale);
            const fix = [
              `SET lock_timeout = '2s';`,
              `ALTER TABLE ${tbl} ADD COLUMN IF NOT EXISTS ${col} ${colType};`,
              `ALTER TABLE ${tbl} ALTER COLUMN ${col} SET DEFAULT ${defExpr.replace(/\bNOT\s+NULL\b/i, '').trim()};`,
              `RESET lock_timeout;`,
            ].join('\n');
            pushFinding({
              rule_id: 'PG007',
              severity: cal.severity,
              lock_mode: 'ACCESS EXCLUSIVE',
              file: filename,
              line: raw.startLine,
              table,
              message: pickMsg(
                locale,
                `"${tbl}.${col}" için volatile DEFAULT (${defExpr}) ACCESS EXCLUSIVE kilidi altında tam tablo yeniden yazımına neden olur.`,
                `Volatile DEFAULT (${defExpr}) on "${tbl}.${col}" forces a full table rewrite under ACCESS EXCLUSIVE.`,
                `Volatile DEFAULT (${defExpr}) для "${tbl}.${col}" вызывает полную перезапись таблицы под ACCESS EXCLUSIVE.`
              ),
              remediation: fix,
              catalog_note: cal.catalog_note,
            });
            stmtSafeSql = fix;
          }
        }

        if (isAttachPartition) {
          kind = 'ATTACH PARTITION';
          const pMatch = compact.match(/\bATTACH\s+PARTITION\s+(\S+)/i);
          const partTable = normalizeTableName(pMatch?.[1]);
          if (!partTable || !validatedCheckConstraints.has(partTable)) {
            const cal = calibrateWithCatalog('PG010', 'HIGH', stats, locale);
            const part = partTable || 'child_partition';
            const fix = [
              `SET lock_timeout = '2s';`,
              `ALTER TABLE ${part} ADD CONSTRAINT chk_${part}_bounds CHECK (/* partition bounds */) NOT VALID;`,
              `ALTER TABLE ${part} VALIDATE CONSTRAINT chk_${part}_bounds;`,
              `${raw.sql};`,
              `RESET lock_timeout;`,
            ].join('\n');
            pushFinding({
              rule_id: 'PG010',
              severity: cal.severity,
              lock_mode: 'SHARE UPDATE EXCLUSIVE',
              file: filename,
              line: raw.startLine,
              table,
              message: pickMsg(
                locale,
                `"${part}" üzerinde önceden doğrulanmış eşleşen CHECK kısıtı olmadan ATTACH PARTITION tam tarama yapar.`,
                `ATTACH PARTITION "${part}" without a pre-validated matching CHECK constraint triggers a full partition scan.`,
                `ATTACH PARTITION "${part}" без предварительно проверенного CHECK вызывает полное сканирование секции.`
              ),
              remediation: fix,
              catalog_note: cal.catalog_note,
            });
            stmtSafeSql = fix;
          }
        }

        if (stmtSafeSql === raw.sql + ';' && !hasLockTimeout) {
          stmtSafeSql = `SET lock_timeout = '2s';\n${raw.sql};\nRESET lock_timeout;`;
        }
        safeRewrites.push(stmtSafeSql);
      }
    } else {
      safeRewrites.push(raw.sql + ';');
    }

    statements.push({
      index: idx,
      sql: raw.sql,
      startLine: raw.startLine,
      endLine: raw.endLine,
      kind,
      table,
      lockMode,
      inTransaction,
      hasLockTimeout,
      createdInSameMigration,
      estimatedRewriteSec,
      findings: stmtFindings,
    });
  });

  const finalFindings = wasmResult && !wasmResult.error ? wasmResult.findings : tsFindings;
  const engineSource: 'wasm' | 'ts-fallback' =
    wasmResult && !wasmResult.error ? 'wasm' : 'ts-fallback';

  if (engineSource === 'wasm') {
    for (const stmt of statements) {
      const matched = finalFindings.filter(
        (f) => typeof f.line === 'number' && f.line >= stmt.startLine && f.line <= stmt.endLine
      );
      stmt.findings = matched;
      for (const f of matched) {
        if (f.lock_mode && (LOCK_RANK[f.lock_mode] || 0) > (LOCK_RANK[stmt.lockMode] || 0)) {
          stmt.lockMode = f.lock_mode as LockMode;
        }
      }
    }
  }

  let maxLockMode = 'NONE';
  for (const s of statements) {
    if ((LOCK_RANK[s.lockMode] || 0) > (LOCK_RANK[maxLockMode] || 0)) {
      maxLockMode = s.lockMode;
    }
  }
  for (const f of finalFindings) {
    if (f.lock_mode && (LOCK_RANK[f.lock_mode] || 0) > (LOCK_RANK[maxLockMode] || 0)) {
      maxLockMode = f.lock_mode;
    }
  }

  const summary = {
    critical: finalFindings.filter((f) => f.severity === 'CRITICAL').length,
    high: finalFindings.filter((f) => f.severity === 'HIGH').length,
    medium: finalFindings.filter((f) => f.severity === 'MEDIUM').length,
    low: finalFindings.filter((f) => f.severity === 'LOW').length,
    info: finalFindings.filter((f) => f.severity === 'INFO').length,
    exemptCount,
    maxLockMode,
  };

  const safeHeader = pickMsg(
    locale,
    '-- pglockvet güvenli migration önerisi',
    '-- pglockvet safe migration rewrite',
    '-- pglockvet безопасный вариант миграции'
  );

  const safeMigrationSql =
    finalFindings.length === 0
      ? sqlText.trim()
      : `${safeHeader}\n-- +goose NO TRANSACTION\n\n${safeRewrites
          .filter(Boolean)
          .join('\n\n')}`;

  return {
    engineSource,
    filename,
    skippedReason: skippedReason || undefined,
    catalogEnabled: Boolean(snap),
    statements,
    findings: finalFindings,
    suppressedCount,
    createdTables: Array.from(createdTables),
    hasLockTimeout,
    lockTimeoutValue,
    safeMigrationSql,
    summary,
  };
}

function intWidthRank(colType: string): number {
  const t = colType.toLowerCase().trim();
  if (t === 'int2' || t === 'smallint') return 2;
  if (t === 'int4' || t === 'integer' || t === 'int') return 4;
  if (t === 'int8' || t === 'bigint') return 8;
  return 0;
}

export function auditCatalog(
  snap: Snapshot,
  minUnusedMB = 16,
  locale: Locale = 'tr'
): { engineSource: 'wasm' | 'ts-fallback'; findings: Finding[] } {
  if (isWasmReady()) {
    const wasmResult = runWasmAnalyze('', snap, {
      mode: 'audit',
      min_unused_mb: minUnusedMB,
    });
    if (wasmResult && !wasmResult.error) {
      return { engineSource: 'wasm', findings: wasmResult.findings };
    }
  }

  const findings: Finding[] = [];
  const minUnusedBytes = minUnusedMB * 1024 * 1024;
  const nLoc = numLocale(locale);

  // CAT001: Unindexed Foreign Keys
  for (const fk of snap.foreign_keys) {
    const hasSupportingIndex = snap.indexes.some(
      (ix) =>
        ix.schema === fk.schema &&
        ix.table === fk.table &&
        ix.is_valid &&
        !ix.is_partial &&
        hasLeadingIndexMatch(ix.columns, fk.columns)
    );
    if (!hasSupportingIndex) {
      const idxName = `idx_${fk.table}_${fk.columns.join('_')}`;
      findings.push({
        rule_id: 'CAT001',
        severity: 'HIGH',
        table: `${fk.schema}.${fk.table}`,
        message: pickMsg(
          locale,
          `Foreign key "${fk.name}" (${fk.columns.join(', ')}) -> ${fk.ref_schema}.${fk.ref_table} için destekleyici öncül indeks bulunamadı.`,
          `Foreign key "${fk.name}" (${fk.columns.join(', ')}) -> ${fk.ref_schema}.${fk.ref_table} has no supporting leading index.`,
          `Для внешнего ключа "${fk.name}" (${fk.columns.join(', ')}) -> ${fk.ref_schema}.${fk.ref_table} нет ведущего индекса.`
        ),
        remediation: `CREATE INDEX CONCURRENTLY IF NOT EXISTS ${idxName} ON ${fk.schema}.${fk.table} (${fk.columns.join(', ')});`,
      });
    }
  }

  // CAT002: Invalid Indexes
  for (const ix of snap.indexes) {
    if (!ix.is_valid) {
      const sz = formatBytesBinary(ix.size_bytes);
      findings.push({
        rule_id: 'CAT002',
        severity: 'HIGH',
        table: `${ix.schema}.${ix.table}`,
        message: pickMsg(
          locale,
          `Geçersiz indeks "${ix.name}" (${sz}) yarıda kalan CONCURRENTLY işleminden kalmış.`,
          `Invalid index "${ix.name}" (${sz}) left behind by a failed CONCURRENTLY build.`,
          `Невалидный индекс "${ix.name}" (${sz}), оставшийся после прерванного CONCURRENTLY.`
        ),
        remediation: `DROP INDEX CONCURRENTLY IF EXISTS ${ix.schema}.${ix.name};`,
      });
    }
  }

  // CAT003: Redundant Left-Prefix Indexes
  for (const ix of snap.indexes) {
    if (!ix.is_valid || ix.is_primary || ix.is_unique || ix.is_partial) continue;
    const covering = snap.indexes.find(
      (other) =>
        other.name !== ix.name &&
        other.schema === ix.schema &&
        other.table === ix.table &&
        other.is_valid &&
        !other.is_partial &&
        other.access_method === ix.access_method &&
        other.columns.length >= ix.columns.length &&
        hasLeadingIndexMatch(other.columns, ix.columns) &&
        (other.columns.length > ix.columns.length || other.name < ix.name)
    );
    if (covering) {
      const sz = formatBytesBinary(ix.size_bytes);
      findings.push({
        rule_id: 'CAT003',
        severity: 'MEDIUM',
        table: `${ix.schema}.${ix.table}`,
        message: pickMsg(
          locale,
          `"${ix.name}" (${ix.columns.join(', ')}) indeksi, "${covering.name}" (${covering.columns.join(', ')}) indeksinin sol öneki olduğu için fazlalık (${sz}).`,
          `Index "${ix.name}" (${ix.columns.join(', ')}) is a redundant left-prefix of "${covering.name}" (${covering.columns.join(', ')}) (${sz}).`,
          `Индекс "${ix.name}" (${ix.columns.join(', ')}) избыточен — покрывается префиксом "${covering.name}" (${covering.columns.join(', ')}) (${sz}).`
        ),
        remediation: `DROP INDEX CONCURRENTLY IF EXISTS ${ix.schema}.${ix.name};`,
      });
    }
  }

  // CAT004: Unused Bloated Indexes
  for (const ix of snap.indexes) {
    if (ix.is_valid && !ix.is_primary && !ix.is_unique && ix.scans === 0 && ix.size_bytes >= minUnusedBytes) {
      const sz = formatBytesBinary(ix.size_bytes);
      findings.push({
        rule_id: 'CAT004',
        severity: 'LOW',
        table: `${ix.schema}.${ix.table}`,
        message: pickMsg(
          locale,
          `"${ix.name}" indeksi 0 kez taranmış ve ${sz} disk tüketiyor (eşik: ${minUnusedMB} MiB).`,
          `Index "${ix.name}" has 0 scans and occupies ${sz} (threshold: ${minUnusedMB} MiB).`,
          `Индекс "${ix.name}" имеет 0 сканирований и занимает ${sz} (порог: ${minUnusedMB} MiB).`
        ),
        remediation: `DROP INDEX CONCURRENTLY IF EXISTS ${ix.schema}.${ix.name};`,
      });
    }
  }

  // CAT005: 32-Bit / 16-Bit Sequence Exhaustion
  for (const seq of snap.sequences) {
    if (seq.column_type !== 'int2' && seq.column_type !== 'int4') continue;
    const ratio =
      seq.used_ratio > 0
        ? seq.used_ratio
        : seq.max_capacity > 0
          ? seq.last_value / seq.max_capacity
          : 0;
    if (ratio > 0.7) {
      const severity: Severity = ratio > 0.85 ? 'CRITICAL' : 'HIGH';
      const pct = (ratio * 100).toFixed(1);
      const valStr = `${seq.last_value.toLocaleString(nLoc)} / ${seq.max_capacity.toLocaleString(nLoc)}`;
      findings.push({
        rule_id: 'CAT005',
        severity,
        table: `${seq.schema}.${seq.table}`,
        message: pickMsg(
          locale,
          `"${seq.sequence}" (${seq.column_type}) doluluk oranı %${pct} (${valStr}).`,
          `Sequence "${seq.sequence}" (${seq.column_type}) is ${pct}% exhausted (${valStr}).`,
          `Sequence "${seq.sequence}" (${seq.column_type}) заполнен на ${pct}% (${valStr}).`
        ),
        remediation: `ALTER SEQUENCE ${seq.schema}.${seq.sequence} AS bigint;`,
      });
    }
  }

  // CAT006: Mismatched FK Integer Widths
  for (const fk of snap.foreign_keys) {
    if (!fk.column_types || !fk.ref_column_types) continue;
    const count = Math.min(fk.column_types.length, fk.ref_column_types.length);
    for (let i = 0; i < count; i++) {
      const childW = intWidthRank(fk.column_types[i]);
      const parentW = intWidthRank(fk.ref_column_types[i]);
      if (childW > 0 && parentW > 0 && childW !== parentW) {
        const childNarrower = childW < parentW;
        findings.push({
          rule_id: 'CAT006',
          severity: childNarrower ? 'HIGH' : 'MEDIUM',
          table: `${fk.schema}.${fk.table}`,
          message: pickMsg(
            locale,
            `FK "${fk.name}" tamsayı genişliği uyumsuz: ${fk.table}.${fk.columns[i]} (${fk.column_types[i]}) -> ${fk.ref_table} (${fk.ref_column_types[i]}).`,
            `FK "${fk.name}" integer width mismatch: ${fk.table}.${fk.columns[i]} (${fk.column_types[i]}) -> ${fk.ref_table} (${fk.ref_column_types[i]}).`,
            `Несовпадение разрядности FK "${fk.name}": ${fk.table}.${fk.columns[i]} (${fk.column_types[i]}) -> ${fk.ref_table} (${fk.ref_column_types[i]}).`
          ),
          remediation: childNarrower
            ? pickMsg(
                locale,
                `Child sütunu (${fk.column_types[i]}) parent (${fk.ref_column_types[i]}) ile eşleşecek şekilde int8 tipine genişletin.`,
                `Widen child column (${fk.column_types[i]}) to match parent (${fk.ref_column_types[i]}).`,
                `Расширьте дочернюю колонку (${fk.column_types[i]}) до типа родителя (${fk.ref_column_types[i]}).`
              )
            : pickMsg(
                locale,
                'Tip hizalaması için parent/child FK sütun genişliklerini eşitleyin.',
                'Align parent and child FK integer widths.',
                'Выровняйте разрядность целых типов родительской и дочерней колонок FK.'
              ),
        });
      }
    }
  }

  return { engineSource: 'ts-fallback', findings };
}

export function generateSarifReport(findings: Finding[], filename = 'migration.sql'): string {
  const sarif = {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs: [
      {
        tool: {
          driver: {
            name: 'pglockvet',
            informationUri: 'https://github.com/zaidrain06/pglockvet',
            rules: Array.from(new Map(findings.map((f) => [f.rule_id, f])).values()).map((f) => ({
              id: f.rule_id,
              shortDescription: { text: f.rule_id },
              fullDescription: { text: f.message },
            })),
          },
        },
        results: findings.map((f) => ({
          ruleId: f.rule_id,
          level:
            f.severity === 'CRITICAL' || f.severity === 'HIGH'
              ? 'error'
              : f.severity === 'MEDIUM'
                ? 'warning'
                : 'note',
          message: {
            text: `${f.message}${f.catalog_note ? ` (${f.catalog_note})` : ''}`,
          },
          locations: f.line
            ? [
                {
                  physicalLocation: {
                    artifactLocation: { uri: f.file || filename },
                    region: { startLine: f.line },
                  },
                },
              ]
            : undefined,
          properties: {
            severity: f.severity,
            lock_mode: f.lock_mode || null,
            table: f.table || null,
          },
        })),
      },
    ],
  };
  return JSON.stringify(sarif, null, 2);
}

export function generateGithubAnnotations(
  findings: Finding[],
  filename = 'migration.sql',
  locale: Locale = 'tr'
): string {
  if (findings.length === 0) {
    return pickMsg(
      locale,
      '# Bulgu yok — GitHub Actions çıktısı temiz.',
      '# No findings — GitHub Actions output is clean.',
      '# Замечаний нет — вывод GitHub Actions чист.'
    );
  }
  return findings
    .map((f) => {
      const level = f.severity === 'CRITICAL' || f.severity === 'HIGH' ? 'error' : 'warning';
      const filePart = `file=${f.file || filename}`;
      const linePart = f.line ? `,line=${f.line}` : '';
      return `::${level} ${filePart}${linePart},title=${f.rule_id} (${f.severity})::${f.message}`;
    })
    .join('\n');
}

export function generatePrMarkdown(
  findings: Finding[],
  safeMigrationSql: string,
  filename = 'migration.sql',
  locale: Locale = 'tr'
): string {
  const heading = pickMsg(
    locale,
    '### pglockvet Analiz Raporu',
    '### pglockvet Analysis Report',
    '### Отчёт анализа pglockvet'
  );
  if (findings.length === 0) {
    const clean = pickMsg(
      locale,
      `\`${filename}\` üzerinde kilit veya katalog riski bulunmadı.`,
      `No locking or catalog hazards detected in \`${filename}\`.`,
      `Опасных блокировок или проблем каталога в \`${filename}\` не найдено.`
    );
    return `${heading}\n\n${clean}\n`;
  }
  const rows = findings
    .map(
      (f) =>
        `| **${f.severity}** | \`${f.rule_id}\` | \`${f.table || '-'}\` | \`${f.lock_mode || '-'}\` | ${f.line ? `L${f.line}` : '-'} | ${f.message.replace(/\|/g, '\\|')} |`
    )
    .join('\n');

  const headerRow = pickMsg(
    locale,
    '| Seviye | Kural | Tablo | Kilit Modu | Konum | Açıklama |',
    '| Severity | Rule | Table | Lock Mode | Location | Message |',
    '| Важность | Правило | Таблица | Блокировка | Строка | Описание |'
  );
  const summaryLabel = pickMsg(
    locale,
    'Önerilen Güvenli SQL',
    'Suggested Safe SQL',
    'Безопасный SQL'
  );

  return [
    heading,
    '',
    `- **File:** \`${filename}\``,
    `- **Findings:** ${findings.length}`,
    '',
    headerRow,
    '| :--- | :--- | :--- | :--- | :--- | :--- |',
    rows,
    '',
    '<details>',
    `<summary>${summaryLabel}</summary>`,
    '',
    '```sql',
    safeMigrationSql,
    '```',
    '</details>',
  ].join('\n');
}
