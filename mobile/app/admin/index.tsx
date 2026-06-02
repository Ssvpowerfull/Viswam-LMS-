import { SafeAreaView } from 'react-native-safe-area-context';
import { AdminHomeHub } from '@/src/components/admin/AdminHomeHub';
import { Colors } from '@/constants/Colors';

/** Native dashboard — no web hamburger menu */
export default function AdminDashboard() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.background }} edges={['top']}>
      <AdminHomeHub />
    </SafeAreaView>
  );
}
