import type { ComponentProps } from 'react';
import { PremiumHeader } from '@/src/components/PremiumHeader';
import { AbacusModeTopNav, type AbacusPortalRole } from '@/src/components/abacus/AbacusModeTopNav';

type Props = ComponentProps<typeof PremiumHeader> & {
  portalRole: AbacusPortalRole;
  showModeNav?: boolean;
  routeBase?: string;
};

/** Premium header with Digital | Physical | Test directly under the title / school name. */
export function AbacusPortalHeader({
  portalRole,
  showModeNav = true,
  routeBase,
  ...headerProps
}: Props) {
  return (
    <PremiumHeader
      {...headerProps}
      footer={
        showModeNav ? <AbacusModeTopNav role={portalRole} routeBase={routeBase} /> : undefined
      }
    />
  );
}
