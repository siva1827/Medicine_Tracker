import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../lib/theme';
import type { StockStatus } from '../lib/stock';

const LOOK: Record<StockStatus, { label: string; fg: string; bg: string }> = {
  ok: { label: 'OK', fg: colors.ok, bg: colors.okBg },
  low: { label: 'Refill soon', fg: colors.low, bg: colors.lowBg },
  out: { label: 'Out of stock', fg: colors.out, bg: colors.outBg },
  unscheduled: { label: 'No schedule', fg: colors.muted, bg: colors.neutralBg },
};

export function StatusBadge({ status }: { status: StockStatus }) {
  const look = LOOK[status];
  return (
    <View style={[styles.badge, { backgroundColor: look.bg }]}>
      <Text style={[styles.text, { color: look.fg }]}>{look.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  text: { fontSize: 12, fontWeight: '600' },
});
