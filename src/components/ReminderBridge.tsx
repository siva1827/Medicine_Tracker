import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { refreshAfterChange } from '../lib/maintenance';
import {
  configureNotifications,
  handleNotificationResponse,
  requestNotificationPermission,
} from '../lib/reminders';

/** Renders nothing. Sets up reminders at startup and reacts to notification buttons and app resume. */
export function ReminderBridge() {
  const db = useSQLiteContext();
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        await configureNotifications();
        await requestNotificationPermission();
      } catch (e) {
        console.warn('Notification setup failed', e);
      }
      await refreshAfterChange(db);
    })().catch((e) => console.warn('Startup maintenance failed', e));
  }, [db]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshAfterChange(db).catch((e) => console.warn('Refresh failed', e));
    });
    return () => sub.remove();
  }, [db]);

  useEffect(() => {
    if (!response) return;
    const key = `${response.notification.request.identifier}|${response.actionIdentifier}|${response.notification.date}`;
    if (handled.current === key) return;
    handled.current = key;

    (async () => {
      const showHome = await handleNotificationResponse(db, response);
      await refreshAfterChange(db);
      await Notifications.clearLastNotificationResponseAsync();
      if (showHome) router.navigate('/');
    })().catch((e) => console.warn('Could not handle notification', e));
  }, [db, response]);

  return null;
}
