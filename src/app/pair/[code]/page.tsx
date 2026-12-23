import { ClaimScreen } from './ClaimScreen';

export const metadata = {
  title: 'Set up this screen',
  description: 'Pick the name and dashboard of a new screen.',
};

export default async function ClaimScreenPage({ params }: { params: Promise<{ code: string }> }) {
  return <ClaimScreen code={(await params).code} />;
}
