import type { Medicine } from './stock';

export type DoseStatus = 'taken' | 'skipped' | 'auto';

export type DoseLog = {
  medicineId: number;
  date: string; // YYYY-MM-DD (local)
  time: string; // HH:MM
  status: DoseStatus;
};

/** One scheduled dose of one medicine on one day. */
export type ScheduledDose = {
  medicine: Medicine;
  date: string;
  time: string;
  amount: number;
  at: Date;
};

const pad = (n: number) => String(n).padStart(2, '0');

export function dateStr(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local "YYYY-MM-DDTHH:MM" — sorts correctly as plain text. */
export function dateTimeStr(d: Date): string {
  return `${dateStr(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function doseKey(medicineId: number, date: string, time: string): string {
  return `${medicineId}|${date}|${time}`;
}

function atTime(date: string, time: string): Date {
  const [y, mo, d] = date.split('-').map(Number);
  const [h, mi] = time.split(':').map(Number);
  return new Date(y, mo - 1, d, h, mi, 0, 0);
}

function dayNumber(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** True if the medicine is taken on `date` given its "every N days" setting. */
export function isDoseDay(startDate: string, date: string, intervalDays: number): boolean {
  if (!startDate) return true;
  const diff = dayNumber(date) - dayNumber(startDate);
  return diff >= 0 && diff % Math.max(1, intervalDays) === 0;
}

function addDays(d: Date, n: number): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() + n);
  return x;
}

/**
 * Doses whose time has passed, that nobody has logged yet. Looks back `lookbackDays`
 * (today included) and ignores doses scheduled before the medicine's tracking_from.
 */
export function dueDoses(
  medicines: Medicine[],
  logs: DoseLog[],
  now: Date,
  lookbackDays = 3,
): ScheduledDose[] {
  const logged = new Set(logs.map((l) => doseKey(l.medicineId, l.date, l.time)));
  const out: ScheduledDose[] = [];
  for (let back = lookbackDays - 1; back >= 0; back--) {
    const date = dateStr(addDays(now, -back));
    for (const medicine of medicines) {
      if (!isDoseDay(medicine.startDate, date, medicine.intervalDays)) continue;
      for (const dose of medicine.doses) {
        const at = atTime(date, dose.time);
        if (at > now) continue;
        if (dateTimeStr(at) < medicine.trackingFrom) continue;
        if (logged.has(doseKey(medicine.id, date, dose.time))) continue;
        out.push({ medicine, date, time: dose.time, amount: dose.amount, at });
      }
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** Doses still to come within the next `horizonDays` days (today included), not yet logged. */
export function upcomingDoses(
  medicines: Medicine[],
  logs: DoseLog[],
  now: Date,
  horizonDays: number,
): ScheduledDose[] {
  const logged = new Set(logs.map((l) => doseKey(l.medicineId, l.date, l.time)));
  const out: ScheduledDose[] = [];
  for (let ahead = 0; ahead <= horizonDays; ahead++) {
    const date = dateStr(addDays(now, ahead));
    for (const medicine of medicines) {
      if (!isDoseDay(medicine.startDate, date, medicine.intervalDays)) continue;
      for (const dose of medicine.doses) {
        const at = atTime(date, dose.time);
        if (at <= now) continue;
        if (logged.has(doseKey(medicine.id, date, dose.time))) continue;
        out.push({ medicine, date, time: dose.time, amount: dose.amount, at });
      }
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}
