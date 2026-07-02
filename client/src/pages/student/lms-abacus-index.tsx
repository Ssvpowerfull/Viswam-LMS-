import { Redirect } from 'wouter';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';

export default function StudentLmsAbacusIndexPage() {
  return <Redirect href={LMS_ABACUS_ROUTES.student.practice} />;
}
