import type { SQLiteDatabase } from 'expo-sqlite';
import { dateStr, dateTimeStr } from '../lib/schedule';
import type { DoseTime, Medicine } from '../lib/stock';

type MedicineRow = {
  id: number;
  name: string;
  strength: string;
  form: string;
  stock: number;
  interval_days: number;
  low_days: number;
  mode: string;
  start_date: string;
  tracking_from: string;
};

type DoseRow = { id: number; medicine_id: number; time: string; amount: number };

export type MedicineInput = {
  name: string;
  strength: string;
  form: string;
  stock: number;
  intervalDays: number;
  lowDays: number;
  mode: 'confirm' | 'auto';
  doses: DoseTime[];
};

function toMedicine(row: MedicineRow, doses: DoseRow[]): Medicine {
  return {
    id: row.id,
    name: row.name,
    strength: row.strength,
    form: row.form,
    stock: row.stock,
    intervalDays: row.interval_days,
    lowDays: row.low_days,
    mode: row.mode === 'auto' ? 'auto' : 'confirm',
    startDate: row.start_date,
    trackingFrom: row.tracking_from,
    doses: doses
      .filter((d) => d.medicine_id === row.id)
      .map((d) => ({ id: d.id, time: d.time, amount: d.amount }))
      .sort((a, b) => a.time.localeCompare(b.time)),
  };
}

export async function listMedicines(db: SQLiteDatabase): Promise<Medicine[]> {
  const rows = await db.getAllAsync<MedicineRow>('SELECT * FROM medicines ORDER BY name COLLATE NOCASE');
  const doses = await db.getAllAsync<DoseRow>('SELECT * FROM dose_times');
  return rows.map((r) => toMedicine(r, doses));
}

export async function getMedicine(db: SQLiteDatabase, id: number): Promise<Medicine | null> {
  const row = await db.getFirstAsync<MedicineRow>('SELECT * FROM medicines WHERE id = ?', id);
  if (row === null) return null;
  const doses = await db.getAllAsync<DoseRow>('SELECT * FROM dose_times WHERE medicine_id = ?', id);
  return toMedicine(row, doses);
}

async function replaceDoses(db: SQLiteDatabase, medicineId: number, doses: DoseTime[]) {
  await db.runAsync('DELETE FROM dose_times WHERE medicine_id = ?', medicineId);
  for (const d of doses) {
    await db.runAsync(
      'INSERT INTO dose_times (medicine_id, time, amount) VALUES (?, ?, ?)',
      medicineId,
      d.time,
      d.amount,
    );
  }
}

export async function createMedicine(db: SQLiteDatabase, input: MedicineInput): Promise<number> {
  let id = 0;
  await db.withTransactionAsync(async () => {
    const now = new Date();
    const res = await db.runAsync(
      `INSERT INTO medicines
         (name, strength, form, stock, interval_days, low_days, mode, start_date, tracking_from)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      input.name,
      input.strength,
      input.form,
      input.stock,
      input.intervalDays,
      input.lowDays,
      input.mode,
      dateStr(now),
      dateTimeStr(now),
    );
    id = res.lastInsertRowId;
    await replaceDoses(db, id, input.doses);
    if (input.stock > 0) {
      await db.runAsync(
        'INSERT INTO stock_log (medicine_id, change, reason) VALUES (?, ?, ?)',
        id,
        input.stock,
        'initial stock',
      );
    }
  });
  return id;
}

/** Updates details and schedule. Stock is changed only via addStock / adjustStock. */
export async function updateMedicine(
  db: SQLiteDatabase,
  id: number,
  input: Omit<MedicineInput, 'stock'>,
) {
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `UPDATE medicines
       SET name = ?, strength = ?, form = ?, interval_days = ?, low_days = ?, mode = ?,
           tracking_from = ?
       WHERE id = ?`,
      input.name,
      input.strength,
      input.form,
      input.intervalDays,
      input.lowDays,
      input.mode,
      dateTimeStr(new Date()),
      id,
    );
    await replaceDoses(db, id, input.doses);
  });
}

/**
 * Add (positive) or remove (negative) stock and record why. Never goes below zero.
 * Does not open a transaction itself, so callers can combine it with other writes.
 */
export async function applyStockChange(
  db: SQLiteDatabase,
  id: number,
  change: number,
  reason: string,
) {
  const row = await db.getFirstAsync<{ stock: number }>('SELECT stock FROM medicines WHERE id = ?', id);
  if (row === null) return;
  const next = Math.max(0, row.stock + change);
  await db.runAsync('UPDATE medicines SET stock = ? WHERE id = ?', next, id);
  await db.runAsync(
    'INSERT INTO stock_log (medicine_id, change, reason) VALUES (?, ?, ?)',
    id,
    next - row.stock,
    reason,
  );
}

export async function changeStock(db: SQLiteDatabase, id: number, change: number, reason: string) {
  await db.withTransactionAsync(async () => {
    await applyStockChange(db, id, change, reason);
  });
}

export async function deleteMedicine(db: SQLiteDatabase, id: number) {
  await db.runAsync('DELETE FROM medicines WHERE id = ?', id);
}
