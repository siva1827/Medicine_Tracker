import { Stack } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { ReminderBridge } from '../components/ReminderBridge';
import { initializeDatabase } from '../db/schema';
import { colors } from '../lib/theme';

export default function RootLayout() {
  return (
    <SQLiteProvider databaseName="medicines.db" onInit={initializeDatabase}>
      <StatusBar style="dark" />
      <ReminderBridge />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.card },
          headerTintColor: colors.text,
          contentStyle: { backgroundColor: colors.bg },
        }}
      >
        <Stack.Screen name="index" options={{ title: 'My Medicines' }} />
        <Stack.Screen name="medicine/new" options={{ title: 'Add medicine' }} />
        <Stack.Screen name="medicine/[id]" options={{ title: 'Medicine' }} />
      </Stack>
    </SQLiteProvider>
  );
}
