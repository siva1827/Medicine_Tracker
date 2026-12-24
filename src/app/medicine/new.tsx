import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { MedicineForm } from '../../components/MedicineForm';
import { createMedicine } from '../../db/medicines';
import { refreshAfterChange } from '../../lib/maintenance';

export default function NewMedicineScreen() {
  const db = useSQLiteContext();
  return (
    <MedicineForm
      askStock
      submitLabel="Save medicine"
      onSubmit={async (input) => {
        await createMedicine(db, input);
        await refreshAfterChange(db);
        router.back();
      }}
    />
  );
}
