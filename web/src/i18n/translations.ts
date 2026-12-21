export type Locale = 'tr' | 'en' | 'ru';

export const LOCALES: { code: Locale; label: string; name: string }[] = [
  { code: 'tr', label: 'TR', name: 'Türkçe' },
  { code: 'en', label: 'EN', name: 'English' },
  { code: 'ru', label: 'RU', name: 'Русский' },
];

export interface UIStrings {
  nav: {
    playground: string;
    simulator: string;
    catalog: string;
    rules: string;
    exportCta: string;
  };
  common: {
    copy: string;
    copied: string;
    download: string;
    clear: string;
    reset: string;
    close: string;
    all: string;
    active: string;
    off: string;
    lines: string;
    themeToLight: string;
    themeToDark: string;
    languageLabel: string;
  };
  playground: {
    scenario: string;
    customMigration: string;
    engineLabel: string;
    engineWasm: string;
    engineTs: string;
    simulateLocks: string;
    blocking: string;
    clean: string;
    heaviestLock: string;
    defined: string;
    undefinedTimeout: string;
    statementsExempt: string;
    stmtCountSuffix: (exempt: number) => string;
    filenameAria: string;
    sqlPlaceholder: string;
    suppressHintPrefix: string;
    suppressedCount: (n: number) => string;
    tabFindings: (n: number) => string;
    tabSafeSql: string;
    tabStatements: (n: number) => string;
    tabFindingJson: string;
    skippedTitle: string;
    cleanTitle: string;
    cleanBody: (exempt: number) => string;
    noFindingsForFilter: string;
    linePrefix: string;
    remediationLabel: string;
    simulateInQueue: string;
    addIgnorePrefix: string;
    safeSqlTitle: string;
    safeSqlDesc: string;
    applyToEditor: string;
    colLine: string;
    colStatement: string;
    colTable: string;
    colLockMode: string;
    colStatus: string;
    newTableExempt: string;
    statusClean: string;
    jsonHelperPrefix: string;
    jsonHelperSuffix: string;
  };
  simulator: {
    title: string;
    subtitle: string;
    loadFromEditor: string;
    pickStatement: string;
    lockModeLabel: string;
    targetTableLabel: string;
    rowsAndTraffic: (rows: string, rps: number, wps: number) => string;
    longSelectDuration: string;
    ddlExecDuration: string;
    lockTimeoutGuard: string;
    timeoutLimit: string;
    outcomeLabel: string;
    outcomeFullOutage: string;
    outcomeWriteOutage: string;
    outcomeTimeoutProtected: string;
    outcomeSafe: string;
    blockedQueriesLabel: string;
    queriesUnit: string;
    maxQueueWaitLabel: string;
    p100Latency: string;
    affectedOpsLabel: string;
    opsAll: string;
    opsWritesOnly: string;
    opsNone: string;
    play: string;
    pause: string;
    legendRunning: string;
    legendQueued: string;
    legendHolding: string;
    laneHeader: string;
    longSelectLane: string;
    ddlLanePrefix: string;
    queuedLabel: (sec: string) => string;
    abortedByTimeout: string;
    holdingLockLabel: (sec: string) => string;
    blockedBadge: string;
    waitedSuffix: (sec: string) => string;
    noBlockSuffix: string;
    appQueryLabel: (op: string, num: number) => string;
  };
  catalog: {
    title: string;
    subtitle: string;
    ddlCalibration: string;
    tabAudit: (n: number) => string;
    tabTables: (n: number) => string;
    tabObjects: string;
    tabRawJson: string;
    auditCleanTitle: string;
    auditCleanDesc: string;
    colTable: string;
    colClass: string;
    colDelete: string;
    hotLabel: string;
    tinyLabel: string;
    standardLabel: string;
    newTableName: string;
    newTablePlaceholder: string;
    sizeMiB: string;
    addTable: string;
    restoreDefaults: string;
    downloadCatalog: string;
    indexesHeading: (n: number) => string;
    colIndex: string;
    colTableCols: string;
    colSize: string;
    sequencesHeading: (n: number) => string;
    colSequence: string;
    colTableCol: string;
    colType: string;
    colFillRatio: string;
    fksHeading: (n: number) => string;
    colConstraint: string;
    colChild: string;
    colParent: string;
    colColTypes: string;
    jsonValid: string;
    jsonErrorPrefix: string;
    jsonNeedTables: string;
    jsonInvalidSyntax: string;
  };
  rules: {
    title: string;
    subtitle: string;
    filterAll: string;
    searchPlaceholder: string;
    tryInPlayground: string;
    viewInAudit: string;
    riskyExample: string;
    safeAlternative: string;
    matrixTitle: string;
    matrixSubtitle: string;
    matrixColRequested: string;
    conflictYes: string;
    examplesLabel: string;
    conflictsCountLabel: string;
  };
  exportModal: {
    title: string;
    subtitle: string;
    tabPr: string;
    tabSarif: string;
    tabGithub: string;
    tabCli: string;
    wasmNote: string;
  };
  footer: string;
}

export const TRANSLATIONS: Record<Locale, UIStrings> = {
  tr: {
    nav: {
      playground: 'Playground',
      simulator: 'Kilit Simülatörü',
      catalog: 'Katalog & Audit',
      rules: 'Kurallar',
      exportCta: 'Dışa Aktar & WASM',
    },
    common: {
      copy: 'Kopyala',
      copied: 'Kopyalandı',
      download: 'İndir',
      clear: 'Temizle',
      reset: 'Sıfırla',
      close: 'Kapat',
      all: 'Tümü',
      active: 'Aktif',
      off: 'Kapalı',
      lines: 'satır',
      themeToLight: 'Açık temaya geç',
      themeToDark: 'Koyu temaya geç',
      languageLabel: 'Dil seçimi',
    },
    playground: {
      scenario: 'Senaryo',
      customMigration: 'Özel SQL Migration',
      engineLabel: 'Motor',
      engineWasm: 'Go WASM',
      engineTs: 'TS Senkron (PG001–PG011)',
      simulateLocks: 'Kilit Etkisini Simüle Et',
      blocking: 'Engelleyici',
      clean: 'Temiz',
      heaviestLock: 'En Ağır Kilit',
      defined: 'Aktif',
      undefinedTimeout: 'Tanımsız',
      statementsExempt: 'İfade / Muafiyet',
      stmtCountSuffix: (exempt) => `ifade · ${exempt} muaf`,
      filenameAria: 'Migration dosya adı',
      sqlPlaceholder: '-- PostgreSQL migration SQL kodunuzu buraya yapıştırın...',
      suppressHintPrefix: 'Bastırma:',
      suppressedCount: (n) => `${n} bastırılmış bulgu`,
      tabFindings: (n) => `Bulgular (${n})`,
      tabSafeSql: 'Güvenli SQL',
      tabStatements: (n) => `İfadeler (${n})`,
      tabFindingJson: 'Finding JSON',
      skippedTitle: 'Rollback dosyası otomatik atlandı',
      cleanTitle: 'PG001–PG011 kurallarından temiz geçti',
      cleanBody: (exempt) =>
        exempt > 0
          ? `Bu migration dosyasında kilit veya tablo yeniden yazım riski tespit edilmedi. Aynı dosyada oluşturulan ${exempt} yeni tablo işlemi muaf tutuldu.`
          : 'Bu migration dosyasında kilit veya tablo yeniden yazım riski tespit edilmedi.',
      noFindingsForFilter: 'Seçili önem seviyesinde bulgu yok.',
      linePrefix: 'Satır',
      remediationLabel: 'Remediation (Güvenli Çözüm)',
      simulateInQueue: 'Kilit kuyruğunda simüle et',
      addIgnorePrefix: 'ekle',
      safeSqlTitle: 'Güvenli Migration Dönüşümü',
      safeSqlDesc: 'CONCURRENTLY, NOT VALID + VALIDATE ve lock_timeout kalıpları otomatik uygulanır.',
      applyToEditor: 'Editöre Uygula',
      colLine: 'Satır',
      colStatement: 'İfade',
      colTable: 'Tablo',
      colLockMode: 'Kilit Modu',
      colStatus: 'Durum',
      newTableExempt: 'Yeni tablo muaf',
      statusClean: 'Temiz',
      jsonHelperPrefix: 'Go',
      jsonHelperSuffix: 'ile birebir uyumlu JSON çıktısı:',
    },
    simulator: {
      title: 'PostgreSQL FIFO Kilit Kuyruğu Simülatörü',
      subtitle:
        'Uzun çalışan bir SELECT sorgusu varken PG003 kilit kuyruğu birikmesini ve SET lock_timeout korumasının canlı kesintiyi nasıl önlediğini inceleyin.',
      loadFromEditor: 'Editör İfadesinden Yükle',
      pickStatement: 'Editörden bir ifade seçin...',
      lockModeLabel: 'Migration Kilit Modu',
      targetTableLabel: 'Hedef Tablo (catalog.Snapshot)',
      rowsAndTraffic: (rows, rps, wps) => `${rows} satır · ~${rps} r/s · ~${wps} w/s`,
      longSelectDuration: 'Uzun SELECT Süresi',
      ddlExecDuration: 'DDL Çalışma Süresi',
      lockTimeoutGuard: 'SET lock_timeout Koruması',
      timeoutLimit: 'Zaman Aşımı Limiti',
      outcomeLabel: 'Simülasyon Sonucu',
      outcomeFullOutage: 'Tam Trafik Kesintisi',
      outcomeWriteOutage: 'Yazma Kuyruğu Tıkandı',
      outcomeTimeoutProtected: 'lock_timeout ile İptal',
      outcomeSafe: 'Kesintisiz Tamamlandı',
      blockedQueriesLabel: 'Bloke Edilen Tahmini Sorgu',
      queriesUnit: 'sorgu',
      maxQueueWaitLabel: 'En Uzun Kuyruk Beklemesi',
      p100Latency: 'p100 gecikme',
      affectedOpsLabel: 'Etkilenen İşlemler',
      opsAll: 'SELECT + INSERT/UPDATE/DELETE',
      opsWritesOnly: 'Sadece INSERT/UPDATE/DELETE',
      opsNone: 'Hiçbiri (Çevrimiçi)',
      play: 'Simülasyonu Oynat',
      pause: 'Duraklat',
      legendRunning: 'Çalışıyor',
      legendQueued: 'Kilit Kuyruğunda',
      legendHolding: 'DDL Kilit Tutuyor',
      laneHeader: 'Oturum / Sorgu Kanalı',
      longSelectLane: 'Raporlama SELECT (Uzun)',
      ddlLanePrefix: 'Migration DDL',
      queuedLabel: (sec) => `Kuyrukta (${sec}s)`,
      abortedByTimeout: 'lock_timeout ile iptal edildi',
      holdingLockLabel: (sec) => `Kilit Tutuyor (${sec}s)`,
      blockedBadge: 'Bloke',
      waitedSuffix: (sec) => `+${sec}s bekledi`,
      noBlockSuffix: 'Bloke yok',
      appQueryLabel: (op, num) => `Uygulama ${op} #${num}`,
    },
    catalog: {
      title: 'Katalog Snapshot & Sağlık Denetimi (catalog.json)',
      subtitle:
        'Birebir Go catalog.Snapshot şeması üzerinden hem pglockvet audit (CAT001–CAT006) çalıştırın hem de Hot/Tiny tablo eşiklerini düzenleyin.',
      ddlCalibration: 'DDL Kalibrasyonu',
      tabAudit: (n) => `Audit (${n})`,
      tabTables: (n) => `Tablolar (${n})`,
      tabObjects: 'İndeks / FK / Seq',
      tabRawJson: 'Ham JSON',
      auditCleanTitle: 'Katalog denetimi temiz (CAT001–CAT006)',
      auditCleanDesc:
        'İndekssiz FK, geçersiz/fazlalık indeks veya tükenmeye yakın sequence tespit edilmedi.',
      colTable: 'Tablo',
      colClass: 'Kalibrasyon Sınıfı',
      colDelete: 'Sil',
      hotLabel: 'Hot Table (>=1M satır veya >=512 MiB -> CRITICAL)',
      tinyLabel: 'Tiny Table (<1K satır ve <1 MiB -> INFO)',
      standardLabel: 'Standart',
      newTableName: 'Tablo Adı',
      newTablePlaceholder: 'ör. invoices',
      sizeMiB: 'Boyut (MiB)',
      addTable: 'Tablo Ekle',
      restoreDefaults: 'Varsayılana Dön',
      downloadCatalog: 'catalog.json İndir',
      indexesHeading: (n) => `İndeksler (${n}) — CAT002 / CAT003 / CAT004`,
      colIndex: 'İndeks',
      colTableCols: 'Tablo / Sütunlar',
      colSize: 'Boyut',
      sequencesHeading: (n) => `Sequences (${n}) — CAT005 (int2/int4 >%70 HIGH, >%85 CRITICAL)`,
      colSequence: 'Sequence',
      colTableCol: 'Tablo.Sütun',
      colType: 'Tip',
      colFillRatio: 'Doluluk Oranı (used_ratio)',
      fksHeading: (n) => `Foreign Keys (${n}) — CAT001 / CAT006`,
      colConstraint: 'Kısıt',
      colChild: 'Child',
      colParent: 'Parent',
      colColTypes: 'Sütun Tipleri',
      jsonValid: 'catalog.Snapshot Geçerli',
      jsonErrorPrefix: 'Hata:',
      jsonNeedTables: '"tables" dizisi gerekli.',
      jsonInvalidSyntax: 'Geçersiz JSON sözdizimi.',
    },
    rules: {
      title: 'pglockvet Kural Kataloğu (PG001–PG011 & CAT001–CAT006)',
      subtitle:
        '11 migration DDL kuralı (pglockvet check) ve 6 canlı katalog sağlık kuralı (pglockvet audit).',
      filterAll: 'Tümü (17)',
      searchPlaceholder: 'PG003, CAT005, kilit ara...',
      tryInPlayground: "Playground'da dene",
      viewInAudit: "Katalog Audit'te gör",
      riskyExample: 'Riskli Örnek',
      safeAlternative: 'Güvenli Alternatif',
      matrixTitle: 'PostgreSQL 8×8 Kilit Çakışma Matrisi',
      matrixSubtitle:
        'Bir satıra tıklayarak seçili kilit modunun hangi eşzamanlı SQL işlemlerini bloke ettiğini inceleyin.',
      matrixColRequested: 'Talep Edilen Kilit',
      conflictYes: 'Çakışır',
      examplesLabel: 'Örnekler:',
      conflictsCountLabel: 'Çakıştığı mod sayısı:',
    },
    exportModal: {
      title: 'Dışa Aktar & Go WASM Köprüsü',
      subtitle:
        'Repona eklenecek cmd/pglockvet-wasm/main.go kodu, SARIF 2.1.0, GitHub Actions veya PR raporu.',
      tabPr: 'PR Yorumu',
      tabSarif: 'SARIF 2.1.0',
      tabGithub: 'GitHub Format',
      tabCli: 'CLI & Derleme',
      wasmNote:
        'Derlenen pglockvet.wasm ve wasm_exec.js dosyaları public/ içine bırakıldığında bu arayüz otomatik olarak Go WASM motoruna geçer.',
    },
    footer: 'pglockvet — PG001–PG011 & CAT001–CAT006',
  },

  en: {
    nav: {
      playground: 'Playground',
      simulator: 'Lock Simulator',
      catalog: 'Catalog & Audit',
      rules: 'Rules',
      exportCta: 'Export & WASM',
    },
    common: {
      copy: 'Copy',
      copied: 'Copied',
      download: 'Download',
      clear: 'Clear',
      reset: 'Reset',
      close: 'Close',
      all: 'All',
      active: 'Active',
      off: 'Off',
      lines: 'lines',
      themeToLight: 'Switch to light theme',
      themeToDark: 'Switch to dark theme',
      languageLabel: 'Select language',
    },
    playground: {
      scenario: 'Preset',
      customMigration: 'Custom SQL Migration',
      engineLabel: 'Engine',
      engineWasm: 'Go WASM',
      engineTs: 'TS Synced (PG001–PG011)',
      simulateLocks: 'Simulate Lock Impact',
      blocking: 'Blocking',
      clean: 'Clean',
      heaviestLock: 'Heaviest Lock',
      defined: 'Active',
      undefinedTimeout: 'Unset',
      statementsExempt: 'Statements / Exempt',
      stmtCountSuffix: (exempt) => `stmts · ${exempt} exempt`,
      filenameAria: 'Migration filename',
      sqlPlaceholder: '-- Paste your PostgreSQL migration SQL here...',
      suppressHintPrefix: 'Suppress:',
      suppressedCount: (n) => `${n} suppressed`,
      tabFindings: (n) => `Findings (${n})`,
      tabSafeSql: 'Safe SQL',
      tabStatements: (n) => `Statements (${n})`,
      tabFindingJson: 'Finding JSON',
      skippedTitle: 'Rollback file skipped automatically',
      cleanTitle: 'Passed all PG001–PG011 checks',
      cleanBody: (exempt) =>
        exempt > 0
          ? `No locking or table rewrite hazards detected. ${exempt} operation(s) on tables created in the same migration were automatically exempted.`
          : 'No locking or table rewrite hazards detected in this migration.',
      noFindingsForFilter: 'No findings match the selected severity.',
      linePrefix: 'Line',
      remediationLabel: 'Remediation',
      simulateInQueue: 'Simulate in lock queue',
      addIgnorePrefix: 'add',
      safeSqlTitle: 'Safe Migration Rewrite',
      safeSqlDesc:
        'Automatically applies CONCURRENTLY, NOT VALID + VALIDATE, and SET lock_timeout patterns.',
      applyToEditor: 'Apply to Editor',
      colLine: 'Line',
      colStatement: 'Statement',
      colTable: 'Table',
      colLockMode: 'Lock Mode',
      colStatus: 'Status',
      newTableExempt: 'New table exempt',
      statusClean: 'Clean',
      jsonHelperPrefix: 'Exact Go',
      jsonHelperSuffix: 'JSON output:',
    },
    simulator: {
      title: 'PostgreSQL FIFO Lock Queue Simulator',
      subtitle:
        'Visualize PG003 lock-queue amplification when a long-running SELECT overlaps with DDL, and see how SET lock_timeout prevents a production outage.',
      loadFromEditor: 'Load from Editor',
      pickStatement: 'Select a statement from editor...',
      lockModeLabel: 'Migration Lock Mode',
      targetTableLabel: 'Target Table (catalog.Snapshot)',
      rowsAndTraffic: (rows, rps, wps) => `${rows} rows · ~${rps} r/s · ~${wps} w/s`,
      longSelectDuration: 'Long SELECT Duration',
      ddlExecDuration: 'DDL Execution Time',
      lockTimeoutGuard: 'SET lock_timeout Guard',
      timeoutLimit: 'Timeout Limit',
      outcomeLabel: 'Simulation Outcome',
      outcomeFullOutage: 'Full Traffic Outage',
      outcomeWriteOutage: 'Write Queue Blocked',
      outcomeTimeoutProtected: 'Aborted via lock_timeout',
      outcomeSafe: 'Completed Online',
      blockedQueriesLabel: 'Estimated Blocked Queries',
      queriesUnit: 'queries',
      maxQueueWaitLabel: 'Peak Queue Wait',
      p100Latency: 'p100 latency',
      affectedOpsLabel: 'Blocked Operations',
      opsAll: 'SELECT + INSERT/UPDATE/DELETE',
      opsWritesOnly: 'INSERT/UPDATE/DELETE only',
      opsNone: 'None (Online)',
      play: 'Play Simulation',
      pause: 'Pause',
      legendRunning: 'Running',
      legendQueued: 'Waiting in Lock Queue',
      legendHolding: 'DDL Holding Lock',
      laneHeader: 'Session / Query Lane',
      longSelectLane: 'Reporting SELECT (Long)',
      ddlLanePrefix: 'Migration DDL',
      queuedLabel: (sec) => `Queued (${sec}s)`,
      abortedByTimeout: 'canceled by lock_timeout',
      holdingLockLabel: (sec) => `Holding Lock (${sec}s)`,
      blockedBadge: 'Blocked',
      waitedSuffix: (sec) => `waited +${sec}s`,
      noBlockSuffix: 'No block',
      appQueryLabel: (op, num) => `App ${op} #${num}`,
    },
    catalog: {
      title: 'Catalog Snapshot & Health Audit (catalog.json)',
      subtitle:
        'Run pglockvet audit (CAT001–CAT006) against the exact Go catalog.Snapshot schema and tune Hot/Tiny table calibration thresholds.',
      ddlCalibration: 'DDL Calibration',
      tabAudit: (n) => `Audit (${n})`,
      tabTables: (n) => `Tables (${n})`,
      tabObjects: 'Indexes / FKs / Seqs',
      tabRawJson: 'Raw JSON',
      auditCleanTitle: 'Catalog audit clean (CAT001–CAT006)',
      auditCleanDesc:
        'No unindexed foreign keys, invalid/redundant indexes, or near-exhaustion sequences found.',
      colTable: 'Table',
      colClass: 'Calibration Tier',
      colDelete: 'Remove',
      hotLabel: 'Hot Table (>=1M rows or >=512 MiB -> CRITICAL)',
      tinyLabel: 'Tiny Table (<1K rows and <1 MiB -> INFO)',
      standardLabel: 'Standard',
      newTableName: 'Table Name',
      newTablePlaceholder: 'e.g. invoices',
      sizeMiB: 'Size (MiB)',
      addTable: 'Add Table',
      restoreDefaults: 'Restore Defaults',
      downloadCatalog: 'Download catalog.json',
      indexesHeading: (n) => `Indexes (${n}) — CAT002 / CAT003 / CAT004`,
      colIndex: 'Index',
      colTableCols: 'Table / Columns',
      colSize: 'Size',
      sequencesHeading: (n) => `Sequences (${n}) — CAT005 (int2/int4 >70% HIGH, >85% CRITICAL)`,
      colSequence: 'Sequence',
      colTableCol: 'Table.Column',
      colType: 'Type',
      colFillRatio: 'Used Ratio (used_ratio)',
      fksHeading: (n) => `Foreign Keys (${n}) — CAT001 / CAT006`,
      colConstraint: 'Constraint',
      colChild: 'Child',
      colParent: 'Parent',
      colColTypes: 'Column Types',
      jsonValid: 'Valid catalog.Snapshot',
      jsonErrorPrefix: 'Error:',
      jsonNeedTables: '"tables" array is required.',
      jsonInvalidSyntax: 'Invalid JSON syntax.',
    },
    rules: {
      title: 'pglockvet Rule Catalog (PG001–PG011 & CAT001–CAT006)',
      subtitle:
        '11 migration DDL rules (pglockvet check) and 6 production catalog health rules (pglockvet audit).',
      filterAll: 'All (17)',
      searchPlaceholder: 'Search PG003, CAT005, lock...',
      tryInPlayground: 'Try in Playground',
      viewInAudit: 'View in Catalog Audit',
      riskyExample: 'Risky Example',
      safeAlternative: 'Safe Alternative',
      matrixTitle: 'PostgreSQL 8×8 Lock Conflict Matrix',
      matrixSubtitle:
        'Click any row to inspect which concurrent SQL operations conflict with the selected lock mode.',
      matrixColRequested: 'Requested Lock',
      conflictYes: 'Conflict',
      examplesLabel: 'Examples:',
      conflictsCountLabel: 'Conflicting modes:',
    },
    exportModal: {
      title: 'Export & Go WASM Bridge',
      subtitle:
        'Ready-to-drop cmd/pglockvet-wasm/main.go entrypoint, SARIF 2.1.0, GitHub Actions annotations, or PR comment.',
      tabPr: 'PR Comment',
      tabSarif: 'SARIF 2.1.0',
      tabGithub: 'GitHub Format',
      tabCli: 'CLI & Build',
      wasmNote:
        'Drop compiled pglockvet.wasm and wasm_exec.js into public/ and this UI automatically switches to your Go WASM binary.',
    },
    footer: 'pglockvet — PG001–PG011 & CAT001–CAT006',
  },

  ru: {
    nav: {
      playground: 'Песочница',
      simulator: 'Симулятор блокировок',
      catalog: 'Каталог и аудит',
      rules: 'Правила',
      exportCta: 'Экспорт и WASM',
    },
    common: {
      copy: 'Копировать',
      copied: 'Скопировано',
      download: 'Скачать',
      clear: 'Очистить',
      reset: 'Сбросить',
      close: 'Закрыть',
      all: 'Все',
      active: 'Вкл',
      off: 'Выкл',
      lines: 'строк',
      themeToLight: 'Светлая тема',
      themeToDark: 'Тёмная тема',
      languageLabel: 'Выбор языка',
    },
    playground: {
      scenario: 'Сценарий',
      customMigration: 'Пользовательская SQL-миграция',
      engineLabel: 'Движок',
      engineWasm: 'Go WASM',
      engineTs: 'TS Синхр. (PG001–PG011)',
      simulateLocks: 'Симулировать блокировки',
      blocking: 'Блокирует',
      clean: 'Чисто',
      heaviestLock: 'Макс. блокировка',
      defined: 'Задан',
      undefinedTimeout: 'Не задан',
      statementsExempt: 'Операции / Исключения',
      stmtCountSuffix: (exempt) => `опер. · ${exempt} искл.`,
      filenameAria: 'Имя файла миграции',
      sqlPlaceholder: '-- Вставьте SQL-миграцию PostgreSQL...',
      suppressHintPrefix: 'Подавление:',
      suppressedCount: (n) => `подавлено: ${n}`,
      tabFindings: (n) => `Замечания (${n})`,
      tabSafeSql: 'Безопасный SQL',
      tabStatements: (n) => `Операции (${n})`,
      tabFindingJson: 'Finding JSON',
      skippedTitle: 'Файл отката автоматически пропущен',
      cleanTitle: 'Проверка PG001–PG011 пройдена чисто',
      cleanBody: (exempt) =>
        exempt > 0
          ? `Опасных блокировок или перезаписей таблиц не обнаружено. Пропущено ${exempt} опер. для таблиц, созданных в этой же миграции.`
          : 'Опасных блокировок или перезаписей таблиц в этой миграции не обнаружено.',
      noFindingsForFilter: 'Нет замечаний для выбранного уровня важности.',
      linePrefix: 'Строка',
      remediationLabel: 'Исправление (Remediation)',
      simulateInQueue: 'Симулировать в очереди блокировок',
      addIgnorePrefix: 'добавить',
      safeSqlTitle: 'Безопасный вариант миграции',
      safeSqlDesc:
        'Автоматически применяет шаблоны CONCURRENTLY, NOT VALID + VALIDATE и SET lock_timeout.',
      applyToEditor: 'Применить в редактор',
      colLine: 'Строка',
      colStatement: 'Операция',
      colTable: 'Таблица',
      colLockMode: 'Режим блокировки',
      colStatus: 'Статус',
      newTableExempt: 'Новая таблица (искл.)',
      statusClean: 'Чисто',
      jsonHelperPrefix: 'Точный формат Go',
      jsonHelperSuffix: 'JSON:',
    },
    simulator: {
      title: 'Симулятор FIFO-очереди блокировок PostgreSQL',
      subtitle:
        'Посмотрите, как долгий SELECT вызывает лавинную очередь блокировок (PG003) при DDL и как SET lock_timeout предотвращает простой в проде.',
      loadFromEditor: 'Загрузить из редактора',
      pickStatement: 'Выберите операцию из редактора...',
      lockModeLabel: 'Режим блокировки миграции',
      targetTableLabel: 'Целевая таблица (catalog.Snapshot)',
      rowsAndTraffic: (rows, rps, wps) => `${rows} строк · ~${rps} r/s · ~${wps} w/s`,
      longSelectDuration: 'Длительность долгого SELECT',
      ddlExecDuration: 'Время выполнения DDL',
      lockTimeoutGuard: 'Защита SET lock_timeout',
      timeoutLimit: 'Лимит ожидания',
      outcomeLabel: 'Результат симуляции',
      outcomeFullOutage: 'Полный простой трафика',
      outcomeWriteOutage: 'Очередь записи заблокирована',
      outcomeTimeoutProtected: 'Отменено по lock_timeout',
      outcomeSafe: 'Выполнено без простоя',
      blockedQueriesLabel: 'Заблокировано запросов (оценка)',
      queriesUnit: 'запросов',
      maxQueueWaitLabel: 'Макс. ожидание в очереди',
      p100Latency: 'p100 задержка',
      affectedOpsLabel: 'Затронутые операции',
      opsAll: 'SELECT + INSERT/UPDATE/DELETE',
      opsWritesOnly: 'Только INSERT/UPDATE/DELETE',
      opsNone: 'Нет (Онлайн)',
      play: 'Запустить',
      pause: 'Пауза',
      legendRunning: 'Выполняется',
      legendQueued: 'В очереди блокировок',
      legendHolding: 'DDL удерживает блокировку',
      laneHeader: 'Сессия / Канал запроса',
      longSelectLane: 'Аналитический SELECT (долгий)',
      ddlLanePrefix: 'DDL-миграция',
      queuedLabel: (sec) => `В очереди (${sec}с)`,
      abortedByTimeout: 'отменено по lock_timeout',
      holdingLockLabel: (sec) => `Удерживает (${sec}с)`,
      blockedBadge: 'Блок',
      waitedSuffix: (sec) => `ждал +${sec}с`,
      noBlockSuffix: 'Без блокировки',
      appQueryLabel: (op, num) => `Приложение ${op} #${num}`,
    },
    catalog: {
      title: 'Снимок каталога и аудит здоровья (catalog.json)',
      subtitle:
        'Запускайте pglockvet audit (CAT001–CAT006) по точной структуре Go catalog.Snapshot и настраивайте пороги Hot/Tiny таблиц.',
      ddlCalibration: 'Калибровка DDL',
      tabAudit: (n) => `Аудит (${n})`,
      tabTables: (n) => `Таблицы (${n})`,
      tabObjects: 'Индексы / FK / Seq',
      tabRawJson: 'Исходный JSON',
      auditCleanTitle: 'Аудит каталога чист (CAT001–CAT006)',
      auditCleanDesc:
        'Неиндексированных FK, невалидных/избыточных индексов и переполненных sequence не найдено.',
      colTable: 'Таблица',
      colClass: 'Класс калибровки',
      colDelete: 'Удалить',
      hotLabel: 'Hot Table (>=1M строк или >=512 MiB -> CRITICAL)',
      tinyLabel: 'Tiny Table (<1K строк и <1 MiB -> INFO)',
      standardLabel: 'Стандартная',
      newTableName: 'Имя таблицы',
      newTablePlaceholder: 'напр. invoices',
      sizeMiB: 'Размер (MiB)',
      addTable: 'Добавить таблицу',
      restoreDefaults: 'Сбросить по умолчанию',
      downloadCatalog: 'Скачать catalog.json',
      indexesHeading: (n) => `Индексы (${n}) — CAT002 / CAT003 / CAT004`,
      colIndex: 'Индекс',
      colTableCols: 'Таблица / Колонки',
      colSize: 'Размер',
      sequencesHeading: (n) => `Sequences (${n}) — CAT005 (int2/int4 >70% HIGH, >85% CRITICAL)`,
      colSequence: 'Sequence',
      colTableCol: 'Таблица.Колонка',
      colType: 'Тип',
      colFillRatio: 'Заполненность (used_ratio)',
      fksHeading: (n) => `Внешние ключи (${n}) — CAT001 / CAT006`,
      colConstraint: 'Ограничение',
      colChild: 'Дочерняя',
      colParent: 'Родительская',
      colColTypes: 'Типы колонок',
      jsonValid: 'Валидный catalog.Snapshot',
      jsonErrorPrefix: 'Ошибка:',
      jsonNeedTables: 'Требуется массив "tables".',
      jsonInvalidSyntax: 'Некорректный синтаксис JSON.',
    },
    rules: {
      title: 'Каталог правил pglockvet (PG001–PG011 и CAT001–CAT006)',
      subtitle:
        '11 правил DDL-миграций (pglockvet check) и 6 правил аудита каталога (pglockvet audit).',
      filterAll: 'Все (17)',
      searchPlaceholder: 'Поиск PG003, CAT005, блокировки...',
      tryInPlayground: 'Открыть в песочнице',
      viewInAudit: 'Открыть в аудите каталога',
      riskyExample: 'Опасный пример',
      safeAlternative: 'Безопасный вариант',
      matrixTitle: 'Матрица конфликтов блокировок PostgreSQL 8×8',
      matrixSubtitle:
        'Нажмите на любую строку, чтобы увидеть, какие параллельные SQL-операции конфликтуют с выбранным режимом.',
      matrixColRequested: 'Запрашиваемая блокировка',
      conflictYes: 'Конфликт',
      examplesLabel: 'Примеры:',
      conflictsCountLabel: 'Конфликтующих режимов:',
    },
    exportModal: {
      title: 'Экспорт и мост Go WASM',
      subtitle:
        'Готовая точка входа cmd/pglockvet-wasm/main.go, отчёт SARIF 2.1.0, аннотации GitHub Actions и комментарий для PR.',
      tabPr: 'Комментарий PR',
      tabSarif: 'SARIF 2.1.0',
      tabGithub: 'Формат GitHub',
      tabCli: 'CLI и сборка',
      wasmNote:
        'Поместите собранные pglockvet.wasm и wasm_exec.js в public/, и интерфейс автоматически переключится на ваш Go WASM движок.',
    },
    footer: 'pglockvet — PG001–PG011 и CAT001–CAT006',
  },
};
