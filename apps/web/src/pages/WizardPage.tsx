import React from 'react';
import { WizardShell } from '@/components/wizard/WizardShell';
import { AppShell } from '../components/SideNav';

export function WizardPage() {
  return (
    <AppShell>
      <WizardShell />
    </AppShell>
  );
}
