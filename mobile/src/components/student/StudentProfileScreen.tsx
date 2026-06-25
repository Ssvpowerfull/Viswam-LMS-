import { StreamingAccountScreen } from '@/src/components/account/StreamingAccountScreen';

export function StudentProfileScreen() {
  return (
    <StreamingAccountScreen
      audience="student"
      fallbackName="Student"
      roleCaption="Student"
    />
  );
}
