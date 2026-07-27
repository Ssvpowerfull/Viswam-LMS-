import { AbacusQuickAccessTile } from '@/components/abacus/AbacusQuickAccessTile';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';
import {
  ASSIGNMENT_LABEL,
  DIGITAL_PRACTICE_LABEL,
  PHYSICAL_PRACTICE_LABEL,
  TEACHER_TOOL_LABEL,
} from '@/lib/abacus-practice-labels';

type Role = 'student' | 'teacher';

export function AbacusPracticeHub({ role }: { role: Role }) {
  const routes = role === 'teacher' ? LMS_ABACUS_ROUTES.teacher : LMS_ABACUS_ROUTES.student;

  const modes =
    role === 'teacher'
      ? [
          {
            href: routes.teacherTool,
            title: TEACHER_TOOL_LABEL,
            subtitle: 'Interactive soroban & sample problems',
          },
          {
            href: routes.practiceDigital,
            title: DIGITAL_PRACTICE_LABEL,
            subtitle: 'Try questions at your level',
          },
          {
            href: routes.practicePhysical,
            title: PHYSICAL_PRACTICE_LABEL,
            subtitle: 'Use your abacus, enter answers',
          },
        ]
      : [
          {
            href: routes.practiceDigital,
            title: DIGITAL_PRACTICE_LABEL,
            subtitle: 'Practice on screen at your level',
          },
          {
            href: routes.practicePhysical,
            title: PHYSICAL_PRACTICE_LABEL,
            subtitle: 'Use your abacus, enter answers',
          },
          {
            href: routes.practiceAssessment,
            title: ASSIGNMENT_LABEL,
            subtitle: 'Assigned practice & tests',
          },
        ];

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-4 py-3 sm:px-5">
          <h2 className="text-lg font-bold text-[#0b1f3a]">Practice modes</h2>
          <p className="mt-0.5 text-sm text-slate-600">
            {role === 'teacher'
              ? 'Open the teacher tool or try practice at your level.'
              : 'Choose how you want to practice.'}
          </p>
        </div>
        <div className="divide-y divide-slate-100">
          {modes.map((mode) => (
            <AbacusQuickAccessTile
              key={mode.href}
              href={mode.href}
              title={mode.title}
              subtitle={mode.subtitle}
              embedded
            />
          ))}
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-4 py-3 sm:px-5">
          <h2 className="text-lg font-bold text-[#0b1f3a]">My results</h2>
          <p className="mt-0.5 text-sm text-slate-600">
            View scores from practice and assessment sessions you completed.
          </p>
        </div>
        <AbacusQuickAccessTile
          href={routes.practiceResults}
          title="View my results"
          subtitle="Practice and assessment history for this account"
          embedded
        />
      </section>
    </div>
  );
}
