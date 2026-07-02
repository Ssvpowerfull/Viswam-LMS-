import { BookOpen, ChevronRight } from 'lucide-react';
import { Link } from 'wouter';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';

type Props = {
  portalRole?: 'student' | 'teacher';
};

/** About Abacus entry in LMS Learn / My Classes when Abacus is enabled. */
export function LmsAbacusAboutCard({ portalRole = 'teacher' }: Props) {
  const aboutHref =
    portalRole === 'student' ? LMS_ABACUS_ROUTES.student.about : LMS_ABACUS_ROUTES.teacher.about;

  return (
    <Link
      href={aboutHref}
      className="mb-4 flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-emerald-200 hover:bg-emerald-50/40"
    >
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
        <BookOpen className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-bold text-slate-900">About Abacus</span>
        <span className="mt-0.5 block text-sm text-slate-500">
          Study guide for parts, finger technique, and soroban basics
        </span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" />
    </Link>
  );
}
