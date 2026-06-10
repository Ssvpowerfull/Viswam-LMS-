import { useLocalSearchParams } from 'expo-router';
import { OttNativeApp } from '@/src/components/ott/OttNativeApp';
import { firstRouteParam, parseOttDeepLinkAction } from '@/src/lib/ott-navigation';

/** Student OTT — classical light learning library */
export default function StudentOtt() {
  const params = useLocalSearchParams<{ contentId?: string | string[]; action?: string }>();
  return (
    <OttNativeApp
      initialContentId={firstRouteParam(params.contentId)}
      initialAction={parseOttDeepLinkAction(params.action)}
    />
  );
}
