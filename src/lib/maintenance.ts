import type { SQLiteDatabase } from 'expo-sqlite';
import { recentDoseLogs, recordDose } from '../db/doses';
import { listMedicines } from '../db/medicines';
import { notifyDataChanged } from './events';
import {
  REMINDER_HORIZON_DAYS,
  notificationsAllowed,
  syncDoseReminders,
  syncRefillAlerts,
} from './reminders';
import { dueDoses, upcomingDoses } from './schedule';

async function run(db: SQLiteDatabase): Promise<void> {
  const now = new Date();
  let medicines = await listMedicines(db);
  let logs = await recentDoseLogs(db);

  // Auto-deduct mode: count every dose whose time has passed since the app last looked.
  const autoDue = dueDoses(
    medicines.filter((m) => m.mode === 'auto'),
    logs,
    now,
  );
  for (const d of autoDue) {
    await recordDose(db, { medicineId: d.medicine.id, date: d.date, time: d.time, amount: d.amount }, 'auto');
  }
  if (autoDue.length > 0) {
    medicines = await listMedicines(db);
    logs = await recentDoseLogs(db);
  }

  // Reminders are best-effort: a notification problem must never block stock tracking.
  try {
    if (await notificationsAllowed()) {
      await syncDoseReminders(upcomingDoses(medicines, logs, now, REMINDER_HORIZON_DAYS), logs);
      await syncRefillAlerts(medicines);
    }
  } catch (e) {
    console.warn('Could not update reminders', e);
  }
}

// Runs are queued so overlapping triggers (app resumed + notification tapped) never interleave.
let queue: Promise<unknown> = Promise.resolve();

/** Auto-deducts due doses, then rebuilds dose reminders and refill alerts. */
export function runMaintenance(db: SQLiteDatabase): Promise<void> {
  const next = queue.then(() => run(db));
  queue = next.catch(() => undefined);
  return next;
}

/** Call after any change to medicines, stock or dose logs. */
export async function refreshAfterChange(db: SQLiteDatabase): Promise<void> {
  try {
    await runMaintenance(db);
  } finally {
    notifyDataChanged();
  }
}
