import { OttNativeApp } from '@/src/components/ott/OttNativeApp';

/** School admin OTT — same card UI as teacher/student (Watch now + Download by school mode). */
export default function AdminOtt() {
  return <OttNativeApp audience="admin" />;
}
