import { Redirect } from 'wouter';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';

export default function TeacherLmsAbacusIndexPage() {
  return <Redirect href={LMS_ABACUS_ROUTES.teacher.practice} />;
}
