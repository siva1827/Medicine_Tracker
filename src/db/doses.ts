import type { SQLiteDatabase } from 'expo-sqlite';
import { dateStr, type DoseLog, type DoseStatus } from '../lib/schedule';
import { applyStockChange } from './medicines';

type LogRow = { medicine_id: number; date: string; time: string; status: string };

/** Dose log entries from the last `days` days (today included). */
export async function recentDoseLogs(db: SQLiteDatabase, days = 4): Promise<DoseLog[]> {
  const from = new Date();
  from.setDate(from.getDate() - days);
  const rows = await db.getAllAsync<LogRow>(
    'SELECT medicine_id, date, time, status FROM dose_log WHERE date >= ?',
    dateStr(from),
  );
  return rows.map((r) => ({
    medicineId: r.medicine_id,
    date: r.date,
    time: r.time,
    status: r.status as DoseStatus,
  }));
}

/**
 * Records one scheduled dose as taken, skipped or auto-taken. A dose is only ever recorded
 * once (a second attempt is ignored), and stock drops only for taken / auto doses.
 * Returns true if this call recorded it.
 */
export async function recordDose(
  db: SQLiteDatabase,
  dose: { medicineId: number; date: string; time: string; amount: number },
  status: DoseStatus,
): Promise<boolean> {
  let recorded = false;
  await db.withTransactionAsync(async () => {
    const exists = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM medicines WHERE id = ?',
      dose.medicineId,
    );
    if (exists === null) return; // medicine was deleted since the reminder was scheduled
    const res = await db.runAsync(
      `INSERT OR IGNORE INTO dose_log (medicine_id, date, time, amount, status)
       VALUES (?, ?, ?, ?, ?)`,
      dose.medicineId,
      dose.date,
      dose.time,
      dose.amount,
      status,
    );
    if (res.changes === 0) return;
    recorded = true;
    if (status !== 'skipped') {
      await applyStockChange(db, dose.medicineId, -dose.amount, status === 'auto' ? 'auto dose' : 'dose taken');
    }
  });
  return recorded;
}
