import { useLocalSearchParams } from 'expo-router';
import { OttNativeApp } from '@/src/components/ott/OttNativeApp';
import { firstRouteParam, parseOttDeepLinkAction } from '@/src/lib/ott-navigation';

export default function TeacherOttScreen() {
  const params = useLocalSearchParams<{ contentId?: string | string[]; action?: string }>();
  return (
    <OttNativeApp
      audience="teacher"
      initialContentId={firstRouteParam(params.contentId)}
      initialAction={parseOttDeepLinkAction(params.action)}
    />
  );
}
