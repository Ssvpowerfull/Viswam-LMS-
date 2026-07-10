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

  return (
    <div className="space-y-2">
      {role === 'teacher' ? (
        <>
          <AbacusQuickAccessTile
            href={routes.teacherTool}
            title={TEACHER_TOOL_LABEL}
            subtitle="Interactive soroban & sample problems"
          />
          <AbacusQuickAccessTile
            href={routes.practiceDigital}
            title={DIGITAL_PRACTICE_LABEL}
            subtitle="Try questions at your level"
          />
          <AbacusQuickAccessTile
            href={routes.practicePhysical}
            title={PHYSICAL_PRACTICE_LABEL}
            subtitle="Use your abacus, enter answers"
          />
        </>
      ) : (
        <>
          <AbacusQuickAccessTile
            href={routes.practiceDigital}
            title={DIGITAL_PRACTICE_LABEL}
            subtitle="Practice on screen at your level"
          />
          <AbacusQuickAccessTile
            href={routes.practicePhysical}
            title={PHYSICAL_PRACTICE_LABEL}
            subtitle="Use your abacus, enter answers"
          />
          <AbacusQuickAccessTile
            href={routes.practiceAssessment}
            title={ASSIGNMENT_LABEL}
            subtitle="Assigned practice & tests"
          />
        </>
      )}
    </div>
  );
}
