import { StreamingAccountScreen } from '@/src/components/account/StreamingAccountScreen';

export function TeacherProfileScreen() {
  return <StreamingAccountScreen audience="teacher" fallbackName="Teacher" />;
}
