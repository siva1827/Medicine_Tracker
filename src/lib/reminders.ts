import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';
import { recordDose } from '../db/doses';
import { doseKey, type DoseLog, type ScheduledDose } from './schedule';
import {
  dailyUse,
  daysLeft,
  formatDate,
  formatNumber,
  runOutDate,
  statusOf,
  type Medicine,
} from './stock';

const DOSE_CHANNEL = 'doses';
const REFILL_CHANNEL = 'refill';
const DOSE_CATEGORY = 'dose';
const ACTION_TAKEN = 'taken';
const ACTION_SKIP = 'skip';
const ACTION_SNOOZE = 'snooze';

const HORIZON_DAYS = 14;
const MAX_SCHEDULED = 60;
const SNOOZE_SECONDS = 10 * 60;
const REFILL_HOUR = 9;

const DOSE_PREFIX = 'dose|';
const SNOOZE_PREFIX = 'snooze|';
const REFILL_PREFIX = 'refill|';

type DoseData = { medicineId: number; date: string; time: string; amount: number };

function parseDoseData(data: Record<string, unknown> | undefined): DoseData | null {
  if (!data) return null;
  const { medicineId, date, time, amount } = data;
  if (
    typeof medicineId === 'number' &&
    typeof date === 'string' &&
    typeof time === 'string' &&
    typeof amount === 'number'
  ) {
    return { medicineId, date, time, amount };
  }
  return null;
}

function doseText(medicine: Medicine, amount: number): string {
  const unit = medicine.form.toLowerCase();
  return `${formatNumber(amount)} ${unit}${amount === 1 ? '' : 's'}`;
}

/** Call once at startup: foreground behaviour, Android channels, and the Taken/Skip/Snooze buttons. */
export async function configureNotifications(): Promise<void> {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  await Notifications.setNotificationChannelAsync(DOSE_CHANNEL, {
    name: 'Dose reminders',
    importance: AndroidImportance.HIGH,
  });
  await Notifications.setNotificationChannelAsync(REFILL_CHANNEL, {
    name: 'Refill alerts',
    importance: AndroidImportance.DEFAULT,
  });
  await Notifications.setNotificationCategoryAsync(DOSE_CATEGORY, [
    { identifier: ACTION_TAKEN, buttonTitle: 'Taken' },
    { identifier: ACTION_SKIP, buttonTitle: 'Skip' },
    { identifier: ACTION_SNOOZE, buttonTitle: 'Snooze 10 min' },
  ]);
}

export async function notificationsAllowed(): Promise<boolean> {
  return (await Notifications.getPermissionsAsync()).granted;
}

export async function requestNotificationPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/**
 * Replaces all scheduled dose reminders with the given upcoming doses (soonest first,
 * capped). Also drops snoozed reminders for doses that have since been logged.
 */
export async function syncDoseReminders(upcoming: ScheduledDose[], logs: DoseLog[]): Promise<void> {
  const logged = new Set(logs.map((l) => doseKey(l.medicineId, l.date, l.time)));
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();

  for (const n of scheduled) {
    const id = n.identifier;
    const isSnoozeOfLoggedDose =
      id.startsWith(SNOOZE_PREFIX) && logged.has(id.slice(SNOOZE_PREFIX.length));
    if (id.startsWith(DOSE_PREFIX) || isSnoozeOfLoggedDose) {
      await Notifications.cancelScheduledNotificationAsync(id);
    }
  }

  for (const d of upcoming.slice(0, MAX_SCHEDULED)) {
    const data: DoseData = {
      medicineId: d.medicine.id,
      date: d.date,
      time: d.time,
      amount: d.amount,
    };
    const auto = d.medicine.mode === 'auto';
    await Notifications.scheduleNotificationAsync({
      identifier: `${DOSE_PREFIX}${doseKey(d.medicine.id, d.date, d.time)}`,
      content: {
        title: `Time for ${d.medicine.name}${d.medicine.strength ? ` ${d.medicine.strength}` : ''}`,
        body: auto
          ? `${doseText(d.medicine, d.amount)} · counted automatically`
          : `${doseText(d.medicine, d.amount)} · tap Taken when done`,
        data,
        ...(auto ? {} : { categoryIdentifier: DOSE_CATEGORY }),
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: d.at,
        channelId: DOSE_CHANNEL,
      },
    });
  }
}

/** One daily 9:00 refill alert per medicine that is low or out; cancelled once restocked. */
export async function syncRefillAlerts(medicines: Medicine[]): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  const wanted = new Map<string, Medicine>();
  for (const m of medicines) {
    const status = statusOf(m);
    if (status === 'low' || status === 'out') wanted.set(`${REFILL_PREFIX}${m.id}`, m);
  }

  for (const n of scheduled) {
    if (n.identifier.startsWith(REFILL_PREFIX)) {
      await Notifications.cancelScheduledNotificationAsync(n.identifier);
    }
  }

  for (const [identifier, m] of wanted) {
    const left = daysLeft(m.stock, dailyUse(m.doses, m.intervalDays));
    const body =
      m.stock <= 0 || left === null
        ? 'Out of stock — time to refill.'
        : `${left} day${left === 1 ? '' : 's'} left (runs out ${formatDate(runOutDate(new Date(), left))}). Time to refill.`;
    await Notifications.scheduleNotificationAsync({
      identifier,
      content: { title: `Refill ${m.name}`, body },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: REFILL_HOUR,
        minute: 0,
        channelId: REFILL_CHANNEL,
      },
    });
  }
}

/**
 * Handles a tap or button press on a dose reminder. Returns true when the app should
 * show the home screen (plain tap, or a button that couldn't be applied).
 */
export async function handleNotificationResponse(
  db: SQLiteDatabase,
  response: Notifications.NotificationResponse,
): Promise<boolean> {
  const content = response.notification.request.content;
  const dose = parseDoseData(content.data);
  if (dose === null) return true;

  switch (response.actionIdentifier) {
    case ACTION_TAKEN:
      await recordDose(db, dose, 'taken');
      return false;
    case ACTION_SKIP:
      await recordDose(db, dose, 'skipped');
      return false;
    case ACTION_SNOOZE:
      await Notifications.scheduleNotificationAsync({
        identifier: `${SNOOZE_PREFIX}${doseKey(dose.medicineId, dose.date, dose.time)}`,
        content: {
          title: content.title,
          body: content.body,
          data: dose,
          categoryIdentifier: DOSE_CATEGORY,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: SNOOZE_SECONDS,
          channelId: DOSE_CHANNEL,
        },
      });
      return false;
    default:
      return true; // plain tap: the "Due now" list on the home screen takes it from here
  }
}

export const REMINDER_HORIZON_DAYS = HORIZON_DAYS;
