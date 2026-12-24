import type { SQLiteDatabase } from 'expo-sqlite';

const LATEST_VERSION = 2;

export async function initializeDatabase(db: SQLiteDatabase) {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  if (row === null) throw new Error('Could not read the database schema version');
  if (row.user_version > LATEST_VERSION) {
    throw new Error('Database schema is newer than this app supports');
  }
  if (row.user_version === LATEST_VERSION) return;

  await db.withTransactionAsync(async () => {
    if (row.user_version < 1) {
      await db.execAsync(`
        CREATE TABLE medicines (
          id INTEGER PRIMARY KEY NOT NULL,
          name TEXT NOT NULL,
          strength TEXT NOT NULL DEFAULT '',
          form TEXT NOT NULL DEFAULT 'Tablet',
          stock REAL NOT NULL DEFAULT 0,
          interval_days INTEGER NOT NULL DEFAULT 1,
          low_days INTEGER NOT NULL DEFAULT 7,
          mode TEXT NOT NULL DEFAULT 'confirm',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE TABLE dose_times (
          id INTEGER PRIMARY KEY NOT NULL,
          medicine_id INTEGER NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
          time TEXT NOT NULL,
          amount REAL NOT NULL
        );
        CREATE TABLE stock_log (
          id INTEGER PRIMARY KEY NOT NULL,
          medicine_id INTEGER NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
          change REAL NOT NULL,
          reason TEXT NOT NULL,
          at TEXT NOT NULL DEFAULT (datetime('now'))
        );
        CREATE INDEX idx_dose_times_medicine ON dose_times(medicine_id);
        CREATE INDEX idx_stock_log_medicine ON stock_log(medicine_id);
      `);
    }
    if (row.user_version < 2) {
      // start_date anchors "every N days" schedules; tracking_from is the moment from which
      // doses count (set on create and whenever the schedule changes), so old doses are never
      // auto-deducted or shown as due retroactively.
      await db.execAsync(`
        ALTER TABLE medicines ADD COLUMN start_date TEXT NOT NULL DEFAULT '';
        ALTER TABLE medicines ADD COLUMN tracking_from TEXT NOT NULL DEFAULT '';
        UPDATE medicines SET start_date = date(created_at, 'localtime'),
                             tracking_from = strftime('%Y-%m-%dT%H:%M', 'now', 'localtime');
        CREATE TABLE dose_log (
          id INTEGER PRIMARY KEY NOT NULL,
          medicine_id INTEGER NOT NULL REFERENCES medicines(id) ON DELETE CASCADE,
          date TEXT NOT NULL,
          time TEXT NOT NULL,
          amount REAL NOT NULL,
          status TEXT NOT NULL,
          at TEXT NOT NULL DEFAULT (datetime('now')),
          UNIQUE (medicine_id, date, time)
        );
      `);
    }
    await db.execAsync(`PRAGMA user_version = ${LATEST_VERSION}`);
  });
}
