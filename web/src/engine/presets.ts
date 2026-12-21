import { LockMode, MigrationPreset, RuleDefinition, Snapshot } from './types';

export const DEFAULT_SNAPSHOT: Snapshot = {
  captured_at: '2026-12-21T09:30:00Z',
  server_version: 'PostgreSQL 16.4',
  tables: [
    {
      schema: 'public',
      name: 'orders',
      live_rows: 14_200_000,
      dead_rows: 185_000,
      total_bytes: 8_450_000_000, // ~7.87 GiB (Hot)
    },
    {
      schema: 'public',
      name: 'payments',
      live_rows: 6_450_000,
      dead_rows: 42_000,
      total_bytes: 3_820_000_000, // ~3.56 GiB (Hot)
    },
    {
      schema: 'public',
      name: 'users',
      live_rows: 1_840_000,
      dead_rows: 11_200,
      total_bytes: 1_280_000_000, // ~1.19 GiB (Hot)
    },
    {
      schema: 'public',
      name: 'audit_logs',
      live_rows: 52_000_000,
      dead_rows: 910_000,
      total_bytes: 21_500_000_000, // ~20 GiB (Hot)
    },
    {
      schema: 'public',
      name: 'feature_flags',
      live_rows: 340,
      dead_rows: 4,
      total_bytes: 262_144, // 256 KiB (Tiny -> downgrades PG003/PG005/PG006 to INFO)
    },
  ],
  indexes: [
    {
      schema: 'public',
      table: 'orders',
      name: 'orders_pkey',
      access_method: 'btree',
      columns: ['id'],
      is_unique: true,
      is_primary: true,
      is_valid: true,
      is_partial: false,
      scans: 18_420_000,
      size_bytes: 412_000_000,
    },
    {
      schema: 'public',
      table: 'orders',
      name: 'idx_orders_user_id',
      access_method: 'btree',
      columns: ['user_id'],
      is_unique: false,
      is_primary: false,
      is_valid: true,
      is_partial: false,
      scans: 224_100,
      size_bytes: 318_000_000,
    },
    {
      // Redundant left-prefix superseding idx_orders_user_id (triggers CAT003!)
      schema: 'public',
      table: 'orders',
      name: 'idx_orders_user_id_created_at',
      access_method: 'btree',
      columns: ['user_id', 'created_at'],
      is_unique: false,
      is_primary: false,
      is_valid: true,
      is_partial: false,
      scans: 5_120_000,
      size_bytes: 492_000_000,
    },
    {
      // Unused bloated index >= 16 MiB (triggers CAT004!)
      schema: 'public',
      table: 'orders',
      name: 'idx_orders_legacy_promo_code',
      access_method: 'btree',
      columns: ['legacy_promo_code'],
      is_unique: false,
      is_primary: false,
      is_valid: true,
      is_partial: false,
      scans: 0,
      size_bytes: 184_549_376, // 176 MiB
    },
    {
      // Invalid index from failed CONCURRENTLY build (triggers CAT002!)
      schema: 'public',
      table: 'payments',
      name: 'idx_payments_provider_ref_invalid',
      access_method: 'btree',
      columns: ['provider_ref'],
      is_unique: false,
      is_primary: false,
      is_valid: false,
      is_partial: false,
      scans: 0,
      size_bytes: 96_468_992,
    },
    {
      schema: 'public',
      table: 'payments',
      name: 'payments_pkey',
      access_method: 'btree',
      columns: ['id'],
      is_unique: true,
      is_primary: true,
      is_valid: true,
      is_partial: false,
      scans: 9_800_000,
      size_bytes: 210_000_000,
    },
    {
      schema: 'public',
      table: 'users',
      name: 'users_pkey',
      access_method: 'btree',
      columns: ['id'],
      is_unique: true,
      is_primary: true,
      is_valid: true,
      is_partial: false,
      scans: 31_500_000,
      size_bytes: 88_000_000,
    },
  ],
  foreign_keys: [
    {
      // Indexed by idx_orders_user_id_created_at
      schema: 'public',
      table: 'orders',
      name: 'fk_orders_user_id',
      columns: ['user_id'],
      ref_schema: 'public',
      ref_table: 'users',
      is_valid: true,
      column_types: ['int8'],
      ref_column_types: ['int8'],
    },
    {
      // Unindexed FK (CAT001) + Mismatched integer width int4 -> int8 (CAT006 HIGH!)
      schema: 'public',
      table: 'payments',
      name: 'fk_payments_order_id',
      columns: ['order_id'],
      ref_schema: 'public',
      ref_table: 'orders',
      is_valid: true,
      column_types: ['int4'],
      ref_column_types: ['int8'],
    },
  ],
  sequences: [
    {
      // 88.2% of int4 max capacity -> CAT005 CRITICAL!
      schema: 'public',
      table: 'audit_logs',
      column: 'id',
      sequence: 'audit_logs_id_seq',
      column_type: 'int4',
      last_value: 1_894_200_000,
      max_capacity: 2_147_483_647,
      used_ratio: 0.882,
    },
    {
      // 74.1% of int4 max capacity -> CAT005 HIGH!
      schema: 'public',
      table: 'payments',
      column: 'id',
      sequence: 'payments_id_seq',
      column_type: 'int4',
      last_value: 1_591_285_382,
      max_capacity: 2_147_483_647,
      used_ratio: 0.741,
    },
    {
      schema: 'public',
      table: 'orders',
      column: 'id',
      sequence: 'orders_id_seq',
      column_type: 'int8',
      last_value: 14_200_000,
      max_capacity: 9_223_372_036_854_775_807,
      used_ratio: 0.0000000000015,
    },
  ],
};

export const LOCK_MODES_ORDER: Exclude<LockMode, 'NONE' | 'RUNTIME_ERROR'>[] = [
  'ACCESS SHARE',
  'ROW SHARE',
  'ROW EXCLUSIVE',
  'SHARE UPDATE EXCLUSIVE',
  'SHARE',
  'SHARE ROW EXCLUSIVE',
  'EXCLUSIVE',
  'ACCESS EXCLUSIVE',
];

export const PG_LOCK_CONFLICTS: Record<
  Exclude<LockMode, 'NONE' | 'RUNTIME_ERROR'>,
  Record<Exclude<LockMode, 'NONE' | 'RUNTIME_ERROR'>, boolean>
> = {
  'ACCESS SHARE': {
    'ACCESS SHARE': false,
    'ROW SHARE': false,
    'ROW EXCLUSIVE': false,
    'SHARE UPDATE EXCLUSIVE': false,
    'SHARE': false,
    'SHARE ROW EXCLUSIVE': false,
    'EXCLUSIVE': false,
    'ACCESS EXCLUSIVE': true,
  },
  'ROW SHARE': {
    'ACCESS SHARE': false,
    'ROW SHARE': false,
    'ROW EXCLUSIVE': false,
    'SHARE UPDATE EXCLUSIVE': false,
    'SHARE': false,
    'SHARE ROW EXCLUSIVE': false,
    'EXCLUSIVE': true,
    'ACCESS EXCLUSIVE': true,
  },
  'ROW EXCLUSIVE': {
    'ACCESS SHARE': false,
    'ROW SHARE': false,
    'ROW EXCLUSIVE': false,
    'SHARE UPDATE EXCLUSIVE': false,
    'SHARE': true,
    'SHARE ROW EXCLUSIVE': true,
    'EXCLUSIVE': true,
    'ACCESS EXCLUSIVE': true,
  },
  'SHARE UPDATE EXCLUSIVE': {
    'ACCESS SHARE': false,
    'ROW SHARE': false,
    'ROW EXCLUSIVE': false,
    'SHARE UPDATE EXCLUSIVE': true,
    'SHARE': true,
    'SHARE ROW EXCLUSIVE': true,
    'EXCLUSIVE': true,
    'ACCESS EXCLUSIVE': true,
  },
  'SHARE': {
    'ACCESS SHARE': false,
    'ROW SHARE': false,
    'ROW EXCLUSIVE': true,
    'SHARE UPDATE EXCLUSIVE': true,
    'SHARE': false,
    'SHARE ROW EXCLUSIVE': true,
    'EXCLUSIVE': true,
    'ACCESS EXCLUSIVE': true,
  },
  'SHARE ROW EXCLUSIVE': {
    'ACCESS SHARE': false,
    'ROW SHARE': false,
    'ROW EXCLUSIVE': true,
    'SHARE UPDATE EXCLUSIVE': true,
    'SHARE': true,
    'SHARE ROW EXCLUSIVE': true,
    'EXCLUSIVE': true,
    'ACCESS EXCLUSIVE': true,
  },
  'EXCLUSIVE': {
    'ACCESS SHARE': false,
    'ROW SHARE': true,
    'ROW EXCLUSIVE': true,
    'SHARE UPDATE EXCLUSIVE': true,
    'SHARE': true,
    'SHARE ROW EXCLUSIVE': true,
    'EXCLUSIVE': true,
    'ACCESS EXCLUSIVE': true,
  },
  'ACCESS EXCLUSIVE': {
    'ACCESS SHARE': true,
    'ROW SHARE': true,
    'ROW EXCLUSIVE': true,
    'SHARE UPDATE EXCLUSIVE': true,
    'SHARE': true,
    'SHARE ROW EXCLUSIVE': true,
    'EXCLUSIVE': true,
    'ACCESS EXCLUSIVE': true,
  },
};

export const LOCK_MODE_EXAMPLES: Record<Exclude<LockMode, 'NONE' | 'RUNTIME_ERROR'>, string> = {
  'ACCESS SHARE': 'SELECT sorguları',
  'ROW SHARE': 'SELECT FOR UPDATE / FOR SHARE',
  'ROW EXCLUSIVE': 'INSERT, UPDATE, DELETE, MERGE',
  'SHARE UPDATE EXCLUSIVE': 'VACUUM, CREATE INDEX CONCURRENTLY, VALIDATE CONSTRAINT, ATTACH PARTITION',
  'SHARE': 'CREATE INDEX (CONCURRENTLY olmadan)',
  'SHARE ROW EXCLUSIVE': 'CREATE TRIGGER, ADD FOREIGN KEY, ENABLE/DISABLE TRIGGER',
  'EXCLUSIVE': 'REFRESH MATERIALIZED VIEW CONCURRENTLY',
  'ACCESS EXCLUSIVE': 'ALTER TABLE, DROP INDEX, TRUNCATE, LOCK TABLE',
};

export const RULE_CATALOG: RuleDefinition[] = [
  // Migration DDL Rules (PG001 - PG011)
  {
    id: 'PG001',
    category: 'migration',
    name: 'CONCURRENTLY olmadan CREATE / DROP INDEX',
    defaultSeverity: 'CRITICAL',
    lockMode: 'SHARE / ACCESS EXCLUSIVE',
    summary: 'Mevcut tabloda CONCURRENTLY olmadan indeks oluşturmak yazmaları, silmek ise tüm trafiği bloke eder.',
    whyDangerous:
      'CREATE INDEX tablo üzerinde SHARE kilidi alır ve tüm INSERT/UPDATE/DELETE sorgularını durdurur. DROP INDEX ise ACCESS EXCLUSIVE kilidi ile hem okuma hem yazmaları bloke eder.',
    remediation: 'CREATE INDEX CONCURRENTLY veya DROP INDEX CONCURRENTLY kullanın (transaction dışında çalıştırın).',
    badExample: 'CREATE INDEX idx_orders_status ON orders (status);\nDROP INDEX idx_orders_old;',
    goodExample:
      'CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_status ON orders (status);\nDROP INDEX CONCURRENTLY IF EXISTS idx_orders_old;',
  },
  {
    id: 'PG002',
    category: 'migration',
    name: 'Transaction bloğu içinde CONCURRENTLY veya VACUUM',
    defaultSeverity: 'CRITICAL',
    lockMode: 'RUNTIME_ERROR',
    summary: 'CREATE/DROP INDEX CONCURRENTLY ve VACUUM açık bir BEGIN...COMMIT bloğu içinde çalıştırılamaz.',
    whyDangerous:
      'PostgreSQL bu ifadeleri transaction bloğu içinde anında runtime hatasıyla reddeder ve migration pipeline başarısız olur.',
    remediation: 'BEGIN...COMMIT bloğunu kaldırın veya aracınızın NO TRANSACTION direktifini kullanın.',
    badExample: 'BEGIN;\nCREATE INDEX CONCURRENTLY idx_orders_ref ON orders (invoice_ref);\nCOMMIT;',
    goodExample: '-- +goose NO TRANSACTION\nCREATE INDEX CONCURRENTLY IF NOT EXISTS idx_orders_ref ON orders (invoice_ref);',
  },
  {
    id: 'PG003',
    category: 'migration',
    name: 'Aktif lock_timeout olmadan ALTER TABLE',
    defaultSeverity: 'MEDIUM',
    lockMode: 'ACCESS EXCLUSIVE',
    summary: 'SET [LOCAL] lock_timeout tanımlanmadan çalıştırılan ALTER TABLE kilit kuyruğu tıkanmasına yol açabilir.',
    whyDangerous:
      'ALTER TABLE aktif bir uzun SELECT sorgusunu beklerken FIFO kilit kuyruğunda arkasından gelen tüm yeni SELECT/INSERT/UPDATE isteklerini engeller. Sıcak tablolarda (>=1M satır veya >=512 MiB) CRITICAL seviyesine yükselir, minik tablolarda (<1000 satır ve <1 MiB) INFO seviyesine iner.',
    remediation: "ALTER TABLE öncesinde SET lock_timeout = '2s'; tanımlayın.",
    badExample: 'ALTER TABLE orders ADD COLUMN coupon_code text;',
    goodExample: "SET lock_timeout = '2s';\nALTER TABLE orders ADD COLUMN coupon_code text;\nRESET lock_timeout;",
  },
  {
    id: 'PG004',
    category: 'migration',
    name: 'ALTER COLUMN ... TYPE tam tablo yeniden yazımı',
    defaultSeverity: 'CRITICAL',
    lockMode: 'ACCESS EXCLUSIVE',
    summary: 'Sütun tipi değişikliği tüm tabloyu ve indeksleri ACCESS EXCLUSIVE kilidi altında yeniden yazabilir.',
    whyDangerous:
      'Büyük tablolarda tam disk yeniden yazımı saniyeler veya dakikalar boyunca tüm okuma ve yazma trafiğini tamamen keser.',
    remediation: 'Expand-Contract uygulayın: yeni sütun ekleyin, çift yazma ve batch backfill sonrası geçiş yapın.',
    badExample: 'ALTER TABLE orders ALTER COLUMN total_cents TYPE bigint;',
    goodExample:
      "SET lock_timeout = '2s';\nALTER TABLE orders ADD COLUMN total_cents_v2 bigint;\n-- Çift yazma + batch backfill sonrası sütun geçişi yapın",
  },
  {
    id: 'PG005',
    category: 'migration',
    name: 'NOT VALID olmadan FOREIGN KEY veya CHECK kısıtı',
    defaultSeverity: 'HIGH',
    lockMode: 'SHARE ROW EXCLUSIVE',
    summary: 'NOT VALID kullanmadan eklenen kısıtlar doğrulama taraması boyunca tabloları kilitler.',
    whyDangerous:
      'ADD CONSTRAINT ... FOREIGN KEY her iki tabloda SHARE ROW EXCLUSIVE kilidi tutarken, CHECK kısıtı ACCESS EXCLUSIVE kilidi altında tüm mevcut satırları tarar.',
    remediation: 'Önce NOT VALID ile ekleyin, ardından ayrı adımda VALIDATE CONSTRAINT çalıştırın.',
    badExample:
      'ALTER TABLE payments ADD CONSTRAINT fk_payments_user FOREIGN KEY (user_id) REFERENCES users (id);',
    goodExample:
      "SET lock_timeout = '2s';\nALTER TABLE payments ADD CONSTRAINT fk_payments_user FOREIGN KEY (user_id) REFERENCES users (id) NOT VALID;\nALTER TABLE payments VALIDATE CONSTRAINT fk_payments_user;",
  },
  {
    id: 'PG006',
    category: 'migration',
    name: 'Doğrulanmış CHECK olmadan SET NOT NULL',
    defaultSeverity: 'HIGH',
    lockMode: 'ACCESS EXCLUSIVE',
    summary: 'Doğrudan SET NOT NULL komutu tam tablo taramasını ACCESS EXCLUSIVE kilidi altında yapar.',
    whyDangerous:
      'Tabloda önceden doğrulanmış bir CHECK (col IS NOT NULL) kısıtı yoksa PostgreSQL tüm satırları ACCESS EXCLUSIVE kilidi tutarken tarar.',
    remediation: 'Önce CHECK (col IS NOT NULL) NOT VALID ekleyin, VALIDATE CONSTRAINT ile doğrulayın, sonra SET NOT NULL uygulayın.',
    badExample: 'ALTER TABLE orders ALTER COLUMN customer_email SET NOT NULL;',
    goodExample:
      "SET lock_timeout = '2s';\nALTER TABLE orders ADD CONSTRAINT chk_orders_email_nn CHECK (customer_email IS NOT NULL) NOT VALID;\nALTER TABLE orders VALIDATE CONSTRAINT chk_orders_email_nn;\nALTER TABLE orders ALTER COLUMN customer_email SET NOT NULL;",
  },
  {
    id: 'PG007',
    category: 'migration',
    name: 'Volatile DEFAULT değerli ADD COLUMN',
    defaultSeverity: 'CRITICAL',
    lockMode: 'ACCESS EXCLUSIVE',
    summary: 'RANDOM(), CLOCK_TIMESTAMP(), TIMEOFDAY() gibi volatile DEFAULT ifadeleri tabloyu yeniden yazar.',
    whyDangerous:
      'PostgreSQL 11+ sabit DEFAULT değerleri metadata-only işlese de, volatile fonksiyonlar her satır için ayrı hesaplandığından ACCESS EXCLUSIVE kilidi altında tam tablo rewrite tetikler.',
    remediation: 'Sütunu DEFAULT olmadan ekleyin, ALTER COLUMN ... SET DEFAULT ile varsayılan atayıp batch backfill yapın.',
    badExample: 'ALTER TABLE orders ADD COLUMN jitter double precision NOT NULL DEFAULT RANDOM();',
    goodExample:
      "SET lock_timeout = '2s';\nALTER TABLE orders ADD COLUMN jitter double precision;\nALTER TABLE orders ALTER COLUMN jitter SET DEFAULT RANDOM();",
  },
  {
    id: 'PG008',
    category: 'migration',
    name: 'Destekleyici öncül indeksi olmayan Foreign Key',
    defaultSeverity: 'MEDIUM',
    lockMode: 'SHARE ROW EXCLUSIVE',
    summary: 'Foreign key sütununda migration veya katalog içinde destekleyici öncül indeks bulunamadı.',
    whyDangerous:
      'Parent tabloda DELETE veya anahtar UPDATE yapıldığında child tabloda sequential scan gerçekleşir; zincirleme kilit ve deadlock riski büyür.',
    remediation: 'Foreign key sütunu öncül olacak şekilde CREATE INDEX CONCURRENTLY oluşturun.',
    badExample:
      'ALTER TABLE payments ADD CONSTRAINT fk_payments_customer FOREIGN KEY (customer_id) REFERENCES users (id) NOT VALID;',
    goodExample:
      'CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_customer_id ON payments (customer_id);',
  },
  {
    id: 'PG009',
    category: 'migration',
    name: 'Migration içinde TRUNCATE veya LOCK TABLE',
    defaultSeverity: 'HIGH',
    lockMode: 'ACCESS EXCLUSIVE',
    summary: 'TRUNCATE ve açık LOCK TABLE komutları doğrudan en ağır kilit modunu talep eder.',
    whyDangerous:
      'Üretim migration dosyasında TRUNCATE veya LOCK TABLE çalıştırılması tüm eşzamanlı sorguları bloke eder ve kilit kuyruğunu şişirir.',
    remediation: 'Büyük silme işlemlerini batch DELETE ile yapın ve açık LOCK TABLE kullanmayın.',
    badExample: 'LOCK TABLE orders IN ACCESS EXCLUSIVE MODE;\nTRUNCATE TABLE audit_logs;',
    goodExample: '-- Batch halinde kontrollü DELETE uygulayın; açık LOCK TABLE kullanmayın.',
  },
  {
    id: 'PG010',
    category: 'migration',
    name: 'Doğrulanmış CHECK kısıtı olmadan ATTACH PARTITION',
    defaultSeverity: 'HIGH',
    lockMode: 'SHARE UPDATE EXCLUSIVE',
    summary: 'Bölüm sınırlarıyla eşleşen doğrulanmış CHECK kısıtı olmadan ATTACH PARTITION tüm alt tabloyu tarar.',
    whyDangerous:
      'Hedef partition üzerinde sınır koşulunu kanıtlayan önceden doğrulanmış CHECK yoksa PostgreSQL bölüm bağlama sırasında tam tarama yapar.',
    remediation: 'Önce alt tabloya sınır CHECK kısıtını NOT VALID + VALIDATE ile ekleyin, ardından ATTACH PARTITION yapın.',
    badExample:
      "ALTER TABLE orders ATTACH PARTITION orders_2026_12 FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');",
    goodExample:
      "SET lock_timeout = '2s';\nALTER TABLE orders_2026_12 ADD CONSTRAINT chk_orders_2026_12 CHECK (created_at >= '2026-12-01' AND created_at < '2027-01-01') NOT VALID;\nALTER TABLE orders_2026_12 VALIDATE CONSTRAINT chk_orders_2026_12;\nALTER TABLE orders ATTACH PARTITION orders_2026_12 FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');",
  },
  {
    id: 'PG011',
    category: 'migration',
    name: 'lock_timeout olmadan CREATE / ENABLE / DISABLE TRIGGER',
    defaultSeverity: 'HIGH',
    lockMode: 'SHARE ROW EXCLUSIVE',
    summary: 'Aktif lock_timeout olmadan tablo tetikleyicisi eklemek veya açıp kapatmak yazma trafiğini kilitler.',
    whyDangerous:
      'CREATE TRIGGER ve ALTER TABLE ... ENABLE/DISABLE TRIGGER tablo üzerinde SHARE ROW EXCLUSIVE kilidi alır (CREATE EVENT TRIGGER veritabanı seviyesinde olduğundan muaftır).',
    remediation: "İşlem öncesinde SET lock_timeout = '2s'; tanımlayın.",
    badExample:
      'CREATE TRIGGER trg_orders_audit AFTER INSERT ON orders FOR EACH ROW EXECUTE FUNCTION log_order();',
    goodExample:
      "SET lock_timeout = '2s';\nCREATE TRIGGER trg_orders_audit AFTER INSERT ON orders FOR EACH ROW EXECUTE FUNCTION log_order();\nRESET lock_timeout;",
  },

  // Production Catalog Audit Rules (CAT001 - CAT006)
  {
    id: 'CAT001',
    category: 'catalog',
    name: 'İndekssiz Foreign Key (Catalog Audit)',
    defaultSeverity: 'HIGH',
    lockMode: 'CATALOG_AUDIT',
    summary: 'Canlı katalogda öncül indeksi bulunmayan foreign key kısıtlarını tespit eder.',
    whyDangerous:
      'Referans tabloda silme veya PK güncellemesi yapıldığında child tabloda tam tarama yapılır ve kilit beklemesi büyür.',
    remediation: 'İlgili FK sütunları için CREATE INDEX CONCURRENTLY oluşturun.',
    badExample: '-- payments.fk_payments_order_id (order_id) üzerinde geçerli öncül indeks yok',
    goodExample: 'CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_order_id ON payments (order_id);',
  },
  {
    id: 'CAT002',
    category: 'catalog',
    name: 'Geçersiz (Invalid) İndeksler',
    defaultSeverity: 'HIGH',
    lockMode: 'CATALOG_AUDIT',
    summary: 'is_valid = false durumunda kalmış indeksleri yakalar.',
    whyDangerous:
      'Yarıda kalan CREATE INDEX CONCURRENTLY işlemlerinden kalan geçersiz indeksler sorgularda kullanılmaz ama her yazmada bakım maliyeti üretir ve disk harcar.',
    remediation: 'DROP INDEX CONCURRENTLY ile temizleyip yeniden oluşturun.',
    badExample: '-- payments.idx_payments_provider_ref_invalid (is_valid = false)',
    goodExample: 'DROP INDEX CONCURRENTLY IF EXISTS public.idx_payments_provider_ref_invalid;',
  },
  {
    id: 'CAT003',
    category: 'catalog',
    name: 'Fazlalık (Redundant) Sol-Önek İndeksler',
    defaultSeverity: 'MEDIUM',
    lockMode: 'CATALOG_AUDIT',
    summary: 'Sütunları aynı erişim yöntemindeki başka bir geçerli indeksin sol öneki olan gereksiz indeksleri bulur.',
    whyDangerous:
      'Örneğin (user_id) indeksi varken (user_id, created_at) indeksi zaten (user_id) sorgularını karşılar; fazlalık indeks yazma performansını ve VACUUM maliyetini düşürür.',
    remediation: 'Kapsanan sol-önek indeksi DROP INDEX CONCURRENTLY ile kaldırın.',
    badExample: '-- idx_orders_user_id (user_id), idx_orders_user_id_created_at (user_id, created_at) tarafından kapsanıyor',
    goodExample: 'DROP INDEX CONCURRENTLY IF EXISTS public.idx_orders_user_id;',
  },
  {
    id: 'CAT004',
    category: 'catalog',
    name: 'Kullanılmayan Şişkin İndeksler',
    defaultSeverity: 'LOW',
    lockMode: 'CATALOG_AUDIT',
    summary: 'scans = 0 olan ve boyutu minUnusedMB (varsayılan 16 MiB) üzerindeki non-unique indeksleri raporlar.',
    whyDangerous:
      'Hiç okunmayan büyük indeksler bellek (shared_buffers), disk ve yazma I/O kapasitesini gereksiz yere tüketir.',
    remediation: 'Replikalarda da kullanılmadığını doğruladıktan sonra DROP INDEX CONCURRENTLY ile silin.',
    badExample: '-- idx_orders_legacy_promo_code: 0 tarama, 176 MiB',
    goodExample: 'DROP INDEX CONCURRENTLY IF EXISTS public.idx_orders_legacy_promo_code;',
  },
  {
    id: 'CAT005',
    category: 'catalog',
    name: '32-Bit / 16-Bit Sequence Tükenme Riski',
    defaultSeverity: 'HIGH',
    lockMode: 'CATALOG_AUDIT',
    summary: 'int2/int4 sequence doluluk oranı >%70 olduğunda HIGH, >%85 olduğunda CRITICAL alarm üretir.',
    whyDangerous:
      '32-bit integer (2.14 milyar) sınırına ulaşıldığında tabloya tüm yeni INSERT işlemleri "integer out of range" hatasıyla tamamen durur.',
    remediation: 'bigint (int8) geçiş planı başlatın (yeni sütun + backfill + sequence yükseltme).',
    badExample: '-- audit_logs_id_seq (int4): %88.2 dolu (1.89B / 2.14B)',
    goodExample: 'ALTER SEQUENCE public.audit_logs_id_seq AS bigint; -- + sütun expand-contract geçişi',
  },
  {
    id: 'CAT006',
    category: 'catalog',
    name: 'Uyumsuz Foreign Key Tamsayı Genişlikleri',
    defaultSeverity: 'HIGH',
    lockMode: 'CATALOG_AUDIT',
    summary: 'Child ve parent FK sütunları arasındaki int4/int8 genişlik uyumsuzluğunu tespit eder.',
    whyDangerous:
      'Child sütun parent sütundan darsa (int4 -> int8) parent 2.14 milyarı geçtiğinde kayıt eklenemez (HIGH). Child daha genişse (int8 -> int4) indeks/planlama verimsizliği oluşur (MEDIUM).',
    remediation: 'Foreign key ve referans sütun tiplerini int8 olarak hizalayın.',
    badExample: '-- payments.order_id (int4) -> orders.id (int8)',
    goodExample: '-- Expand-contract ile payments.order_id sütununu bigint (int8) tipine yükseltin',
  },
];

export const MIGRATION_PRESETS: MigrationPreset[] = [
  {
    id: 'hot-orders-real',
    title: 'Sıcak Tablo + Minik Tablo Kalibrasyonu',
    filename: '20261221_orders_billing.up.sql',
    category: 'PG001–PG008',
    description:
      'orders (14.2M satır -> CRITICAL yükseltme) ve feature_flags (340 satır -> INFO düşürme) üzerindeki katalog kalibrasyonunu canlı görün.',
    sql: `-- 20261221_orders_billing.up.sql
-- orders: 14.2M satır / 7.87 GiB (Hot Table -> PG003 CRITICAL'a yükselir)
ALTER TABLE orders ADD COLUMN invoice_ref text;

-- feature_flags: 340 satır / 256 KiB (Tiny Table -> PG003 INFO'ya iner)
ALTER TABLE feature_flags ADD COLUMN rollout_note text;

-- PG004: Tam tablo yeniden yazımı (ACCESS EXCLUSIVE)
ALTER TABLE orders ALTER COLUMN total_cents TYPE bigint;

-- PG001: CONCURRENTLY eksik (SHARE kilidi yazmaları durdurur)
CREATE INDEX idx_orders_invoice_ref ON orders (invoice_ref);

-- PG006: Doğrulanmış CHECK olmadan SET NOT NULL
ALTER TABLE orders ALTER COLUMN customer_email SET NOT NULL;

-- PG005 + PG008: NOT VALID eksik ve öncül indeks yok
ALTER TABLE payments
  ADD CONSTRAINT fk_payments_customer
  FOREIGN KEY (customer_id) REFERENCES users (id);`,
  },
  {
    id: 'tx-volatile-partition',
    title: 'Transaction, Volatile Default & Partition',
    filename: '20261222_tx_and_partitions.sql',
    category: 'PG002, PG007, PG010, PG011',
    description: 'BEGIN içinde CONCURRENTLY (PG002), RANDOM() default rewrite (PG007), ATTACH PARTITION (PG010) ve TRIGGER (PG011).',
    sql: `BEGIN;

-- PG002: Transaction bloğu içinde CONCURRENTLY runtime hatası verir
CREATE INDEX CONCURRENTLY idx_orders_region ON orders (region_code);

COMMIT;

-- PG007: Volatile DEFAULT her satırda hesaplandığı için tam tablo rewrite yapar
ALTER TABLE orders ADD COLUMN jitter double precision NOT NULL DEFAULT RANDOM();

-- PG010: Önceden doğrulanmış CHECK kısıtı olmadan ATTACH PARTITION
ALTER TABLE orders ATTACH PARTITION orders_2026_12
  FOR VALUES FROM ('2026-12-01') TO ('2027-01-01');

-- PG011: lock_timeout olmadan tablo trigger'ı ekleme
CREATE TRIGGER trg_orders_audit
  AFTER INSERT ON orders
  FOR EACH ROW EXECUTE FUNCTION log_order_event();

-- Veritabanı seviyesi EVENT TRIGGER muaftır (yanlış alarm üretmez)
CREATE EVENT TRIGGER ddl_watch ON ddl_command_end EXECUTE FUNCTION log_ddl();`,
  },
  {
    id: 'goose-down-and-ignore',
    title: 'Yeni Tablo Muafiyeti, Ignore & Down Skip',
    filename: '20261223_shipments_goose.sql',
    category: 'Sıfır Gürültü',
    description:
      'Aynı dosyada yaratılan tablo muafiyeti, -- pglockvet-ignore: PG003 direktifi ve -- +goose Down bölümünün atlanması.',
    sql: `-- +goose Up
-- Yeni oluşturulan boş tablo: üzerindeki CREATE INDEX PG001 üretmez
CREATE TABLE shipment_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id bigint NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_shipment_events_order_id ON shipment_events (order_id);

-- Inline suppression örneği (PG003 bastırılır)
-- pglockvet-ignore: PG003
ALTER TABLE orders ADD COLUMN carrier_code text;

-- +goose Down
-- Bu satırdan sonrası rollback olduğu için pglockvet tarafından atlanır
DROP INDEX idx_shipment_events_order_id;
TRUNCATE TABLE orders;`,
  },
  {
    id: 'safe-production-migration',
    title: 'Temiz Üretim Migration (0 Bulgu)',
    filename: '20261224_safe_expand.sql',
    category: 'Referans Şablon',
    description: 'PG001–PG011 kurallarının tamamından sıfır bulguyla geçen üretim şablonu.',
    sql: `-- +goose NO TRANSACTION

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_payments_customer_id
  ON payments (customer_id);

SET lock_timeout = '2s';
SET statement_timeout = '10s';

ALTER TABLE orders ADD COLUMN IF NOT EXISTS invoice_ref text;

ALTER TABLE orders
  ADD CONSTRAINT chk_orders_customer_email_nn
  CHECK (customer_email IS NOT NULL) NOT VALID;

ALTER TABLE orders
  VALIDATE CONSTRAINT chk_orders_customer_email_nn;

ALTER TABLE orders
  ALTER COLUMN customer_email SET NOT NULL;

ALTER TABLE payments
  ADD CONSTRAINT fk_payments_customer
  FOREIGN KEY (customer_id) REFERENCES users (id) NOT VALID;

ALTER TABLE payments
  VALIDATE CONSTRAINT fk_payments_customer;

RESET lock_timeout;
RESET statement_timeout;`,
  },
];
