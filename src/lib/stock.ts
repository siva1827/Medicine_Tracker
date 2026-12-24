export type DoseTime = { id?: number; time: string; amount: number };

export type Medicine = {
  id: number;
  name: string;
  strength: string;
  form: string;
  stock: number;
  intervalDays: number; // 1 = every day, 2 = every other day, ...
  lowDays: number; // warn when days left <= this
  mode: 'confirm' | 'auto';
  doses: DoseTime[];
  startDate: string; // YYYY-MM-DD, anchors "every N days"
  trackingFrom: string; // YYYY-MM-DDTHH:MM, doses before this are ignored
};

export type StockStatus = 'unscheduled' | 'out' | 'low' | 'ok';

/** Units (tablets, ml, ...) used per day, averaged over the interval. */
export function dailyUse(doses: DoseTime[], intervalDays: number): number {
  const perCycle = doses.reduce((sum, d) => sum + d.amount, 0);
  return perCycle / Math.max(1, intervalDays);
}

/** Whole days the current stock lasts, or null if no dose schedule is set. */
export function daysLeft(stock: number, perDay: number): number | null {
  if (perDay <= 0) return null;
  return Math.max(0, Math.floor(stock / perDay));
}

export function runOutDate(from: Date, days: number): Date {
  const d = new Date(from);
  d.setDate(d.getDate() + days);
  return d;
}

export function statusOf(m: Medicine): StockStatus {
  const left = daysLeft(m.stock, dailyUse(m.doses, m.intervalDays));
  if (left === null) return 'unscheduled';
  if (m.stock <= 0) return 'out';
  return left <= m.lowDays ? 'low' : 'ok';
}

/** Accepts "8:00", "08:00", "8.30"; returns "HH:MM" or null. */
export function normalizeTime(input: string): string | null {
  const m = input.trim().match(/^(\d{1,2})[:.](\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

/** Parses a positive number such as "1", "0.5" or "1,5"; null if invalid. */
export function parseAmount(input: string): number | null {
  const n = Number(input.trim().replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function formatNumber(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

export function formatDate(d: Date): string {
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
