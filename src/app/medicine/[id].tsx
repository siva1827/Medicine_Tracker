import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Stack, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { MedicineForm } from '../../components/MedicineForm';
import { StatusBadge } from '../../components/StatusBadge';
import { changeStock, deleteMedicine, getMedicine, updateMedicine } from '../../db/medicines';
import {
  dailyUse,
  daysLeft,
  formatDate,
  formatNumber,
  parseAmount,
  runOutDate,
  statusOf,
  type Medicine,
} from '../../lib/stock';
import { refreshAfterChange } from '../../lib/maintenance';
import { colors } from '../../lib/theme';

export default function MedicineDetailScreen() {
  const db = useSQLiteContext();
  const { id } = useLocalSearchParams<{ id: string }>();
  const medicineId = Number(id);
  const [medicine, setMedicine] = useState<Medicine | null>(null);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [addAmount, setAddAmount] = useState('');
  const [stockError, setStockError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const m = await getMedicine(db, medicineId);
    setMedicine(m);
    setMissing(m === null);
  }, [db, medicineId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (missing) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>This medicine no longer exists.</Text>
      </View>
    );
  }
  if (medicine === null) return null;

  if (editing) {
    return (
      <>
        <Stack.Screen options={{ title: `Edit ${medicine.name}` }} />
        <MedicineForm
          initial={medicine}
          askStock={false}
          submitLabel="Save changes"
          onSubmit={async (input) => {
            await updateMedicine(db, medicine.id, input);
            await refreshAfterChange(db);
            await load();
            setEditing(false);
          }}
        />
      </>
    );
  }

  const perDay = dailyUse(medicine.doses, medicine.intervalDays);
  const left = daysLeft(medicine.stock, perDay);

  async function addStock() {
    const n = parseAmount(addAmount);
    if (n === null) return setStockError('Enter how many you bought (a number above 0).');
    setStockError(null);
    await changeStock(db, medicine!.id, n, 'refill');
    await refreshAfterChange(db);
    setAddAmount('');
    await load();
  }

  function confirmDelete() {
    Alert.alert('Delete medicine?', `“${medicine!.name}” and its history will be removed.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteMedicine(db, medicine!.id);
          await refreshAfterChange(db);
          router.back();
        },
      },
    ]);
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{ title: medicine.name }} />

      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.title}>
            {medicine.name}
            {medicine.strength ? ` ${medicine.strength}` : ''}
          </Text>
          <StatusBadge status={statusOf(medicine)} />
        </View>
        <Text style={styles.big}>
          {formatNumber(medicine.stock)} <Text style={styles.muted}>{medicine.form.toLowerCase()}(s) left</Text>
        </Text>
        <Text style={styles.muted}>
          {left === null
            ? 'No dose times set — edit to add them.'
            : `${left} day${left === 1 ? '' : 's'} left · runs out ${formatDate(runOutDate(new Date(), left))}`}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.section}>Schedule</Text>
        {medicine.doses.length === 0 ? (
          <Text style={styles.muted}>No dose times.</Text>
        ) : (
          medicine.doses.map((d) => (
            <Text key={d.id} style={styles.line}>
              {d.time} — {formatNumber(d.amount)} {medicine.form.toLowerCase()}
              {d.amount === 1 ? '' : 's'}
            </Text>
          ))
        )}
        <Text style={styles.muted}>
          {medicine.intervalDays === 1 ? 'Every day' : `Every ${medicine.intervalDays} days`} · warn at{' '}
          {medicine.lowDays} days left · {medicine.mode === 'auto' ? 'auto-deduct' : 'confirm each dose'}
        </Text>
        <Pressable onPress={() => setEditing(true)}>
          <Text style={styles.link}>Edit details & schedule</Text>
        </Pressable>
      </View>

      <View style={styles.card}>
        <Text style={styles.section}>Add stock (refill)</Text>
        <View style={styles.rowGap}>
          <TextInput
            style={[styles.input, styles.flex]}
            value={addAmount}
            onChangeText={setAddAmount}
            placeholder="How many did you buy?"
            keyboardType="decimal-pad"
          />
          <Pressable style={styles.button} onPress={addStock}>
            <Text style={styles.buttonText}>Add</Text>
          </Pressable>
        </View>
        {stockError && <Text style={styles.error}>{stockError}</Text>}
      </View>

      <Pressable onPress={confirmDelete}>
        <Text style={styles.delete}>Delete this medicine</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48, gap: 12 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  rowGap: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  flex: { flex: 1 },
  title: { fontSize: 18, fontWeight: '700', color: colors.text, flex: 1 },
  big: { fontSize: 28, fontWeight: '700', color: colors.text },
  section: { fontSize: 15, fontWeight: '700', color: colors.text },
  line: { fontSize: 15, color: colors.text },
  muted: { fontSize: 14, color: colors.muted, fontWeight: '400' },
  link: { color: colors.primary, fontWeight: '600', marginTop: 4 },
  input: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.text,
  },
  button: { backgroundColor: colors.primary, borderRadius: 10, paddingHorizontal: 20, paddingVertical: 12 },
  buttonText: { color: '#fff', fontWeight: '700' },
  error: { color: colors.out },
  delete: { color: colors.out, textAlign: 'center', marginTop: 12, fontWeight: '600' },
});
