import { useLocation, useSearch } from 'wouter';

import { useEffect } from 'react';

import { AbacusStudentChrome } from '@/components/abacus/AbacusStudentChrome';

import { AbacusTeacherChrome } from '@/components/abacus/AbacusTeacherChrome';

import { useAbacusPortal } from '@/hooks/use-abacus-portal';

import { abacusStudentNavActiveId } from '@/lib/abacus-student-nav';

import { abacusTeacherNavActiveId } from '@/lib/abacus-teacher-nav';

import type { AbacusModulePage } from '@/lib/abacus-routes';

import { AbacusDashboardSkeleton } from '@/components/abacus/AbacusPortalShell';
import { abacusPageBg } from '@/lib/abacus-theme';
import { pageTitle } from '@/lib/brand';



type AbacusModuleLayoutProps = {

  page?: AbacusModulePage;

  title?: string;

  children: React.ReactNode;

  wide?: boolean;

  requiredRole?: 'student' | 'teacher';

};



export function AbacusModuleLayout({ title, children, wide, requiredRole }: AbacusModuleLayoutProps) {

  const { loading, profile, error } = useAbacusPortal({ role: requiredRole, strict: Boolean(requiredRole) });

  const [pathname] = useLocation();

  const search = useSearch();



  useEffect(() => {

    document.title = title ? pageTitle(title) : pageTitle('Abacus');

  }, [title]);



  if (loading) {
    return (
      <div className="abacus-page-shell min-h-screen p-4 sm:p-6" style={{ backgroundColor: abacusPageBg() }}>
        <AbacusDashboardSkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-sm text-red-600">
        {error}
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="abacus-page-shell min-h-screen p-4 sm:p-6" style={{ backgroundColor: abacusPageBg() }}>
        <AbacusDashboardSkeleton />
      </div>
    );
  }

  const role = profile.user.role === 'teacher' ? 'teacher' : 'student';



  if (role === 'student') {

    return (

      <AbacusStudentChrome activeId={abacusStudentNavActiveId(pathname, search)} profile={profile} wide={wide}>

        {children}

      </AbacusStudentChrome>

    );

  }



  return (

    <AbacusTeacherChrome activeId={abacusTeacherNavActiveId(pathname, search)} profile={profile} wide={wide}>

      {children}

    </AbacusTeacherChrome>

  );

}


