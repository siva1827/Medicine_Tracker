import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { MedicineInput } from '../db/medicines';
import { formatNumber, normalizeTime, parseAmount, type Medicine } from '../lib/stock';
import { colors } from '../lib/theme';

const FORMS = ['Tablet', 'Capsule', 'Syrup', 'Drops', 'Injection', 'Other'];

type DoseDraft = { time: string; amount: string };

type Props = {
  initial?: Medicine;
  /** Show the "stock now" field (only when adding a new medicine). */
  askStock: boolean;
  submitLabel: string;
  onSubmit: (input: MedicineInput) => Promise<void>;
};

export function MedicineForm({ initial, askStock, submitLabel, onSubmit }: Props) {
  const [name, setName] = useState(initial?.name ?? '');
  const [strength, setStrength] = useState(initial?.strength ?? '');
  const [form, setForm] = useState(initial?.form ?? 'Tablet');
  const [stock, setStock] = useState('');
  const [interval, setInterval] = useState(String(initial?.intervalDays ?? 1));
  const [lowDays, setLowDays] = useState(String(initial?.lowDays ?? 7));
  const [mode, setMode] = useState<'confirm' | 'auto'>(initial?.mode ?? 'confirm');
  const [doses, setDoses] = useState<DoseDraft[]>(
    initial && initial.doses.length > 0
      ? initial.doses.map((d) => ({ time: d.time, amount: formatNumber(d.amount) }))
      : [{ time: '08:00', amount: '1' }],
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function updateDose(i: number, patch: Partial<DoseDraft>) {
    setDoses((prev) => prev.map((d, idx) => (idx === i ? { ...d, ...patch } : d)));
  }

  async function save() {
    if (saving) return;
    if (!name.trim()) return setError('Please enter the medicine name.');

    let stockNum = 0;
    if (askStock) {
      const trimmed = stock.trim();
      if (trimmed !== '') {
        const n = Number(trimmed.replace(',', '.'));
        if (!Number.isFinite(n) || n < 0) return setError('Stock must be a number, 0 or more.');
        stockNum = n;
      }
    }

    const intervalNum = Number(interval);
    if (!Number.isInteger(intervalNum) || intervalNum < 1) {
      return setError('“Every N days” must be a whole number, 1 or more.');
    }
    const lowNum = Number(lowDays);
    if (!Number.isInteger(lowNum) || lowNum < 0) {
      return setError('Refill warning must be a whole number of days, 0 or more.');
    }

    const parsed = [];
    for (const [i, d] of doses.entries()) {
      const time = normalizeTime(d.time);
      const amount = parseAmount(d.amount);
      if (time === null) return setError(`Dose ${i + 1}: time must look like 08:00.`);
      if (amount === null) return setError(`Dose ${i + 1}: amount must be a number above 0.`);
      parsed.push({ time, amount });
    }

    setError(null);
    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        strength: strength.trim(),
        form,
        stock: stockNum,
        intervalDays: intervalNum,
        lowDays: lowNum,
        mode,
        doses: parsed,
      });
    } catch {
      setError('Could not save. Please try again.');
      setSaving(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Label>Name</Label>
      <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="e.g. Metformin" />

      <Label>Strength (optional)</Label>
      <TextInput style={styles.input} value={strength} onChangeText={setStrength} placeholder="e.g. 500 mg" />

      <Label>Form</Label>
      <View style={styles.chips}>
        {FORMS.map((f) => (
          <Pressable key={f} onPress={() => setForm(f)} style={[styles.chip, form === f && styles.chipOn]}>
            <Text style={[styles.chipText, form === f && styles.chipTextOn]}>{f}</Text>
          </Pressable>
        ))}
      </View>

      {askStock && (
        <>
          <Label>How many do you have now?</Label>
          <TextInput
            style={styles.input}
            value={stock}
            onChangeText={setStock}
            placeholder="e.g. 30"
            keyboardType="decimal-pad"
          />
        </>
      )}

      <Label>Doses</Label>
      {doses.map((d, i) => (
        <View key={i} style={styles.doseRow}>
          <TextInput
            style={[styles.input, styles.doseTime]}
            value={d.time}
            onChangeText={(t) => updateDose(i, { time: t })}
            placeholder="08:00"
            keyboardType="numbers-and-punctuation"
          />
          <TextInput
            style={[styles.input, styles.doseAmount]}
            value={d.amount}
            onChangeText={(t) => updateDose(i, { amount: t })}
            placeholder="1"
            keyboardType="decimal-pad"
          />
          <Text style={styles.unit}>{form.toLowerCase()}</Text>
          <Pressable onPress={() => setDoses((prev) => prev.filter((_, idx) => idx !== i))} hitSlop={8}>
            <Text style={styles.remove}>✕</Text>
          </Pressable>
        </View>
      ))}
      <Pressable onPress={() => setDoses((prev) => [...prev, { time: '20:00', amount: '1' }])}>
        <Text style={styles.link}>+ Add another dose time</Text>
      </Pressable>

      <Label>Take every N days</Label>
      <TextInput style={styles.input} value={interval} onChangeText={setInterval} keyboardType="number-pad" />
      <Text style={styles.hint}>1 = every day, 2 = every other day.</Text>

      <Label>Warn me when this many days are left</Label>
      <TextInput style={styles.input} value={lowDays} onChangeText={setLowDays} keyboardType="number-pad" />

      <Label>Stock counting</Label>
      <View style={styles.chips}>
        <Pressable onPress={() => setMode('confirm')} style={[styles.chip, mode === 'confirm' && styles.chipOn]}>
          <Text style={[styles.chipText, mode === 'confirm' && styles.chipTextOn]}>Confirm each dose</Text>
        </Pressable>
        <Pressable onPress={() => setMode('auto')} style={[styles.chip, mode === 'auto' && styles.chipOn]}>
          <Text style={[styles.chipText, mode === 'auto' && styles.chipTextOn]}>Auto-deduct</Text>
        </Pressable>
      </View>
      <Text style={styles.hint}>Reminders and dose tracking arrive in the next phase; your choice is saved now.</Text>

      {error && <Text style={styles.error}>{error}</Text>}

      <Pressable style={[styles.save, saving && styles.saveDisabled]} onPress={save} disabled={saving}>
        <Text style={styles.saveText}>{saving ? 'Saving…' : submitLabel}</Text>
      </Pressable>
    </ScrollView>
  );
}

function Label({ children }: { children: string }) {
  return <Text style={styles.label}>{children}</Text>;
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 48, gap: 8 },
  label: { fontSize: 14, fontWeight: '600', color: colors.text, marginTop: 12 },
  input: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.text,
  },
  hint: { fontSize: 12, color: colors.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.text, fontSize: 14 },
  chipTextOn: { color: '#fff', fontWeight: '600' },
  doseRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  doseTime: { width: 90 },
  doseAmount: { width: 70 },
  unit: { flex: 1, color: colors.muted },
  remove: { color: colors.out, fontSize: 18, paddingHorizontal: 6 },
  link: { color: colors.primary, fontWeight: '600', marginTop: 4 },
  error: { color: colors.out, marginTop: 12, fontWeight: '500' },
  save: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 20,
  },
  saveDisabled: { opacity: 0.6 },
  saveText: { color: '#fff', fontWeight: '700', fontSize: 16 },
});
