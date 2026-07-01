import { useRef } from 'react';
import { ScrollView } from 'react-native';
import { SuperAdminNativeScreen } from '@/src/components/super-admin/SuperAdminNativeScreen';
import { SuperAdminSchoolsManager } from '@/src/components/super-admin/SuperAdminSchoolsManager';

export default function SuperAdminSchoolsScreen() {
  const scrollRef = useRef<ScrollView>(null);

  return (
    <SuperAdminNativeScreen
      title="School management"
      subtitle="Schools, admins, and access"
      scrollRef={scrollRef}
    >
      <SuperAdminSchoolsManager formScrollRef={scrollRef} />
    </SuperAdminNativeScreen>
  );
}
