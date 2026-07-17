import { useLocalSearchParams } from 'expo-router';
import { OttNativeApp } from '@/src/components/ott/OttNativeApp';
import { firstRouteParam, parseOttDeepLinkAction } from '@/src/lib/ott-navigation';

/** School admin OTT - same card UI as teacher/student (Watch now + Download by school mode). */
export default function AdminOtt() {
  const params = useLocalSearchParams<{
    contentId?: string | string[];
    action?: string;
    productCode?: string | string[];
  }>();
  return (
    <OttNativeApp
      audience="admin"
      initialContentId={firstRouteParam(params.contentId)}
      initialAction={parseOttDeepLinkAction(params.action)}
      initialProductCode={firstRouteParam(params.productCode)}
    />
  );
}
