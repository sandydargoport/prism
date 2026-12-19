import { WhatsNewChangelogLink, WhatsNewList } from '@/components/layout/WhatsNew';
import { FeedbackCard } from '@/components/feedback/FeedbackCard';
import { P } from './prims';

export function WhatsNewHelp() {
  return (
    <>
      <WhatsNewList />
      <P><WhatsNewChangelogLink /></P>
      {/* The open question (#1311), as at the foot of More. It hides itself when none is open. */}
      <FeedbackCard />
    </>
  );
}
