import { OttNativeApp } from '@/src/components/ott/OttNativeApp';

/** School admin OTT — download-only, classical UI (no web streaming player). */
export default function AdminOtt() {
  return <OttNativeApp audience="admin" />;
}
