import { useCallback, useEffect, useState } from 'react';
import { FlatList, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { StatusBadge } from '../components/StatusBadge';
import { recentDoseLogs, recordDose } from '../db/doses';
import { listMedicines } from '../db/medicines';
import { onDataChanged } from '../lib/events';
import { refreshAfterChange } from '../lib/maintenance';
import { notificationsAllowed, requestNotificationPermission } from '../lib/reminders';
import { dateStr, dueDoses, type DoseStatus, type ScheduledDose } from '../lib/schedule';
import {
  dailyUse,
  daysLeft,
  formatDate,
  formatNumber,
  runOutDate,
  statusOf,
  type Medicine,
} from '../lib/stock';
import { colors } from '../lib/theme';

function sortKey(m: Medicine): number {
  const left = daysLeft(m.stock, dailyUse(m.doses, m.intervalDays));
  return left === null ? Number.MAX_SAFE_INTEGER : left;
}

export default function MedicineListScreen() {
  const db = useSQLiteContext();
  const [medicines, setMedicines] = useState<Medicine[] | null>(null);
  const [due, setDue] = useState<ScheduledDose[]>([]);
  const [notifOk, setNotifOk] = useState(true);

  const load = useCallback(async () => {
    const [rows, logs, allowed] = await Promise.all([
      listMedicines(db),
      recentDoseLogs(db),
      notificationsAllowed().catch(() => true),
    ]);
    setMedicines([...rows].sort((a, b) => sortKey(a) - sortKey(b)));
    // Auto-deduct medicines are handled by the app itself; only ask about "confirm" ones.
    setDue(dueDoses(rows.filter((m) => m.mode === 'confirm'), logs, new Date()));
    setNotifOk(allowed);
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      load().catch((e) => console.warn('Could not load medicines', e));
    }, [load]),
  );

  useEffect(
    () =>
      onDataChanged(() => {
        load().catch((e) => console.warn('Could not reload medicines', e));
      }),
    [load],
  );

  async function answer(d: ScheduledDose, status: DoseStatus) {
    await recordDose(
      db,
      { medicineId: d.medicine.id, date: d.date, time: d.time, amount: d.amount },
      status,
    );
    await refreshAfterChange(db);
  }

  async function enableNotifications() {
    const granted = await requestNotificationPermission();
    if (!granted) await Linking.openSettings();
    await refreshAfterChange(db);
  }

  const needRefill = medicines?.filter((m) => ['low', 'out'].includes(statusOf(m))).length ?? 0;

  return (
    <View style={styles.screen}>
      {!notifOk && (
        <Pressable style={styles.warnBanner} onPress={enableNotifications}>
          <Text style={styles.warnText}>Reminders are off. Tap to allow notifications.</Text>
        </Pressable>
      )}
      {needRefill > 0 && (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>
            {needRefill} {needRefill === 1 ? 'medicine needs' : 'medicines need'} a refill
          </Text>
        </View>
      )}

      <FlatList
        data={medicines ?? []}
        keyExtractor={(m) => String(m.id)}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          due.length > 0 ? (
            <View style={styles.dueBox}>
              <Text style={styles.dueTitle}>Due now</Text>
              {due.map((d) => (
                <View key={`${d.medicine.id}|${d.date}|${d.time}`} style={styles.dueRow}>
                  <View style={styles.flex}>
                    <Text style={styles.dueName}>
                      {d.medicine.name}
                      {d.medicine.strength ? ` ${d.medicine.strength}` : ''}
                    </Text>
                    <Text style={styles.sub}>
                      {formatNumber(d.amount)} {d.medicine.form.toLowerCase()}
                      {d.amount === 1 ? '' : 's'} · {d.time}
                      {d.date === dateStr(new Date()) ? '' : ` · ${formatDate(d.at)}`}
                    </Text>
                  </View>
                  <Pressable style={styles.takenBtn} onPress={() => answer(d, 'taken')}>
                    <Text style={styles.takenText}>Taken</Text>
                  </Pressable>
                  <Pressable style={styles.skipBtn} onPress={() => answer(d, 'skipped')}>
                    <Text style={styles.skipText}>Skip</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          medicines === null ? undefined : (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No medicines yet</Text>
              <Text style={styles.emptyBody}>Tap “Add medicine” to track your first one.</Text>
            </View>
          )
        }
        renderItem={({ item }) => {
          const perDay = dailyUse(item.doses, item.intervalDays);
          const left = daysLeft(item.stock, perDay);
          return (
            <Pressable
              style={styles.card}
              onPress={() => router.push({ pathname: '/medicine/[id]', params: { id: String(item.id) } })}
            >
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Text style={styles.name}>
                    {item.name}
                    {item.strength ? ` ${item.strength}` : ''}
                  </Text>
                  <Text style={styles.sub}>
                    {formatNumber(item.stock)} {item.form.toLowerCase()}
                    {item.stock === 1 ? '' : 's'} left
                  </Text>
                </View>
                <StatusBadge status={statusOf(item)} />
              </View>
              <Text style={styles.detail}>
                {left === null
                  ? 'Add dose times to see how long this lasts'
                  : `${left} day${left === 1 ? '' : 's'} left · runs out ${formatDate(runOutDate(new Date(), left))}`}
              </Text>
            </Pressable>
          );
        }}
      />

      <Link href="/medicine/new" asChild>
        <Pressable style={styles.fab}>
          <Text style={styles.fabText}>+ Add medicine</Text>
        </Pressable>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  list: { padding: 16, paddingBottom: 96, gap: 12 },
  banner: { backgroundColor: colors.lowBg, paddingVertical: 10, paddingHorizontal: 16 },
  bannerText: { color: colors.low, fontWeight: '600' },
  warnBanner: { backgroundColor: colors.outBg, paddingVertical: 10, paddingHorizontal: 16 },
  warnText: { color: colors.out, fontWeight: '600' },
  dueBox: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.primary,
    gap: 12,
    marginBottom: 4,
  },
  dueTitle: { fontSize: 16, fontWeight: '700', color: colors.primary },
  dueRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dueName: { fontSize: 16, fontWeight: '600', color: colors.text },
  takenBtn: { backgroundColor: colors.primary, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  takenText: { color: '#fff', fontWeight: '700' },
  skipBtn: {
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  skipText: { color: colors.muted, fontWeight: '600' },
  card: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { fontSize: 17, fontWeight: '600', color: colors.text },
  sub: { fontSize: 14, color: colors.muted, marginTop: 2 },
  detail: { fontSize: 13, color: colors.muted },
  empty: { alignItems: 'center', paddingTop: 80, gap: 6 },
  emptyTitle: { fontSize: 18, fontWeight: '600', color: colors.text },
  emptyBody: { fontSize: 14, color: colors.muted },
  fab: {
    position: 'absolute',
    right: 16,
    bottom: 24,
    backgroundColor: colors.primary,
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 999,
    elevation: 4,
  },
  fabText: { color: '#fff', fontWeight: '700', fontSize: 15 },
});
