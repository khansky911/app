import * as SQLite from 'expo-sqlite';
import * as Crypto from 'expo-crypto';
import type { Thaan, Sale, RegisterSession, Worker, StockAdjustment, Customer, CustomerWithBalance, CustomerLedgerEntry, LedgerEntryKind, Expense, ExpenseCategory } from './types';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

// Set when a migration fails; the startup UI reads it to show a visible error
// instead of a silent crash. Cleared on a successful retry.
export let migrationError: string | null = null;

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = openAndMigrate().catch((e) => {
      dbPromise = null;
      if (e instanceof Error && e.message.startsWith('[sync-v8]')) {
        migrationError = e.message;
      }
      throw e;
    });
  }
  return dbPromise;
}

// Lets the startup error screen retry: drops the failed open so the next
// getDb() call re-runs the migrations against the unchanged data.
export function resetDbForRetry(): void {
  dbPromise = null;
}

async function openAndMigrate(): Promise<SQLite.SQLiteDatabase> {
  const database = await SQLite.openDatabaseAsync('thaan_store.db');
  await database.execAsync(PRAGMA);
  await database.execAsync(SCHEMA);
  try {
    await runMigrations(database);
  } catch (e) {
    // v4+ migrations are transactional: a failure rolls everything back,
    // user_version stays put, and the next launch retries cleanly. Surface
    // the error instead of swallowing it.
    const msg = e instanceof Error ? e.message : String(e);
    migrationError = `[sync-v8] Migration failed at v8: ${msg}`;
    throw new Error(migrationError);
  }
  migrationError = null;
  return database;
}

const PRAGMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
`;

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY NOT NULL,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS workers (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    pin_hash TEXT NOT NULL,
    pin_salt TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS thaans (
    id TEXT PRIMARY KEY NOT NULL,
    cloth_type TEXT NOT NULL,
    total_meters REAL NOT NULL,
    cost_price REAL NOT NULL,
    floor_price REAL NOT NULL,
    max_price REAL NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sales (
    id TEXT PRIMARY KEY NOT NULL,
    receipt_no TEXT NOT NULL UNIQUE,
    thaan_id TEXT NOT NULL,
    meters REAL NOT NULL,
    price REAL NOT NULL,
    total REAL NOT NULL,
    cost_price REAL NOT NULL,
    remaining_after REAL NOT NULL,
    worker_id TEXT NOT NULL,
    worker_name TEXT NOT NULL,
    sold_at INTEGER NOT NULL,
    FOREIGN KEY (thaan_id) REFERENCES thaans(id)
  );

  CREATE INDEX IF NOT EXISTS idx_sales_thaan ON sales(thaan_id);
  CREATE INDEX IF NOT EXISTS idx_sales_sold_at ON sales(sold_at);
  CREATE INDEX IF NOT EXISTS idx_sales_receipt ON sales(receipt_no);
  CREATE INDEX IF NOT EXISTS idx_sales_oversold ON sales(remaining_after);

  CREATE TABLE IF NOT EXISTS register_sessions (
    id TEXT PRIMARY KEY NOT NULL,
    opened_at INTEGER NOT NULL,
    closed_at INTEGER,
    opened_by TEXT,
    closed_by TEXT
  );

  CREATE TABLE IF NOT EXISTS stock_adjustments (
    id TEXT PRIMARY KEY NOT NULL,
    thaan_id TEXT NOT NULL,
    previous_remaining REAL NOT NULL,
    actual_remaining REAL NOT NULL,
    delta REAL NOT NULL,
    reason TEXT NOT NULL,
    adjusted_by TEXT NOT NULL,
    adjusted_at INTEGER NOT NULL,
    device_id TEXT,
    created_at INTEGER NOT NULL DEFAULT 0,
    synced INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (thaan_id) REFERENCES thaans(id)
  );

  CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    phone TEXT,
    credit_limit REAL NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    device_id TEXT,
    synced INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS customer_ledger (
    id TEXT PRIMARY KEY NOT NULL,
    customer_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    amount REAL NOT NULL,
    sale_id TEXT,
    receipt_no TEXT,
    note TEXT,
    worker_name TEXT,
    created_at INTEGER NOT NULL,
    device_id TEXT,
    synced INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (customer_id) REFERENCES customers(id)
  );

  CREATE INDEX IF NOT EXISTS idx_ledger_customer ON customer_ledger(customer_id);

  CREATE TABLE IF NOT EXISTS expenses (
    id TEXT PRIMARY KEY NOT NULL,
    category TEXT NOT NULL,
    party_name TEXT,
    broker_name TEXT,
    commission_amount REAL NOT NULL DEFAULT 0,
    amount REAL NOT NULL,
    note TEXT,
    created_by TEXT,
    created_at INTEGER NOT NULL,
    device_id TEXT,
    synced INTEGER NOT NULL DEFAULT 0
  );
`;

const LATEST_VERSION = 8;

// Tables that carry business data and are synced through the outbox.
// `settings` is deliberately excluded: it holds the owner PIN hash and salt,
// which must never leave the device.
export const SYNC_TABLES = [
  'workers',
  'thaans',
  'sales',
  'register_sessions',
  'stock_adjustments',
  'customers',
  'customer_ledger',
  'expenses',
  'expense_payments',
] as const;

export type SyncTableName = (typeof SYNC_TABLES)[number];

async function columnExists(
  database: SQLite.SQLiteDatabase,
  table: string,
  column: string
): Promise<boolean> {
  const rows = await database.getAllAsync<{ name: string }>(
    `PRAGMA table_info(${table})`
  );
  return rows.some((r) => r.name === column);
}

async function addColumnIfMissing(
  database: SQLite.SQLiteDatabase,
  table: string,
  column: string,
  definition: string
): Promise<void> {
  const exists = await columnExists(database, table, column);
  if (exists) return;
  await database.execAsync(
    `ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`
  );
}

async function ensureDeviceId(database: SQLite.SQLiteDatabase): Promise<string> {
  const row = await database.getFirstAsync<{ value: string }>(
    "SELECT value FROM settings WHERE key = 'device_id'"
  );
  if (row) return row.value;
  const deviceId = Crypto.randomUUID();
  await database.runAsync(
    "INSERT INTO settings (key, value, id, device_id, created_at, synced) VALUES ('device_id', ?, ?, ?, ?, 0)",
    deviceId,
    Crypto.randomUUID(),
    deviceId,
    Date.now()
  );
  return deviceId;
}

async function backfillSyncColumns(
  database: SQLite.SQLiteDatabase,
  deviceId: string
): Promise<void> {
  const unidentified = await database.getAllAsync<{ key: string }>(
    'SELECT key FROM settings WHERE id IS NULL'
  );
  for (const row of unidentified) {
    await database.runAsync(
      'UPDATE settings SET id = ? WHERE key = ?',
      Crypto.randomUUID(),
      row.key
    );
  }
  await database.runAsync(
    'UPDATE settings SET created_at = ? WHERE created_at = 0',
    Date.now()
  );
  await database.runAsync(
    'UPDATE sales SET created_at = sold_at WHERE created_at = 0'
  );
  await database.runAsync(
    'UPDATE register_sessions SET created_at = opened_at WHERE created_at = 0'
  );
  for (const table of SYNC_TABLES) {
    await database.runAsync(
      `UPDATE ${table} SET device_id = ? WHERE device_id IS NULL`,
      deviceId
    );
  }
}

const SYNC_TABLES_LEGACY = ['settings', ...SYNC_TABLES] as const;

async function runMigrations(database: SQLite.SQLiteDatabase): Promise<void> {
  const result = await database.getFirstAsync<{ user_version: number }>(
    'PRAGMA user_version'
  );
  let version = result?.user_version ?? 0;

  if (version >= LATEST_VERSION) return;

  // v1-v3 are kept tolerant on purpose: they only add optional display
  // columns. From v4 onward a failed migration aborts startup with the error
  // surfaced to the UI — the version is NOT bumped on failure, so the next
  // launch retries the same migration against the unchanged data.
  if (version < 1) {
    try {
      await addColumnIfMissing(database, 'thaans', 'archived', 'INTEGER NOT NULL DEFAULT 0');
      await addColumnIfMissing(database, 'thaans', 'archived_at', 'INTEGER');
    } catch (e) {
      console.warn('Migration v1 failed:', e);
    }
    version = 1;
    try {
      await database.runAsync(`PRAGMA user_version = ${version}`);
    } catch (e) {
      console.warn('Failed to set user_version to 1:', e);
    }
  }

  if (version < 2) {
    try {
      await addColumnIfMissing(database, 'register_sessions', 'opened_by', 'TEXT');
      await addColumnIfMissing(database, 'register_sessions', 'closed_by', 'TEXT');
    } catch (e) {
      console.warn('Migration v2 failed:', e);
    }
    version = 2;
    try {
      await database.runAsync(`PRAGMA user_version = ${version}`);
    } catch (e) {
      console.warn('Failed to set user_version to 2:', e);
    }
  }

  if (version < 3) {
    try {
      await addColumnIfMissing(database, 'sales', 'thaan_snapshot_name', 'TEXT NOT NULL DEFAULT ""');
      await addColumnIfMissing(database, 'sales', 'thaan_snapshot_cost', 'REAL NOT NULL DEFAULT 0');
      await addColumnIfMissing(database, 'sales', 'thaan_snapshot_floor', 'REAL NOT NULL DEFAULT 0');
      await addColumnIfMissing(database, 'sales', 'thaan_snapshot_max', 'REAL NOT NULL DEFAULT 0');
      await database.runAsync(
        'UPDATE sales SET thaan_snapshot_cost = cost_price WHERE thaan_snapshot_cost = 0'
      );
    } catch (e) {
      console.warn('Migration v3 failed:', e);
    }
    version = 3;
    try {
      await database.runAsync(`PRAGMA user_version = ${version}`);
    } catch (e) {
      console.warn('Failed to set user_version to 3:', e);
    }
  }

  if (version < 4) {
    for (const table of SYNC_TABLES_LEGACY) {
      await addColumnIfMissing(database, table, 'id', 'TEXT');
      await addColumnIfMissing(database, table, 'device_id', 'TEXT');
      await addColumnIfMissing(database, table, 'created_at', 'INTEGER NOT NULL DEFAULT 0');
      await addColumnIfMissing(database, table, 'synced', 'INTEGER NOT NULL DEFAULT 0');
    }
    await addColumnIfMissing(database, 'workers', 'is_active', 'INTEGER NOT NULL DEFAULT 1');
    await addColumnIfMissing(database, 'sales', 'checked_at', 'INTEGER');
    await addColumnIfMissing(database, 'sales', 'checked_by', 'TEXT');
    await addColumnIfMissing(database, 'sales', 'check_note', 'TEXT');
    const deviceId = await ensureDeviceId(database);
    await backfillSyncColumns(database, deviceId);
    await database.runAsync(`PRAGMA user_version = 4`);
  }

  if (version < 5) {
    await addColumnIfMissing(database, 'sales', 'payment_type', "TEXT NOT NULL DEFAULT 'cash'");
    await addColumnIfMissing(database, 'sales', 'amount_paid', 'REAL NOT NULL DEFAULT 0');
    await addColumnIfMissing(database, 'sales', 'customer_id', 'TEXT');
    await addColumnIfMissing(database, 'sales', 'unit', "TEXT NOT NULL DEFAULT 'meters'");
    version = 5;
    await database.runAsync(`PRAGMA user_version = ${version}`);
  }

  if (version < 6) {
    await database.execAsync(
      `CREATE INDEX IF NOT EXISTS idx_sales_worker ON sales(worker_id);
       CREATE INDEX IF NOT EXISTS idx_sales_customer ON sales(customer_id);
       CREATE INDEX IF NOT EXISTS idx_thaans_archived ON thaans(archived);
       CREATE INDEX IF NOT EXISTS idx_adjustments_thaan ON stock_adjustments(thaan_id);
       CREATE INDEX IF NOT EXISTS idx_expenses_created_at ON expenses(created_at);`
    );
    version = 6;
    await database.runAsync(`PRAGMA user_version = ${version}`);
  }

  if (version < 7) {
    await addColumnIfMissing(database, 'expenses', 'payment_status', "TEXT NOT NULL DEFAULT 'paid'");
    await addColumnIfMissing(database, 'expenses', 'amount_paid', 'REAL NOT NULL DEFAULT 0');
    version = 7;
    await database.runAsync(`PRAGMA user_version = ${version}`);
  }

  if (version < 8) {
    // Outbox + sync plumbing. Runs inside one transaction: either every
    // statement lands and the version bumps, or everything rolls back and the
    // error propagates to the startup screen. Re-running is safe.
    await database.withTransactionAsync(async () => {
      await database.execAsync(
        `CREATE TABLE IF NOT EXISTS outbox (
          id TEXT PRIMARY KEY NOT NULL,
          table_name TEXT NOT NULL,
          row_id TEXT NOT NULL,
          op TEXT NOT NULL DEFAULT 'upsert',
          payload TEXT NOT NULL,
          idempotency_key TEXT NOT NULL UNIQUE,
          created_at INTEGER NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0,
          last_error TEXT,
          status TEXT NOT NULL DEFAULT 'pending'
        );
        CREATE INDEX IF NOT EXISTS idx_outbox_status ON outbox(status, created_at);

        CREATE TABLE IF NOT EXISTS sync_meta (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS expense_payments (
          id TEXT PRIMARY KEY NOT NULL,
          expense_id TEXT NOT NULL,
          amount REAL NOT NULL,
          paid_by TEXT,
          note TEXT,
          created_at INTEGER NOT NULL,
          device_id TEXT,
          synced INTEGER NOT NULL DEFAULT 0,
          deleted_at INTEGER,
          FOREIGN KEY (expense_id) REFERENCES expenses(id)
        );
        CREATE INDEX IF NOT EXISTS idx_expense_payments_expense ON expense_payments(expense_id);

        ALTER TABLE workers ADD COLUMN deleted_at INTEGER;
        ALTER TABLE thaans ADD COLUMN deleted_at INTEGER;
        ALTER TABLE customers ADD COLUMN deleted_at INTEGER;
        ALTER TABLE register_sessions ADD COLUMN deleted_at INTEGER;
        ALTER TABLE stock_adjustments ADD COLUMN deleted_at INTEGER;
        ALTER TABLE sales ADD COLUMN deleted_at INTEGER;
        ALTER TABLE customer_ledger ADD COLUMN deleted_at INTEGER;
        ALTER TABLE expenses ADD COLUMN deleted_at INTEGER;
        ALTER TABLE outbox ADD COLUMN deleted_at INTEGER;`
      );
      await database.execAsync(
        'CREATE INDEX IF NOT EXISTS idx_ledger_sale ON customer_ledger(sale_id);'
      );
      // Owner-viewable PIN hints are removed entirely: owner can reset a
      // worker PIN but never view it.
      await database.runAsync(
        "DELETE FROM settings WHERE key = 'worker_pin_hints'"
      );
      // One-time backfill of pre-sync rows into the outbox. The UNIQUE
      // idempotency key makes a second run a no-op.
      const deviceIdRow = await database.getFirstAsync<{ value: string }>(
        "SELECT value FROM settings WHERE key = 'device_id'"
      );
      const deviceId = deviceIdRow?.value ?? 'unknown';
      for (const table of SYNC_TABLES) {
        await database.runAsync(
          `INSERT OR IGNORE INTO outbox (id, table_name, row_id, op, payload, idempotency_key, created_at)
           SELECT ?, ?, t.id, 'upsert', '{}', ?, COALESCE(t.created_at, 0)
           FROM ${table} t
           WHERE t.deleted_at IS NULL`,
          Crypto.randomUUID(),
          table,
          `v8-backfill:${deviceId}:${table}`
        );
      }
      // Seed one payment entry per existing expense so the derived total paid
      // matches the old amount_paid column. Deterministic id: re-running the
      // migration cannot duplicate it.
      await database.runAsync(
        `INSERT OR IGNORE INTO expense_payments (id, expense_id, amount, paid_by, note, created_at, device_id)
         SELECT 'v8-seed-' || id, id, COALESCE(amount_paid, amount), created_by, 'Recorded before sync', created_at, device_id
         FROM expenses
         WHERE deleted_at IS NULL AND COALESCE(amount_paid, 0) > 0`
      );
      for (const row of await database.getAllAsync<{ id: string }>(
        "SELECT id FROM expense_payments WHERE id LIKE 'v8-seed-%'"
      )) {
        await database.runAsync(
          `INSERT OR IGNORE INTO outbox (id, table_name, row_id, op, payload, idempotency_key, created_at)
           VALUES (?, 'expense_payments', ?, 'upsert', '{}', ?, ?)`,
          Crypto.randomUUID(),
          row.id,
          `v8-backfill:${deviceId}:expense_payments:${row.id}`,
          Date.now()
        );
      }
    });
    version = 8;
    await database.runAsync(`PRAGMA user_version = ${version}`);
  }
}

// ---------- Settings ----------

export type SettingKey =
  | 'owner_pin_hash'
  | 'owner_pin_salt'
  | 'receipt_counter'
  | 'device_id'
  | 'shop_name'
  | 'shop_phone'
  | 'unit'
  | 'default_credit_limit'
  | 'pin_failed_attempts'
  | 'pin_locked_until';

export async function getSetting(key: SettingKey): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?',
    key
  );
  return row?.value ?? null;
}

export async function getDeviceId(): Promise<string> {
  const deviceId = await getSetting('device_id');
  if (!deviceId) throw new Error('Device ID is missing');
  return deviceId;
}

export async function setSetting(key: SettingKey, value: string): Promise<void> {
  const db = await getDb();
  const deviceId = await getDeviceId();
  await db.runAsync(
    `INSERT INTO settings (key, value, id, device_id, created_at, synced)
     VALUES (?, ?, ?, ?, ?, 0)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    key,
    value,
    Crypto.randomUUID(),
    deviceId,
    Date.now()
  );
}

export async function hasOwnerPin(): Promise<boolean> {
  const hash = await getSetting('owner_pin_hash');
  return !!hash;
}

// PIN attempt throttling that survives an app restart. The counter and the
// lock deadline live in the settings table so closing the app cannot reset it.
export async function getPinLockState(): Promise<{
  attempts: number;
  lockedUntil: number;
}> {
  const [attempts, lockedUntil] = await Promise.all([
    getSetting('pin_failed_attempts'),
    getSetting('pin_locked_until'),
  ]);
  return {
    attempts: parseInt(attempts ?? '0', 10) || 0,
    lockedUntil: parseInt(lockedUntil ?? '0', 10) || 0,
  };
}

export async function savePinFailure(): Promise<void> {
  const { attempts } = await getPinLockState();
  const next = attempts + 1;
  const db = await getDb();
  const deviceId = await getDeviceId();
  const lockUntil = next >= 5 ? Date.now() + 30000 : 0;
  await db.runAsync(
    `INSERT INTO settings (key, value, id, device_id, created_at, synced)
     VALUES (?, ?, ?, ?, ?, 1)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    'pin_failed_attempts',
    String(next),
    Crypto.randomUUID(),
    deviceId,
    Date.now()
  );
  await db.runAsync(
    `INSERT INTO settings (key, value, id, device_id, created_at, synced)
     VALUES (?, ?, ?, ?, ?, 1)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    'pin_locked_until',
    String(lockUntil),
    Crypto.randomUUID(),
    deviceId,
    Date.now()
  );
}

export async function clearPinFailures(): Promise<void> {
  const db = await getDb();
  const deviceId = await getDeviceId();
  await db.runAsync(
    `INSERT INTO settings (key, value, id, device_id, created_at, synced)
     VALUES (?, '0', ?, ?, ?, 1)
     ON CONFLICT(key) DO UPDATE SET value = '0'`,
    'pin_failed_attempts',
    Crypto.randomUUID(),
    deviceId,
    Date.now()
  );
  await db.runAsync(
    `INSERT INTO settings (key, value, id, device_id, created_at, synced)
     VALUES (?, '0', ?, ?, ?, 1)
     ON CONFLICT(key) DO UPDATE SET value = '0'`,
    'pin_locked_until',
    Crypto.randomUUID(),
    deviceId,
    Date.now()
  );
}

export async function nextReceiptNumber(): Promise<string> {
  const current = await getSetting('receipt_counter');
  const next = (parseInt(current ?? '0', 10) + 1).toString().padStart(6, '0');
  await setSetting('receipt_counter', next);
  // Device prefix keeps receipt numbers unique when two phones sell offline
  // against the same counter range; the server keeps its own sequence later.
  const deviceId = await getDeviceId();
  const deviceTag = deviceId.replace(/-/g, '').slice(0, 4).toUpperCase();
  return `RCP-${deviceTag}-${next}`;
}

// ---------- Workers ----------

interface WorkerRow {
  id: string;
  name: string;
  pin_hash: string;
  pin_salt: string;
  created_at: number;
  is_active: number;
}

function rowToWorker(row: WorkerRow): Worker {
  return {
    id: row.id,
    name: row.name,
    pinHash: row.pin_hash,
    pinSalt: row.pin_salt,
    createdAt: row.created_at,
    isActive: row.is_active === 1,
  };
}

export async function insertWorker(worker: Worker): Promise<void> {
  const db = await getDb();
  const deviceId = await getDeviceId();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO workers (id, name, pin_hash, pin_salt, created_at, is_active, device_id)
       VALUES (?, ?, ?, ?, ?, 1, ?)`,
      worker.id,
      worker.name,
      worker.pinHash,
      worker.pinSalt,
      worker.createdAt,
      deviceId
    );
    await enqueueOutbox(db, 'workers', worker.id, 'upsert', null);
  });
}

export async function listWorkers(): Promise<Worker[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<WorkerRow>(
    'SELECT * FROM workers ORDER BY created_at ASC'
  );
  return rows.map(rowToWorker);
}

export async function listActiveWorkers(): Promise<Worker[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<WorkerRow>(
    'SELECT * FROM workers WHERE is_active = 1 ORDER BY created_at ASC'
  );
  return rows.map(rowToWorker);
}

export async function getWorker(id: string): Promise<Worker | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<WorkerRow>(
    'SELECT * FROM workers WHERE id = ?',
    id
  );
  return row ? rowToWorker(row) : null;
}

export async function deactivateWorker(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE workers SET is_active = 0, synced = 0 WHERE id = ?',
      id
    );
    await enqueueOutbox(db, 'workers', id, 'upsert', null);
  });
}

export async function restoreWorker(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE workers SET is_active = 1, synced = 0 WHERE id = ?',
      id
    );
    await enqueueOutbox(db, 'workers', id, 'upsert', null);
  });
}

export async function updateWorkerPin(
  id: string,
  pinHash: string,
  pinSalt: string
): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE workers SET pin_hash = ?, pin_salt = ?, synced = 0 WHERE id = ?',
      pinHash,
      pinSalt,
      id
    );
    // Only the new salted hash leaves the device — never the PIN itself.
    await enqueueOutbox(db, 'workers', id, 'upsert', null);
  });
}

export async function listSalesForWorker(workerId: string): Promise<Sale[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<SaleRow>(
    'SELECT * FROM sales WHERE worker_id = ? ORDER BY sold_at DESC',
    workerId
  );
  return rows.map(rowToSale);
}

export async function getLedgerTotals(): Promise<{ totalUdhaar: number; totalAdvance: number }> {
  const db = await getDb();
  const customers = await db.getAllAsync<{ id: string }>(
    'SELECT id FROM customers WHERE deleted_at IS NULL'
  );
  let totalUdhaar = 0;
  let totalAdvance = 0;
  for (const c of customers) {
    const row = await db.getFirstAsync<{ balance: number }>(
      `SELECT COALESCE(SUM(CASE WHEN kind IN ('credit_sale', 'adjustment') THEN amount ELSE -amount END), 0) AS balance
       FROM customer_ledger WHERE customer_id = ?`,
      c.id
    );
    const balance = row?.balance ?? 0;
    if (balance > 0) totalUdhaar += balance;
    else if (balance < 0) totalAdvance += Math.abs(balance);
  }
  return { totalUdhaar, totalAdvance };
}

// ---------- Thaans ----------

interface ThaanRow {
  id: string;
  cloth_type: string;
  total_meters: number;
  cost_price: number;
  floor_price: number;
  max_price: number;
  created_at: number;
  archived: number;
  archived_at: number | null;
}

function rowToThaan(row: ThaanRow): Thaan {
  return {
    id: row.id,
    clothType: row.cloth_type,
    totalMeters: row.total_meters,
    costPrice: row.cost_price,
    floorPrice: row.floor_price,
    maxPrice: row.max_price,
    createdAt: row.created_at,
    archived: row.archived === 1,
    archivedAt: row.archived_at,
  };
}

export async function insertThaan(thaan: Thaan): Promise<void> {
  const db = await getDb();
  const deviceId = await getDeviceId();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO thaans (id, cloth_type, total_meters, cost_price, floor_price, max_price, created_at, archived, archived_at, device_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, NULL, ?)`,
      thaan.id,
      thaan.clothType,
      thaan.totalMeters,
      thaan.costPrice,
      thaan.floorPrice,
      thaan.maxPrice,
      thaan.createdAt,
      deviceId
    );
    await enqueueOutbox(db, 'thaans', thaan.id, 'upsert', null);
  });
}

export async function getThaan(id: string): Promise<Thaan | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<ThaanRow>(
    'SELECT * FROM thaans WHERE id = ?',
    id
  );
  return row ? rowToThaan(row) : null;
}

export async function listThaans(): Promise<Thaan[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<ThaanRow>(
    'SELECT * FROM thaans ORDER BY created_at DESC'
  );
  return rows.map(rowToThaan);
}

export async function listActiveThaans(): Promise<Thaan[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<ThaanRow>(
    'SELECT * FROM thaans WHERE archived = 0 ORDER BY created_at DESC'
  );
  return rows.map(rowToThaan);
}

export async function listArchivedThaans(): Promise<Thaan[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<ThaanRow>(
    'SELECT * FROM thaans WHERE archived = 1 ORDER BY archived_at DESC'
  );
  return rows.map(rowToThaan);
}

export async function restoreThaan(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE thaans SET archived = 0, archived_at = NULL, synced = 0 WHERE id = ?',
      id
    );
    await enqueueOutbox(db, 'thaans', id, 'upsert', null);
  });
}

export async function archiveThaan(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE thaans SET archived = 1, archived_at = ?, synced = 0 WHERE id = ?',
      Date.now(),
      id
    );
    await enqueueOutbox(db, 'thaans', id, 'upsert', null);
  });
}

export async function adjustThaanStock(input: {
  thaanId: string;
  actualRemaining: number;
  reason: string;
  adjustedBy: string;
}): Promise<void> {
  const db = await getDb();
  const thaan = await getThaan(input.thaanId);
  if (!thaan) throw new Error('Thaan not found');
  const soldRow = await db.getFirstAsync<{ sold: number }>(
    'SELECT COALESCE(SUM(meters), 0) AS sold FROM sales WHERE thaan_id = ?',
    input.thaanId
  );
  const previousRemaining = thaan.totalMeters - (soldRow?.sold ?? 0);
  const delta = input.actualRemaining - previousRemaining;
  const now = Date.now();
  const deviceId = await getDeviceId();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE thaans SET total_meters = total_meters + ?, synced = 0 WHERE id = ?',
      delta,
      input.thaanId
    );
    const adjustmentId = Crypto.randomUUID();
    await db.runAsync(
      `INSERT INTO stock_adjustments (id, thaan_id, previous_remaining, actual_remaining, delta, reason, adjusted_by, adjusted_at, device_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      adjustmentId,
      input.thaanId,
      previousRemaining,
      input.actualRemaining,
      delta,
      input.reason,
      input.adjustedBy,
      now,
      deviceId,
      now
    );
    // The adjustment entry is the correction record; the thaan row rides
    // along so the server can refresh its meter count from the same batch.
    await enqueueOutbox(db, 'stock_adjustments', adjustmentId, 'upsert', null);
    await enqueueOutbox(db, 'thaans', input.thaanId, 'upsert', null);
  });
}

interface StockAdjustmentRow {
  id: string;
  thaan_id: string;
  previous_remaining: number;
  actual_remaining: number;
  delta: number;
  reason: string;
  adjusted_by: string;
  adjusted_at: number;
}

export async function listStockAdjustmentsForThaan(thaanId: string): Promise<StockAdjustment[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<StockAdjustmentRow>(
    'SELECT * FROM stock_adjustments WHERE thaan_id = ? ORDER BY adjusted_at DESC',
    thaanId
  );
  return rows.map((r) => ({
    id: r.id,
    thaanId: r.thaan_id,
    previousRemaining: r.previous_remaining,
    actualRemaining: r.actual_remaining,
    delta: r.delta,
    reason: r.reason,
    adjustedBy: r.adjusted_by,
    adjustedAt: r.adjusted_at,
  }));
}

// ---------- Sales ----------

interface SaleRow {
  id: string;
  receipt_no: string;
  thaan_id: string;
  meters: number;
  price: number;
  total: number;
  cost_price: number;
  remaining_after: number;
  worker_id: string;
  worker_name: string;
  sold_at: number;
  thaan_snapshot_name: string;
  thaan_snapshot_cost: number;
  thaan_snapshot_floor: number;
  thaan_snapshot_max: number;
  checked_at: number | null;
  checked_by: string | null;
  check_note: string | null;
  payment_type: string | null;
  amount_paid: number | null;
  customer_id: string | null;
  unit: string | null;
}

function rowToSale(row: SaleRow): Sale {
  return {
    id: row.id,
    receiptNo: row.receipt_no,
    thaanId: row.thaan_id,
    meters: row.meters,
    price: row.price,
    total: row.total,
    costPrice: row.cost_price,
    remainingAfter: row.remaining_after,
    workerId: row.worker_id,
    workerName: row.worker_name,
    soldAt: row.sold_at,
    thaanSnapshotName: row.thaan_snapshot_name,
    thaanSnapshotCost: row.thaan_snapshot_cost,
    thaanSnapshotFloor: row.thaan_snapshot_floor,
    thaanSnapshotMax: row.thaan_snapshot_max,
    checkedAt: row.checked_at,
    checkedBy: row.checked_by,
    checkNote: row.check_note,
    paymentType: (row.payment_type ?? 'cash') as Sale['paymentType'],
    amountPaid: row.amount_paid ?? row.total,
    customerId: row.customer_id ?? null,
    unit: (row.unit ?? 'meters') as Sale['unit'],
  };
}

export async function insertSale(sale: Sale): Promise<void> {
  const db = await getDb();
  const deviceId = await getDeviceId();
  await db.runAsync(
    `INSERT INTO sales (id, receipt_no, thaan_id, meters, price, total, cost_price, remaining_after, worker_id, worker_name, sold_at, thaan_snapshot_name, thaan_snapshot_cost, thaan_snapshot_floor, thaan_snapshot_max, payment_type, amount_paid, customer_id, unit, device_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    sale.id,
    sale.receiptNo,
    sale.thaanId,
    sale.meters,
    sale.price,
    sale.total,
    sale.costPrice,
    sale.remainingAfter,
    sale.workerId,
    sale.workerName,
    sale.soldAt,
    sale.thaanSnapshotName,
    sale.thaanSnapshotCost,
    sale.thaanSnapshotFloor,
    sale.thaanSnapshotMax,
    sale.paymentType,
    sale.amountPaid,
    sale.customerId,
    sale.unit,
    deviceId,
    sale.soldAt
  );
}

export async function markSaleChecked(
  id: string,
  checkedAt: number,
  checkedBy: string,
  note: string | null
): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE sales SET checked_at = ?, checked_by = ?, check_note = ?, synced = 0 WHERE id = ?',
      checkedAt,
      checkedBy,
      note,
      id
    );
    await enqueueOutbox(db, 'sales', id, 'upsert', null);
  });
}

export async function getSale(id: string): Promise<Sale | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<SaleRow>(
    'SELECT * FROM sales WHERE id = ?',
    id
  );
  return row ? rowToSale(row) : null;
}

export async function listSalesForThaan(thaanId: string): Promise<Sale[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<SaleRow>(
    'SELECT * FROM sales WHERE thaan_id = ? ORDER BY sold_at DESC',
    thaanId
  );
  return rows.map(rowToSale);
}

export async function listAllSales(): Promise<Sale[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<SaleRow>(
    'SELECT * FROM sales ORDER BY sold_at DESC'
  );
  return rows.map(rowToSale);
}

export async function listOversoldSales(): Promise<Sale[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<SaleRow>(
    'SELECT * FROM sales WHERE remaining_after < 0 AND checked_at IS NULL ORDER BY sold_at DESC'
  );
  return rows.map(rowToSale);
}

// ---------- Register ----------

interface RegisterRow {
  id: string;
  opened_at: number;
  closed_at: number | null;
  opened_by: string | null;
  closed_by: string | null;
}

function rowToRegister(row: RegisterRow): RegisterSession {
  return {
    id: row.id,
    openedAt: row.opened_at,
    closedAt: row.closed_at,
    openedBy: row.opened_by,
    closedBy: row.closed_by,
  };
}

export async function openRegister(id: string, openedAt: number, openedBy: string): Promise<void> {
  const db = await getDb();
  const deviceId = await getDeviceId();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'INSERT INTO register_sessions (id, opened_at, closed_at, opened_by, closed_by, device_id, created_at) VALUES (?, ?, NULL, ?, NULL, ?, ?)',
      id,
      openedAt,
      openedBy,
      deviceId,
      openedAt
    );
    await enqueueOutbox(db, 'register_sessions', id, 'upsert', null);
  });
}

export async function closeRegister(id: string, closedAt: number, closedBy: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE register_sessions SET closed_at = ?, closed_by = ?, synced = 0 WHERE id = ?',
      closedAt,
      closedBy,
      id
    );
    await enqueueOutbox(db, 'register_sessions', id, 'upsert', null);
  });
}

export async function getActiveRegister(): Promise<RegisterSession | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<RegisterRow>(
    'SELECT * FROM register_sessions WHERE closed_at IS NULL ORDER BY opened_at DESC LIMIT 1'
  );
  return row ? rowToRegister(row) : null;
}

export async function listRegisterSessions(): Promise<RegisterSession[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<RegisterRow>(
    'SELECT * FROM register_sessions ORDER BY opened_at DESC'
  );
  return rows.map(rowToRegister);
}

export async function getSalesBetween(from: number, to: number): Promise<Sale[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<SaleRow>(
    'SELECT * FROM sales WHERE sold_at >= ? AND sold_at <= ? ORDER BY sold_at DESC',
    from,
    to
  );
  return rows.map(rowToSale);
}

export async function getRegisterSession(id: string): Promise<RegisterSession | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<RegisterRow>(
    'SELECT * FROM register_sessions WHERE id = ?',
    id
  );
  return row ? rowToRegister(row) : null;
}

export async function getSalesForSession(session: RegisterSession): Promise<Sale[]> {
  const from = session.openedAt;
  const to = session.closedAt ?? Date.now();
  return getSalesBetween(from, to);
}

// ---------- Customers (Khata) ----------

interface CustomerRow {
  id: string;
  name: string;
  phone: string | null;
  credit_limit: number;
  created_at: number;
  deleted_at: number | null;
}

export interface CheckoutInput {
  sale: Sale;
  customerId: string | null;
  amountPaid: number;
}

export async function checkoutSale(input: CheckoutInput): Promise<void> {
  const db = await getDb();
  const deviceId = await getDeviceId();
  const now = Date.now();
  const creditDue = input.sale.paymentType === 'cash' ? 0 : input.sale.total - input.amountPaid;
  await db.withTransactionAsync(async () => {
    await insertSale(input.sale);
    await enqueueOutbox(db, 'sales', input.sale.id, 'upsert', null);
    if (input.customerId && creditDue > 0) {
      const ledgerId = Crypto.randomUUID();
      await db.runAsync(
        `INSERT INTO customer_ledger (id, customer_id, kind, amount, sale_id, receipt_no, note, worker_name, created_at, device_id)
         VALUES (?, ?, 'credit_sale', ?, ?, ?, NULL, ?, ?, ?)`,
        ledgerId,
        input.customerId,
        creditDue,
        input.sale.id,
        input.sale.receiptNo,
        input.sale.workerName,
        now,
        deviceId
      );
      await enqueueOutbox(db, 'customer_ledger', ledgerId, 'upsert', null);
    }
  });
}

export async function insertCustomer(customer: Customer): Promise<void> {
  const db = await getDb();
  const deviceId = await getDeviceId();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO customers (id, name, phone, credit_limit, created_at, device_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
      customer.id,
      customer.name,
      customer.phone,
      customer.creditLimit,
      customer.createdAt,
      deviceId
    );
    await enqueueOutbox(db, 'customers', customer.id, 'upsert', null);
  });
}

export async function listCustomers(): Promise<CustomerWithBalance[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<CustomerRow & { balance: number }>(
    `SELECT c.*, COALESCE((
       SELECT SUM(CASE WHEN kind IN ('credit_sale', 'adjustment') THEN amount ELSE -amount END)
       FROM customer_ledger WHERE customer_id = c.id
     ), 0) AS balance
     FROM customers c
     WHERE c.deleted_at IS NULL
     ORDER BY c.name ASC`
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    creditLimit: r.credit_limit,
    createdAt: r.created_at,
    balance: r.balance,
  }));
}

export async function listDeletedCustomers(): Promise<CustomerWithBalance[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<CustomerRow & { balance: number }>(
    `SELECT c.*, COALESCE((
       SELECT SUM(CASE WHEN kind IN ('credit_sale', 'adjustment') THEN amount ELSE -amount END)
       FROM customer_ledger WHERE customer_id = c.id
     ), 0) AS balance
     FROM customers c
     WHERE c.deleted_at IS NOT NULL
     ORDER BY c.deleted_at DESC`
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    phone: r.phone,
    creditLimit: r.credit_limit,
    createdAt: r.created_at,
    balance: r.balance,
    deletedAt: r.deleted_at,
  }));
}

export async function updateCustomer(input: {
  id: string;
  name: string;
  phone: string | null;
  creditLimit: number;
}): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE customers SET name = ?, phone = ?, credit_limit = ?, synced = 0 WHERE id = ?',
      input.name,
      input.phone,
      input.creditLimit,
      input.id
    );
    await enqueueOutbox(db, 'customers', input.id, 'upsert', null);
  });
}

// Soft delete: hidden everywhere but kept for history. Only allowed when the
// ledger balance is zero so no udhaar or advance is abandoned.
export async function softDeleteCustomer(id: string): Promise<void> {
  const db = await getDb();
  const balance = await getCustomerBalance(id);
  if (Math.abs(balance) > 0.009) {
    throw new Error('Customer has an outstanding balance and cannot be removed');
  }
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE customers SET deleted_at = ?, synced = 0 WHERE id = ?',
      Date.now(),
      id
    );
    await enqueueOutbox(db, 'customers', id, 'upsert', null);
  });
}

export async function restoreCustomer(id: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE customers SET deleted_at = NULL, synced = 0 WHERE id = ?',
      id
    );
    await enqueueOutbox(db, 'customers', id, 'upsert', null);
  });
}

export async function getCustomer(id: string): Promise<Customer | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<CustomerRow>(
    'SELECT * FROM customers WHERE id = ?',
    id
  );
  return row
    ? {
        id: row.id,
        name: row.name,
        phone: row.phone,
        creditLimit: row.credit_limit,
        createdAt: row.created_at,
      }
    : null;
}

export async function getCustomerBalance(customerId: string): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ balance: number }>(
    `SELECT COALESCE(SUM(CASE WHEN kind IN ('credit_sale', 'adjustment') THEN amount ELSE -amount END), 0) AS balance
     FROM customer_ledger WHERE customer_id = ?`,
    customerId
  );
  return row?.balance ?? 0;
}

export async function listLedgerForCustomer(customerId: string): Promise<CustomerLedgerEntry[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    customer_id: string;
    kind: string;
    amount: number;
    sale_id: string | null;
    receipt_no: string | null;
    note: string | null;
    worker_name: string | null;
    created_at: number;
  }>(
    'SELECT * FROM customer_ledger WHERE customer_id = ? ORDER BY created_at DESC',
    customerId
  );
  return rows.map((r) => ({
    id: r.id,
    customerId: r.customer_id,
    kind: r.kind as LedgerEntryKind,
    amount: r.amount,
    saleId: r.sale_id,
    receiptNo: r.receipt_no,
    note: r.note,
    workerName: r.worker_name,
    createdAt: r.created_at,
  }));
}

export async function recordCustomerPayment(input: {
  customerId: string;
  amount: number;
  note: string | null;
  workerName: string;
  kind?: LedgerEntryKind;
}): Promise<void> {
  const db = await getDb();
  const deviceId = await getDeviceId();
  const entryId = Crypto.randomUUID();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO customer_ledger (id, customer_id, kind, amount, sale_id, receipt_no, note, worker_name, created_at, device_id)
       VALUES (?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?)`,
      entryId,
      input.customerId,
      input.kind ?? 'payment',
      input.amount,
      input.note,
      input.workerName,
      Date.now(),
      deviceId
    );
    await enqueueOutbox(db, 'customer_ledger', entryId, 'upsert', null);
  });
}

// ---------- Expenses & Suppliers ----------

interface ExpenseRow {
  id: string;
  category: string;
  party_name: string | null;
  broker_name: string | null;
  commission_amount: number;
  amount: number;
  note: string | null;
  created_by: string | null;
  created_at: number;
  payment_status: string | null;
  amount_paid: number | null;
}

function rowToExpense(row: ExpenseRow): Expense {
  return {
    id: row.id,
    category: row.category as ExpenseCategory,
    partyName: row.party_name,
    brokerName: row.broker_name,
    commissionAmount: row.commission_amount,
    amount: row.amount,
    note: row.note,
    createdBy: row.created_by,
    createdAt: row.created_at,
    paymentStatus: (row.payment_status ?? 'paid') as Expense['paymentStatus'],
    amountPaid: row.amount_paid ?? row.amount,
  };
}

export async function insertExpense(expense: Expense): Promise<void> {
  const db = await getDb();
  const deviceId = await getDeviceId();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO expenses (id, category, party_name, broker_name, commission_amount, amount, note, created_by, created_at, device_id, payment_status, amount_paid)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      expense.id,
      expense.category,
      expense.partyName,
      expense.brokerName,
      expense.commissionAmount,
      expense.amount,
      expense.note,
      expense.createdBy,
      expense.createdAt,
      deviceId,
      expense.paymentStatus,
      expense.amountPaid
    );
    await enqueueOutbox(db, 'expenses', expense.id, 'upsert', null);
    // The initial payment (full or partial) becomes its own append-only
    // entry so paid totals are always derived, never overwritten.
    if (expense.amountPaid > 0) {
      const paymentId = Crypto.randomUUID();
      await db.runAsync(
        `INSERT INTO expense_payments (id, expense_id, amount, paid_by, note, created_at, device_id)
         VALUES (?, ?, ?, ?, NULL, ?, ?)`,
        paymentId,
        expense.id,
        expense.amountPaid,
        expense.createdBy,
        expense.createdAt,
        deviceId
      );
      await enqueueOutbox(db, 'expense_payments', paymentId, 'upsert', null);
    }
  });
}

export async function recordExpensePayment(expenseId: string, amount: number): Promise<void> {
  const db = await getDb();
  const deviceId = await getDeviceId();
  const paymentId = Crypto.randomUUID();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO expense_payments (id, expense_id, amount, paid_by, note, created_at, device_id)
       VALUES (?, ?, ?, NULL, NULL, ?, ?)`,
      paymentId,
      expenseId,
      amount,
      Date.now(),
      deviceId
    );
    await enqueueOutbox(db, 'expense_payments', paymentId, 'upsert', null);
    await db.runAsync(
      'UPDATE expenses SET synced = 0 WHERE id = ?',
      expenseId
    );
  });
}

export async function listExpenses(): Promise<Expense[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<ExpenseRow & { total_paid: number | null }>(
    `SELECT e.*, COALESCE((
       SELECT SUM(amount) FROM expense_payments p
       WHERE p.expense_id = e.id AND p.deleted_at IS NULL
     ), 0) AS total_paid
     FROM expenses e
     WHERE e.deleted_at IS NULL
     ORDER BY e.created_at DESC`
  );
  return rows.map((row) => {
    const paid = row.total_paid ?? 0;
    const total = row.amount;
    return {
      ...rowToExpense(row),
      // amount_paid is now derived from the payment ledger; status follows it.
      amountPaid: paid,
      paymentStatus: (paid <= 0
        ? 'credit'
        : paid >= total
          ? 'paid'
          : 'partial') as Expense['paymentStatus'],
    };
  });
}

// ---------- Shop settings (whitelabel) ----------

export type ShopSettingKey = 'shop_name' | 'shop_phone' | 'unit' | 'default_credit_limit';

export async function getShopSetting(key: ShopSettingKey): Promise<string | null> {
  return getSetting(key as SettingKey);
}

export async function setShopSetting(key: ShopSettingKey, value: string): Promise<void> {
  await setSetting(key as SettingKey, value);
}

// ---------- Outbox (offline-first sync queue) ----------

export type OutboxStatus = 'pending' | 'synced' | 'failed';

export interface OutboxCounts {
  pending: number;
  synced: number;
  failed: number;
}

// Enqueues a row for upload with a deterministic idempotency key. Safe to
// call twice for the same row+op: the second insert is ignored.
export async function enqueueOutbox(
  db: SQLite.SQLiteDatabase,
  tableName: SyncTableName,
  rowId: string,
  op: 'upsert' | 'delete',
  payload: unknown
): Promise<void> {
  const deviceId = await getDeviceId();
  const key = `${op}:${deviceId}:${tableName}:${rowId}`;
  await db.runAsync(
    `INSERT OR IGNORE INTO outbox (id, table_name, row_id, op, payload, idempotency_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    Crypto.randomUUID(),
    tableName,
    rowId,
    op,
    JSON.stringify(payload ?? null),
    key,
    Date.now()
  );
}

// Reads the current row and overwrites the outbox payload so the latest
// state of an unsynced row is what gets uploaded. Returns false when there
// is no matching pending row (e.g. already uploaded).
async function refreshPendingPayload(
  db: SQLite.SQLiteDatabase,
  tableName: SyncTableName,
  rowId: string
): Promise<boolean> {
  const updated = await db.runAsync(
    `UPDATE outbox SET payload = (
       SELECT COALESCE((SELECT json_object('row_id', id) FROM ${tableName} WHERE id = ?), '{}')
     ), created_at = CASE WHEN created_at > ? THEN created_at ELSE ? END
     WHERE table_name = ? AND row_id = ? AND status = 'pending'`,
    rowId,
    Date.now(),
    Date.now(),
    tableName,
    rowId
  );
  return updated.changes > 0;
}

export async function getOutboxCounts(): Promise<OutboxCounts> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ status: string; n: number }>(
    'SELECT status, COUNT(*) AS n FROM outbox GROUP BY status'
  );
  const counts: OutboxCounts = { pending: 0, synced: 0, failed: 0 };
  for (const r of rows) {
    if (r.status === 'pending') counts.pending = r.n;
    else if (r.status === 'synced') counts.synced = r.n;
    else if (r.status === 'failed') counts.failed = r.n;
  }
  return counts;
}

export interface OutboxItem {
  id: string;
  tableName: SyncTableName;
  rowId: string;
  op: 'upsert' | 'delete';
  payload: string;
  idempotencyKey: string;
  createdAt: number;
  attempts: number;
  lastError: string | null;
  status: OutboxStatus;
}

export async function listOutbox(limit = 50): Promise<OutboxItem[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    table_name: string;
    row_id: string;
    op: string;
    payload: string;
    idempotency_key: string;
    created_at: number;
    attempts: number;
    last_error: string | null;
    status: string;
  }>(
    `SELECT * FROM outbox ORDER BY created_at DESC LIMIT ?`,
    limit
  );
  return rows.map((r) => ({
    id: r.id,
    tableName: r.table_name as SyncTableName,
    rowId: r.row_id,
    op: r.op as 'upsert' | 'delete',
    payload: r.payload,
    idempotencyKey: r.idempotency_key,
    createdAt: r.created_at,
    attempts: r.attempts,
    lastError: r.last_error,
    status: r.status as OutboxStatus,
  }));
}
