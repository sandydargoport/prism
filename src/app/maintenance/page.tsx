import { Suspense } from 'react';
import { PageLoader } from '@/components/ui/spinner';
import { MaintenanceView } from './MaintenanceView';

export const metadata = {
  title: 'Maintenance',
  description: 'Reminders for home, car and appliance upkeep.',
};

export default function MaintenancePage() {
  return (
    <main className="min-h-fill bg-background">
      <Suspense fallback={<PageLoader />}>
        <MaintenanceView />
      </Suspense>
    </main>
  );
}
