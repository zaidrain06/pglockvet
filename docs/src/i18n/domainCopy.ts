import { Locale } from './translations';
import { LockMode } from '../engine/types';

export const LOCK_MODE_EXAMPLES_I18N: Record<
  Locale,
  Record<Exclude<LockMode, 'NONE' | 'RUNTIME_ERROR'>, string>
> = {
  tr: {
    'ACCESS SHARE': 'SELECT sorguları',
    'ROW SHARE': 'SELECT FOR UPDATE / FOR SHARE',
    'ROW EXCLUSIVE': 'INSERT, UPDATE, DELETE, MERGE',
    'SHARE UPDATE EXCLUSIVE': 'VACUUM, CREATE INDEX CONCURRENTLY, VALIDATE CONSTRAINT, ATTACH PARTITION',
    'SHARE': 'CREATE INDEX (CONCURRENTLY olmadan)',
    'SHARE ROW EXCLUSIVE': 'CREATE TRIGGER, ADD FOREIGN KEY, ENABLE/DISABLE TRIGGER',
    'EXCLUSIVE': 'REFRESH MATERIALIZED VIEW CONCURRENTLY',
    'ACCESS EXCLUSIVE': 'ALTER TABLE, DROP INDEX, TRUNCATE, LOCK TABLE',
  },
  en: {
    'ACCESS SHARE': 'SELECT queries',
    'ROW SHARE': 'SELECT FOR UPDATE / FOR SHARE',
    'ROW EXCLUSIVE': 'INSERT, UPDATE, DELETE, MERGE',
    'SHARE UPDATE EXCLUSIVE': 'VACUUM, CREATE INDEX CONCURRENTLY, VALIDATE CONSTRAINT, ATTACH PARTITION',
    'SHARE': 'CREATE INDEX (without CONCURRENTLY)',
    'SHARE ROW EXCLUSIVE': 'CREATE TRIGGER, ADD FOREIGN KEY, ENABLE/DISABLE TRIGGER',
    'EXCLUSIVE': 'REFRESH MATERIALIZED VIEW CONCURRENTLY',
    'ACCESS EXCLUSIVE': 'ALTER TABLE, DROP INDEX, TRUNCATE, LOCK TABLE',
  },
  ru: {
    'ACCESS SHARE': 'Запросы SELECT',
    'ROW SHARE': 'SELECT FOR UPDATE / FOR SHARE',
    'ROW EXCLUSIVE': 'INSERT, UPDATE, DELETE, MERGE',
    'SHARE UPDATE EXCLUSIVE': 'VACUUM, CREATE INDEX CONCURRENTLY, VALIDATE CONSTRAINT, ATTACH PARTITION',
    'SHARE': 'CREATE INDEX (без CONCURRENTLY)',
    'SHARE ROW EXCLUSIVE': 'CREATE TRIGGER, ADD FOREIGN KEY, ENABLE/DISABLE TRIGGER',
    'EXCLUSIVE': 'REFRESH MATERIALIZED VIEW CONCURRENTLY',
    'ACCESS EXCLUSIVE': 'ALTER TABLE, DROP INDEX, TRUNCATE, LOCK TABLE',
  },
};

export const PRESET_TITLES_I18N: Record<Locale, Record<string, { title: string; description: string }>> = {
  tr: {
    'hot-orders-real': {
      title: 'Sıcak Tablo + Minik Tablo Kalibrasyonu',
      description:
        'orders (14.2M satır -> CRITICAL) ve feature_flags (340 satır -> INFO) üzerindeki katalog kalibrasyonu.',
    },
    'tx-volatile-partition': {
      title: 'Transaction, Volatile Default & Partition',
      description: 'BEGIN içinde CONCURRENTLY (PG002), RANDOM() rewrite (PG007), ATTACH PARTITION (PG010) ve TRIGGER (PG011).',
    },
    'goose-down-and-ignore': {
      title: 'Yeni Tablo Muafiyeti, Ignore & Down Skip',
      description: 'Yeni yaratılan tablo muafiyeti, -- pglockvet-ignore: PG003 ve -- +goose Down atlanması.',
    },
    'safe-production-migration': {
      title: 'Temiz Üretim Migration (0 Bulgu)',
      description: 'PG001–PG011 kurallarının tamamından sıfır bulguyla geçen üretim şablonu.',
    },
  },
  en: {
    'hot-orders-real': {
      title: 'Hot Table + Tiny Table Calibration',
      description:
        'Live catalog calibration across orders (14.2M rows -> CRITICAL) and feature_flags (340 rows -> INFO).',
    },
    'tx-volatile-partition': {
      title: 'Transaction, Volatile Default & Partition',
      description: 'CONCURRENTLY in BEGIN (PG002), RANDOM() rewrite (PG007), ATTACH PARTITION (PG010), and TRIGGER (PG011).',
    },
    'goose-down-and-ignore': {
      title: 'New Table Exemption, Ignore & Down Skip',
      description: 'Same-migration table exemption, -- pglockvet-ignore: PG003 directive, and -- +goose Down skipping.',
    },
    'safe-production-migration': {
      title: 'Clean Production Migration (0 Findings)',
      description: 'Zero-downtime reference template passing all PG001–PG011 checks cleanly.',
    },
  },
  ru: {
    'hot-orders-real': {
      title: 'Калибровка Hot и Tiny таблиц',
      description:
        'Калибровка по каталогу: orders (14.2M строк -> CRITICAL) и feature_flags (340 строк -> INFO).',
    },
    'tx-volatile-partition': {
      title: 'Транзакция, Volatile Default и Partition',
      description: 'CONCURRENTLY в BEGIN (PG002), перезапись RANDOM() (PG007), ATTACH PARTITION (PG010) и TRIGGER (PG011).',
    },
    'goose-down-and-ignore': {
      title: 'Новая таблица, Ignore и пропуск Down',
      description: 'Исключение новой таблицы, директива -- pglockvet-ignore: PG003 и пропуск секции -- +goose Down.',
    },
    'safe-production-migration': {
      title: 'Чистая прод-миграция (0 замечаний)',
      description: 'Эталонный шаблон без простоя, проходящий все правила PG001–PG011.',
    },
  },
};

export const RULE_TEXTS_I18N: Record<
  Locale,
  Record<string, { name: string; whyDangerous: string }>
> = {
  tr: {
    PG001: {
      name: 'CONCURRENTLY olmadan CREATE / DROP INDEX',
      whyDangerous:
        'CREATE INDEX tablo üzerinde SHARE kilidi alır ve tüm INSERT/UPDATE/DELETE sorgularını durdurur. DROP INDEX ise ACCESS EXCLUSIVE kilidi ile hem okuma hem yazmaları bloke eder.',
    },
    PG002: {
      name: 'Transaction bloğu içinde CONCURRENTLY veya VACUUM',
      whyDangerous:
        'PostgreSQL bu ifadeleri transaction bloğu içinde anında runtime hatasıyla reddeder ve migration pipeline başarısız olur.',
    },
    PG003: {
      name: 'Aktif lock_timeout olmadan ALTER TABLE',
      whyDangerous:
        'ALTER TABLE aktif bir uzun SELECT sorgusunu beklerken FIFO kilit kuyruğunda arkasından gelen tüm yeni SELECT/INSERT/UPDATE isteklerini engeller. Sıcak tablolarda CRITICAL seviyesine yükselir, minik tablolarda INFO seviyesine iner.',
    },
    PG004: {
      name: 'ALTER COLUMN ... TYPE tam tablo yeniden yazımı',
      whyDangerous:
        'Büyük tablolarda tam disk yeniden yazımı saniyeler veya dakikalar boyunca tüm okuma ve yazma trafiğini tamamen keser.',
    },
    PG005: {
      name: 'NOT VALID olmadan FOREIGN KEY veya CHECK kısıtı',
      whyDangerous:
        'ADD CONSTRAINT ... FOREIGN KEY her iki tabloda SHARE ROW EXCLUSIVE kilidi tutarken, CHECK kısıtı ACCESS EXCLUSIVE kilidi altında tüm mevcut satırları tarar.',
    },
    PG006: {
      name: 'Doğrulanmış CHECK olmadan SET NOT NULL',
      whyDangerous:
        'Tabloda önceden doğrulanmış bir CHECK (col IS NOT NULL) kısıtı yoksa PostgreSQL tüm satırları ACCESS EXCLUSIVE kilidi tutarken tarar.',
    },
    PG007: {
      name: 'Volatile DEFAULT değerli ADD COLUMN',
      whyDangerous:
        'PostgreSQL 11+ sabit DEFAULT değerleri metadata-only işlese de, volatile fonksiyonlar her satır için ayrı hesaplandığından ACCESS EXCLUSIVE kilidi altında tam tablo rewrite tetikler.',
    },
    PG008: {
      name: 'Destekleyici öncül indeksi olmayan Foreign Key',
      whyDangerous:
        'Parent tabloda DELETE veya anahtar UPDATE yapıldığında child tabloda sequential scan gerçekleşir; zincirleme kilit ve deadlock riski büyür.',
    },
    PG009: {
      name: 'Migration içinde TRUNCATE veya LOCK TABLE',
      whyDangerous:
        'Üretim migration dosyasında TRUNCATE veya LOCK TABLE çalıştırılması tüm eşzamanlı sorguları bloke eder ve kilit kuyruğunu şişirir.',
    },
    PG010: {
      name: 'Doğrulanmış CHECK kısıtı olmadan ATTACH PARTITION',
      whyDangerous:
        'Hedef partition üzerinde sınır koşulunu kanıtlayan önceden doğrulanmış CHECK yoksa PostgreSQL bölüm bağlama sırasında tam tarama yapar.',
    },
    PG011: {
      name: 'lock_timeout olmadan CREATE / ENABLE / DISABLE TRIGGER',
      whyDangerous:
        'CREATE TRIGGER ve ALTER TABLE ... ENABLE/DISABLE TRIGGER tablo üzerinde SHARE ROW EXCLUSIVE kilidi alır (CREATE EVENT TRIGGER muaftır).',
    },
    CAT001: {
      name: 'İndekssiz Foreign Key (Catalog Audit)',
      whyDangerous:
        'Referans tabloda silme veya PK güncellemesi yapıldığında child tabloda tam tarama yapılır ve kilit beklemesi büyür.',
    },
    CAT002: {
      name: 'Geçersiz (Invalid) İndeksler',
      whyDangerous:
        'Yarıda kalan CREATE INDEX CONCURRENTLY işlemlerinden kalan geçersiz indeksler sorgularda kullanılmaz ama her yazmada bakım maliyeti üretir.',
    },
    CAT003: {
      name: 'Fazlalık (Redundant) Sol-Önek İndeksler',
      whyDangerous:
        '(user_id) indeksi varken (user_id, created_at) indeksi zaten (user_id) sorgularını karşılar; fazlalık indeks yazma ve VACUUM maliyetini artırır.',
    },
    CAT004: {
      name: 'Kullanılmayan Şişkin İndeksler',
      whyDangerous:
        'Hiç okunmayan büyük indeksler bellek (shared_buffers), disk ve yazma I/O kapasitesini gereksiz yere tüketir.',
    },
    CAT005: {
      name: '32-Bit / 16-Bit Sequence Tükenme Riski',
      whyDangerous:
        '32-bit integer (2.14 milyar) sınırına ulaşıldığında tabloya tüm yeni INSERT işlemleri "integer out of range" hatasıyla tamamen durur.',
    },
    CAT006: {
      name: 'Uyumsuz Foreign Key Tamsayı Genişlikleri',
      whyDangerous:
        'Child sütun parent sütundan darsa (int4 -> int8) parent 2.14 milyarı geçtiğinde kayıt eklenemez (HIGH). Child daha genişse (int8 -> int4) planlama verimsizliği oluşur (MEDIUM).',
    },
  },
  en: {
    PG001: {
      name: 'CREATE / DROP INDEX without CONCURRENTLY',
      whyDangerous:
        'CREATE INDEX acquires a SHARE lock blocking all INSERT/UPDATE/DELETE writes. DROP INDEX acquires ACCESS EXCLUSIVE blocking both reads and writes.',
    },
    PG002: {
      name: 'CONCURRENTLY or VACUUM inside a transaction block',
      whyDangerous:
        'PostgreSQL immediately rejects CREATE/DROP INDEX CONCURRENTLY and VACUUM inside an explicit BEGIN...COMMIT block with a runtime error.',
    },
    PG003: {
      name: 'ALTER TABLE without active lock_timeout',
      whyDangerous:
        'While ALTER TABLE waits behind a long-running SELECT, every subsequent SELECT/INSERT/UPDATE queues behind it in PostgreSQL FIFO lock queue. Escalates to CRITICAL on hot tables and drops to INFO on tiny tables.',
    },
    PG004: {
      name: 'ALTER COLUMN ... TYPE full-table rewrite',
      whyDangerous:
        'Rewriting table pages and indexes under ACCESS EXCLUSIVE halts all reads and writes for seconds or minutes on large tables.',
    },
    PG005: {
      name: 'ADD CONSTRAINT FOREIGN KEY or CHECK without NOT VALID',
      whyDangerous:
        'Validating existing rows inline holds SHARE ROW EXCLUSIVE on both tables for foreign keys or ACCESS EXCLUSIVE for CHECK constraints.',
    },
    PG006: {
      name: 'SET NOT NULL without pre-validated CHECK',
      whyDangerous:
        'Without a pre-validated CHECK (col IS NOT NULL) constraint, PostgreSQL performs a full table scan while holding ACCESS EXCLUSIVE.',
    },
    PG007: {
      name: 'ADD COLUMN with volatile DEFAULT expression',
      whyDangerous:
        'Although PG 11+ handles constant defaults as metadata-only, volatile expressions like RANDOM() or CLOCK_TIMESTAMP() force a full table rewrite under ACCESS EXCLUSIVE.',
    },
    PG008: {
      name: 'Foreign Key without supporting leading index',
      whyDangerous:
        'Deleting or updating parent keys triggers sequential scans on the child table, amplifying lock contention and deadlocks.',
    },
    PG009: {
      name: 'TRUNCATE or explicit LOCK TABLE in migrations',
      whyDangerous:
        'TRUNCATE and LOCK TABLE request ACCESS EXCLUSIVE directly, blocking all concurrent queries on the table.',
    },
    PG010: {
      name: 'ATTACH PARTITION without pre-validated CHECK constraint',
      whyDangerous:
        'Without a matching pre-validated CHECK constraint proving partition bounds, PostgreSQL scans the entire child table during attach.',
    },
    PG011: {
      name: 'CREATE / ENABLE / DISABLE TRIGGER without lock_timeout',
      whyDangerous:
        'Table-level trigger DDL acquires SHARE ROW EXCLUSIVE without timeout protection (database-level CREATE EVENT TRIGGER is exempt).',
    },
    CAT001: {
      name: 'Unindexed Foreign Keys (Catalog Audit)',
      whyDangerous:
        'Missing leading indexes on foreign key columns cause sequential scans and cascading lock contention on parent DELETE/UPDATE.',
    },
    CAT002: {
      name: 'Invalid Indexes',
      whyDangerous:
        'Indexes with is_valid = false left behind by failed CONCURRENTLY builds cannot serve queries yet still add write and disk overhead.',
    },
    CAT003: {
      name: 'Redundant Left-Prefix Indexes',
      whyDangerous:
        'An index on (user_id) is fully covered by (user_id, created_at) with the same access method, wasting write I/O and VACUUM work.',
    },
    CAT004: {
      name: 'Unused Bloated Indexes',
      whyDangerous:
        'Non-unique indexes with 0 scans above minUnusedMB (default 16 MiB) waste shared_buffers, disk, and write throughput.',
    },
    CAT005: {
      name: '32-Bit / 16-Bit Sequence Exhaustion',
      whyDangerous:
        'Once an int4 (2.14B) or int2 sequence hits its maximum capacity, every new INSERT fails immediately with "integer out of range".',
    },
    CAT006: {
      name: 'Mismatched Foreign Key Integer Widths',
      whyDangerous:
        'When the child FK column is narrower than parent (int4 -> int8), inserts fail once parent exceeds 2.14B (HIGH). Wider child columns hurt planner efficiency (MEDIUM).',
    },
  },
  ru: {
    PG001: {
      name: 'CREATE / DROP INDEX без CONCURRENTLY',
      whyDangerous:
        'CREATE INDEX берёт блокировку SHARE и останавливает все INSERT/UPDATE/DELETE. DROP INDEX берёт ACCESS EXCLUSIVE, блокируя и чтение, и запись.',
    },
    PG002: {
      name: 'CONCURRENTLY или VACUUM внутри транзакции',
      whyDangerous:
        'PostgreSQL немедленно отклоняет CREATE/DROP INDEX CONCURRENTLY и VACUUM внутри явного блока BEGIN...COMMIT с ошибкой выполнения.',
    },
    PG003: {
      name: 'ALTER TABLE без активного lock_timeout',
      whyDangerous:
        'Пока ALTER TABLE ждёт завершения долгого SELECT, все новые SELECT/INSERT/UPDATE выстраиваются за ним в FIFO-очереди блокировок. На горячих таблицах повышается до CRITICAL, на маленьких снижается до INFO.',
    },
    PG004: {
      name: 'Полная перезапись таблицы при ALTER COLUMN ... TYPE',
      whyDangerous:
        'Перезапись страниц таблицы и индексов под ACCESS EXCLUSIVE полностью останавливает чтение и запись на больших таблицах.',
    },
    PG005: {
      name: 'FOREIGN KEY или CHECK без NOT VALID',
      whyDangerous:
        'Проверка существующих строк удерживает SHARE ROW EXCLUSIVE на обеих таблицах для FK или ACCESS EXCLUSIVE для CHECK.',
    },
    PG006: {
      name: 'SET NOT NULL без предварительно проверенного CHECK',
      whyDangerous:
        'Без валидированного CHECK (col IS NOT NULL) PostgreSQL сканирует всю таблицу целиком под блокировкой ACCESS EXCLUSIVE.',
    },
    PG007: {
      name: 'ADD COLUMN с volatile-выражением в DEFAULT',
      whyDangerous:
        'Хотя PG 11+ применяет константные DEFAULT мгновенно, volatile-функции (RANDOM(), CLOCK_TIMESTAMP()) вызывают полную перезапись таблицы под ACCESS EXCLUSIVE.',
    },
    PG008: {
      name: 'Foreign Key без ведущего индекса',
      whyDangerous:
        'Удаление или обновление ключа в родительской таблице запускает sequential scan по дочерней таблице и усиливает конкуренцию блокировок.',
    },
    PG009: {
      name: 'TRUNCATE или явный LOCK TABLE в миграции',
      whyDangerous:
        'TRUNCATE и LOCK TABLE напрямую запрашивают ACCESS EXCLUSIVE, останавливая все параллельные запросы к таблице.',
    },
    PG010: {
      name: 'ATTACH PARTITION без проверенного CHECK',
      whyDangerous:
        'Без предварительно проверенного CHECK с границами секции PostgreSQL полностью сканирует дочернюю таблицу при подключении.',
    },
    PG011: {
      name: 'CREATE / ENABLE / DISABLE TRIGGER без lock_timeout',
      whyDangerous:
        'DDL табличных триггеров берёт SHARE ROW EXCLUSIVE без защиты по таймауту (CREATE EVENT TRIGGER уровня БД исключён).',
    },
    CAT001: {
      name: 'Неиндексированные Foreign Keys (Аудит каталога)',
      whyDangerous:
        'Отсутствие ведущего индекса по колонкам FK вызывает полное сканирование дочерней таблицы при DELETE/UPDATE родителя.',
    },
    CAT002: {
      name: 'Невалидные индексы (is_valid = false)',
      whyDangerous:
        'Индексы после прерванного CREATE INDEX CONCURRENTLY не используются планировщиком, но тратят диск и замедляют запись.',
    },
    CAT003: {
      name: 'Избыточные лево-префиксные индексы',
      whyDangerous:
        'Индекс (user_id) полностью покрывается индексом (user_id, created_at) с тем же методом доступа и зря нагружает запись и VACUUM.',
    },
    CAT004: {
      name: 'Неиспользуемые раздутые индексы',
      whyDangerous:
        'Неуникальные индексы с 0 сканирований крупнее minUnusedMB (по умолчанию 16 MiB) впустую расходуют shared_buffers и диск.',
    },
    CAT005: {
      name: 'Риск исчерпания 32-битного / 16-битного Sequence',
      whyDangerous:
        'При достижении предела int4 (2.14 млрд) все новые INSERT в таблицу немедленно падают с ошибкой «integer out of range».',
    },
    CAT006: {
      name: 'Несовпадение разрядности целых типов FK',
      whyDangerous:
        'Если дочерняя колонка уже родительской (int4 -> int8), вставка сломается после 2.14 млрд (HIGH). Если шире (int8 -> int4) — страдает планировщик (MEDIUM).',
    },
  },
};
